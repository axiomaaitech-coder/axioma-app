import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { clienteServicoSobDemanda, sobDemanda } from '@/lib/supabaseServico'
import * as Sentry from '@sentry/nextjs'
import { PLANO_CORPORATIVO, contratoDaProposta, type NovaProposta } from '@/lib/propostaCorporativa'

// Criado no 1º uso (lib/supabaseServico): sem a chave, só esta rota falha — a publicação do site segue
const stripe = sobDemanda(() => new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: '2026-05-27.dahlia',
}))

const supabase = clienteServicoSobDemanda() // conexão criada no 1º uso (lib/supabaseServico)

// Webhook roda com service role (sem RLS) — mas uma gravação ainda pode
// falhar (erro real, ou 0 linhas por não achar o customer_id/user_id) e
// isso NUNCA aparece pra ninguém em tempo real (é assíncrono, sem tela
// esperando resposta) — sem isso, cliente pagou e o Axioma nunca liberou o
// acesso, e ninguém saberia até o cliente reclamar. Erro real do banco também
// devolve 500 para a Stripe tentar de novo; repetir a mesma gravação não duplica nada.
function logFalhaWebhook(tabela: string, operacao: string, motivo: string, contexto: Record<string, unknown>) {
  console.error(`[stripe webhook] Falha ao ${operacao} em ${tabela}: ${motivo}`, contexto)
  Sentry.captureException(new Error(`[stripe webhook] Falha ao ${operacao} em ${tabela}: ${motivo}`), { extra: { tabela, operacao, motivo, ...contexto } })
}

// Espelha o estado da assinatura na EMPRESA (a assinatura é da empresa — vai junto
// quando a propriedade é transferida; o middleware libera o dono pela empresa).
async function espelharNaEmpresa(userIds: string[], campos: Record<string, unknown>, evento: string) {
  if (!userIds.length) return
  const { data, error } = await supabase.from('empresas').update(campos).in('assinante_user_id', userIds).select('id')
  // 0 empresas = pagamento sem empresa para liberar/bloquear: precisa aparecer, não passar calado.
  if (error || !data?.length) logFalhaWebhook('empresas', `update plano (${evento})`, error?.message || '0 empresas encontradas', { userIds })
  if (error) throw new Error(error.message)
}

// PLANO CORPORATIVO pago: limites da compra direta (calculados pelo servidor no checkout) ou combinados na proposta (vão para a coluna contrato da empresa).
async function contratoPago(meta: Stripe.Metadata) {
  if (meta.contrato) return JSON.parse(meta.contrato) as ReturnType<typeof contratoDaProposta>
  const propostaId = meta.proposta
  const { data, error } = await supabase.from('propostas_corporativas').select('pessoas, ia_openai, ia_anthropic, ia_nota, relatorios').eq('id', propostaId).maybeSingle()
  if (error || !data) throw new Error(`proposta corporativa ${propostaId}: ${error?.message || 'não encontrada'}`) // 500: a Stripe tenta de novo
  return contratoDaProposta(data as NovaProposta)
}

async function marcarPropostaPaga(session: Stripe.Checkout.Session, userId: string) {
  const { error } = await supabase.from('propostas_corporativas')
    .update({ situacao: 'paga', pago_por: userId, stripe_subscription_id: session.subscription as string, paga_em: new Date().toISOString() }).eq('id', session.metadata!.proposta)
  if (error) throw new Error(error.message)
}

// TROCA DE PLANO (2026-12-24): encerra a assinatura anterior — antes ela continuava e o cliente pagava as duas. O que já
// foi pago e não usado vira crédito na Stripe (só se estava em dia: teste ou fatura em aberto não gera crédito).
// Só encerra assinatura MAIS ANTIGA que a nova: aviso atrasado ou repetido da Stripe nunca derruba o plano atual.
async function encerrarAssinaturasAnteriores(novaId: string, novaCriada: number, candidatas: (string | null | undefined)[]) {
  for (const id of new Set(candidatas)) {
    if (!id || id === novaId) continue
    const sub = await stripe.subscriptions.retrieve(id)
    // Já encerrada, ou com renovação cancelada (ex.: empresa transferida, período pago ainda em uso): não cobra mais.
    if (sub.status === 'canceled' || sub.status === 'incomplete_expired' || sub.cancel_at_period_end || sub.created >= novaCriada) continue
    const emDia = sub.status === 'active'
    await stripe.subscriptions.cancel(id, { prorate: emDia, invoice_now: emDia })
  }
}

