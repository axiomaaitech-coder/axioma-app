import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { clienteServicoSobDemanda, sobDemanda } from '@/lib/supabaseServico'
import * as Sentry from '@sentry/nextjs'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { exigirLeitura } from '@/lib/erroUiHelpers'
import { PLANO_CORPORATIVO, UUID, ehDoCliente, podePagar, validarProposta, type Proposta } from '@/lib/propostaCorporativa'

// PLANO CORPORATIVO. Administrador do Axioma (tabela axioma_admins) cria/lista/cancela a proposta; o cliente (login com
// o MESMO e-mail da proposta) vê e paga. Preço e limites saem sempre do banco, nunca do navegador. Quem libera o acesso
// é o webhook, depois do pagamento.
const stripe = sobDemanda(() => new Stripe(process.env.STRIPE_SECRET_KEY!, { apiVersion: '2026-05-27.dahlia' }))
const db = clienteServicoSobDemanda()
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://axiomaai.com.br'
const CAMPOS = 'id, cliente_nome, cliente_email, valor_centavos, periodo, pessoas, ia_openai, ia_anthropic, ia_nota, relatorios, situacao, expira_em, criado_em, stripe_session_id, stripe_subscription_id'
const erro = (codigo: string, status: number) => NextResponse.json({ error: codigo }, { status })

async function usuario() {
  const cookieStore = await cookies()
  const s = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { cookies: { getAll() { return cookieStore.getAll() }, setAll() { /* só leitura */ } } })
  const { data: { user } } = await s.auth.getUser()
  return user?.email ? { id: user.id, email: user.email } : null
}
const ehAdmin = async (id: string) => !!(await exigirLeitura(() => db.from('axioma_admins').select('user_id').eq('user_id', id).maybeSingle(), 'corporativo:admin'))
const lerProposta = async (id: string) => (await exigirLeitura(() => db.from('propostas_corporativas').select(CAMPOS).eq('id', id).maybeSingle(), 'corporativo:proposta')) as Proposta | null
// Dados internos da Stripe não vão para o navegador.
const publica = (p: Proposta) => ({ ...p, stripe_session_id: undefined, stripe_subscription_id: undefined })

function falha(e: unknown, etapa: string) {
  Sentry.captureException(e instanceof Error ? e : new Error(String(e)), { extra: { rota: 'stripe/corporativo', etapa } })
  return erro('falha', 500)
}

// GET ?proposta=id → a proposta (cliente dono do e-mail ou administrador); GET sem id → lista (só administrador)
export async function GET(request: NextRequest) {
  const user = await usuario()
  if (!user) return erro('login', 401)
  try {
    const id = request.nextUrl.searchParams.get('proposta')
    if (id === null) {
      if (!(await ehAdmin(user.id))) return erro('sem_permissao', 403)
      const lista = await exigirLeitura(() => db.from('propostas_corporativas').select(CAMPOS).order('criado_em', { ascending: false }).limit(200), 'corporativo:lista')
      return NextResponse.json({ propostas: ((lista ?? []) as Proposta[]).map(publica) })
    }
    const p = UUID.test(id) ? await lerProposta(id) : null
    // Mesma resposta para "não existe" e "é de outro e-mail": não revela proposta alheia.
    if (!p || !(ehDoCliente(p, user.email) || (await ehAdmin(user.id)))) return erro('nao_encontrada', 404)
    return NextResponse.json({ proposta: publica(p), estado: podePagar(p), souCliente: ehDoCliente(p, user.email) })
  } catch (e) { return falha(e, 'ler') }
}