// Aviso de uma assinatura que não é mais a do cliente (ele trocou de plano): não pode mexer no plano atual.
async function ehAssinaturaAntiga(customerId: string, assinaturaId: string | null | undefined) {
  if (!assinaturaId) return false
  const { data, error } = await supabase.from('perfis').select('stripe_subscription_id').eq('stripe_customer_id', customerId).limit(1)
  if (error) throw new Error(error.message)
  const atual = data?.[0]?.stripe_subscription_id
  return !!atual && atual !== assinaturaId
}

export async function POST(request: NextRequest) {
  const body = await request.text()
  const sig = request.headers.get('stripe-signature')!

  let event: Stripe.Event

  try {
    event = stripe.webhooks.constructEvent(
      body,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET!
    )
  } catch (err) {
    console.error('Webhook signature verification failed:', err)
    Sentry.captureException(err instanceof Error ? err : new Error(String(err)), { extra: { rota: 'stripe/webhook', etapa: 'verificacao_assinatura' } })
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 })
  }

  try {
    switch (event.type) {

      // ✅ 1. Checkout concluído — ativa o plano pela primeira vez
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session
        // Recarga de IA paga: credita o saldo da empresa (o mesmo pagamento nunca credita 2 vezes).
        if (session.metadata?.recarga === '1') {
          if (session.payment_status !== 'paid') break
          const { error } = await supabase.rpc('ia_creditar_recarga', {
            p_session: session.id, p_empresa: session.metadata.empresa_id, p_tipo: session.metadata.tipo,
            p_qtd: Number(session.metadata.quantidade), p_valor: session.amount_total ?? 0,
          })
          if (error) logFalhaWebhook('ia_recarga', 'creditar (checkout.session.completed)', error.message, { sessionId: session.id, empresaId: session.metadata.empresa_id })
          if (error) throw new Error(error.message)
          break
        }
        const userId = session.metadata?.userId
        const plano = session.metadata?.plano
        const corporativo = plano === PLANO_CORPORATIVO
        if (userId && plano) {
          const contrato = corporativo ? await contratoPago(session.metadata!) : null
          // Fim do teste grátis (a IA do teste vale só nos 3 primeiros dias — ia_situacao no banco).
          // Falha aqui devolve 500 e a Stripe tenta de novo: gravar sem a data daria IA sem o limite do teste.
          let testeAte: string | null = null
          let novaCriada = 0
          if (session.subscription) {
            const sub = await stripe.subscriptions.retrieve(session.subscription as string)
            if (sub?.trial_end) testeAte = new Date(sub.trial_end * 1000).toISOString()
            novaCriada = sub.created
          }
          const { data: antes, error: eAntes } = await supabase.from('perfis').select('stripe_subscription_id').eq('user_id', userId).maybeSingle()
          if (eAntes) throw new Error(eAntes.message)
          // Aviso atrasado: o cliente já tem uma assinatura MAIS NOVA que esta. Vale a nova; esta é que se encerra.
          const atualId = antes?.stripe_subscription_id as string | null | undefined
          if (atualId && session.subscription && atualId !== session.subscription) {
            const atual = await stripe.subscriptions.retrieve(atualId)
            if (atual.created > novaCriada && atual.status !== 'canceled' && atual.status !== 'incomplete_expired') {
              await encerrarAssinaturasAnteriores(atualId, atual.created, [session.subscription as string])
              break
            }
          }
          const { data, error } = await supabase.from('perfis').upsert({
            user_id: userId,
            plano: plano,
            stripe_customer_id: session.customer as string,
            stripe_subscription_id: session.subscription as string,
            plano_ativo: true,
            updated_at: new Date().toISOString(),
          }, { onConflict: 'user_id' }).select('user_id')
          if (error || !data || data.length === 0) {
            logFalhaWebhook('perfis', 'upsert (checkout.session.completed)', error?.message || '0 linhas afetadas', { userId, plano })
            if (error) throw new Error(error.message)
          }
          // Assinatura é da EMPRESA (Elias 2026-10-03): a(s) empresa(s) de quem assinou recebem o plano
          const { data: empAtivadas, error: eEmp } = await supabase.from('empresas')
            .update({ plano, plano_ativo: true, assinante_user_id: userId, plano_desde: new Date().toISOString(), teste_ate: testeAte, ...(contrato ? { contrato } : {}) })
            .or(`assinante_user_id.eq.${userId},user_id.eq.${userId}`) // + empresas de que ele é DONO (inclui a recebida por transferência)
            .select('id')
          if (eEmp || !empAtivadas?.length) logFalhaWebhook('empresas', 'update plano (checkout.session.completed)', eEmp?.message || '0 empresas encontradas', { userId, plano })
          if (eEmp) throw new Error(eEmp.message)
          if (corporativo && session.metadata?.proposta) await marcarPropostaPaga(session, userId)
          // Por último, com o plano novo já liberado. Falhou = 500 e a Stripe tenta de novo.
          if (session.subscription) await encerrarAssinaturasAnteriores(session.subscription as string, novaCriada, [session.metadata?.assinatura_anterior, antes?.stripe_subscription_id])
        }
        break
      }

      // ✅ 2. Fatura paga — CRÍTICO: renova acesso mensalmente
      case 'invoice.paid': {
        const invoice = event.data.object as Stripe.Invoice
        const customerId = invoice.customer as string
        // Na API 2026-05-27.dahlia, invoice.subscription foi movido pra invoice.parent.subscription_details.subscription
        const subscriptionId = invoice.parent?.subscription_details?.subscription
        if (customerId && subscriptionId) {
          const { data, error } = await supabase.from('perfis')
            .update({
              plano_ativo: true,
              updated_at: new Date().toISOString(),
            })
            .eq('stripe_customer_id', customerId).select('user_id')
          if (error || !data || data.length === 0) {
            logFalhaWebhook('perfis', 'update (invoice.paid)', error?.message || '0 linhas afetadas', { customerId, subscriptionId })
            if (error) throw new Error(error.message)
          }
          await espelharNaEmpresa((data || []).map((d: { user_id: string }) => d.user_id), { plano_ativo: true }, 'invoice.paid')
        }
        break
      }

      // ✅ 3. Pagamento falhou — marca plano como inativo
      case 'invoice.payment_failed': {
        const invoice = event.data.object as Stripe.Invoice
        const customerId = invoice.customer as string
        if (customerId) {
          const daAssinatura = invoice.parent?.subscription_details?.subscription
          if (await ehAssinaturaAntiga(customerId, typeof daAssinatura === 'string' ? daAssinatura : daAssinatura?.id)) break
          const { data, error } = await supabase.from('perfis')
            .update({
              plano_ativo: false,
              updated_at: new Date().toISOString(),
            })
            .eq('stripe_customer_id', customerId).select('user_id')
          if (error || !data || data.length === 0) {
            logFalhaWebhook('perfis', 'update (invoice.payment_failed)', error?.message || '0 linhas afetadas', { customerId })
            if (error) throw new Error(error.message)
          }
          await espelharNaEmpresa((data || []).map((d: { user_id: string }) => d.user_id), { plano_ativo: false }, 'invoice.payment_failed')
        }
        break
      }

      // ✅ 4. Ação obrigatória — notifica falha de autenticação
      case 'invoice.payment_action_required': {
        const invoice = event.data.object as Stripe.Invoice
        console.log('Autenticação necessária para cliente:', invoice.customer)
        break
      }

      // ✅ 5. Assinatura cancelada — remove acesso
      case 'customer.subscription.deleted': {
        const subscription = event.data.object as Stripe.Subscription
        const customerId = subscription.customer as string
        if (customerId) {
          if (await ehAssinaturaAntiga(customerId, subscription.id)) break
          const { data, error } = await supabase.from('perfis')
            .update({
              plano: 'starter',
              plano_ativo: false,
              updated_at: new Date().toISOString(),
            })
            .eq('stripe_customer_id', customerId).select('user_id')
          if (error || !data || data.length === 0) {
            logFalhaWebhook('perfis', 'update (customer.subscription.deleted)', error?.message || '0 linhas afetadas', { customerId })
            if (error) throw new Error(error.message)
          }
          await espelharNaEmpresa((data || []).map((d: { user_id: string }) => d.user_id), { plano: 'starter', plano_ativo: false }, 'customer.subscription.deleted')
        }
        break
      }
    }

    return NextResponse.json({ received: true })
  } catch (error) {
    console.error('Erro no webhook:', error)
    Sentry.captureException(error instanceof Error ? error : new Error(String(error)), { extra: { rota: 'stripe/webhook' } })
    return NextResponse.json({ error: 'Webhook error' }, { status: 500 })
  }
}