export async function POST(request: NextRequest) {
  const user = await usuario()
  if (!user) return erro('login', 401)
  const corpo = await request.json().catch(() => null)
  try {
    if (corpo?.acao === 'criar') {
      if (!(await ehAdmin(user.id))) return erro('sem_permissao', 403)
      const nova = validarProposta(corpo.proposta)
      if (!nova) return erro('dados', 400)
      const { data, error } = await db.from('propostas_corporativas').insert({ ...nova, criado_por: user.id }).select(CAMPOS).single()
      if (error) throw new Error(error.message)
      return NextResponse.json({ proposta: publica(data as Proposta) })
    }

    const id = String(corpo?.id ?? '')
    if (!UUID.test(id)) return erro('dados', 400)
    const p = await lerProposta(id)

    if (corpo.acao === 'cancelar') {
      if (!(await ehAdmin(user.id))) return erro('sem_permissao', 403)
      if (!p) return erro('nao_encontrada', 404)
      if (p.situacao !== 'aberta') return erro(p.situacao, 409)
      // Fecha a página de pagamento já aberta, para ninguém pagar proposta cancelada.
      if (p.stripe_session_id) {
        const s = await stripe.checkout.sessions.retrieve(p.stripe_session_id)
        if (s.status === 'complete') return erro('paga', 409)
        if (s.status === 'open') await stripe.checkout.sessions.expire(s.id)
      }
      const { error } = await db.from('propostas_corporativas').update({ situacao: 'cancelada' }).eq('id', id).eq('situacao', 'aberta')
      if (error) throw new Error(error.message)
      return NextResponse.json({ ok: true })
    }

    if (corpo.acao === 'pagar') {
      if (!p || !ehDoCliente(p, user.email)) return erro('nao_encontrada', 404)
      const estado = podePagar(p)
      if (estado !== 'ok') return erro(estado, 409)
      // Já existe página de pagamento desta proposta: reaproveita (nunca duas cobranças da mesma proposta).
      if (p.stripe_session_id) {
        const s = await stripe.checkout.sessions.retrieve(p.stripe_session_id)
        if (s.status === 'complete') return erro('paga', 409)
        if (s.status === 'open' && s.url) return NextResponse.json({ url: s.url })
      }
      // O contrato fica na empresa: sem empresa cadastrada, o pagamento não teria o que liberar.
      const empresas = await exigirLeitura(() => db.from('empresas').select('id').eq('user_id', user.id).limit(1), 'corporativo:empresa')
      if (!empresas?.length) return erro('sem_empresa', 409)
      const perfil = await exigirLeitura(() => db.from('perfis').select('stripe_customer_id, stripe_subscription_id').eq('user_id', user.id).maybeSingle(), 'corporativo:perfil')
      const metadata = { userId: user.id, plano: PLANO_CORPORATIVO, proposta: p.id, assinatura_anterior: perfil?.stripe_subscription_id ?? '' }
      const anual = p.periodo === 'anual'
      const session = await stripe.checkout.sessions.create({
        mode: 'subscription',
        payment_method_types: ['card'],
        line_items: [{
          quantity: 1,
          price_data: {
            currency: 'brl', unit_amount: p.valor_centavos, recurring: { interval: anual ? 'year' : 'month' },
            product_data: { name: `Axioma AI.Tech — Plano Corporativo${anual ? ' (anual)' : ''}` },
          },
        }],
        subscription_data: { metadata },
        payment_method_collection: 'always',
        ...(perfil?.stripe_customer_id ? { customer: perfil.stripe_customer_id } : { customer_email: user.email }),
        locale: 'pt-BR',
        success_url: `${SITE_URL}/dashboard?assinatura=sucesso&plano=${PLANO_CORPORATIVO}`,
        cancel_url: `${SITE_URL}/planos/corporativo?proposta=${p.id}`,
        metadata,
      }, { idempotencyKey: `corporativo-${p.id}-${p.stripe_session_id ?? 'primeira'}` }) // dois cliques = a mesma página
      const { data: gravada, error } = await db.from('propostas_corporativas').update({ stripe_session_id: session.id }).eq('id', id).eq('situacao', 'aberta').select('id')
      if (error || !gravada?.length) {
        await stripe.checkout.sessions.expire(session.id)
        if (error) throw new Error(error.message)
        return erro('cancelada', 409)
      }
      return NextResponse.json({ url: session.url })
    }
    return erro('acao', 400)
  } catch (e) { return falha(e, String(corpo?.acao)) }
}
