// PLANO CORPORATIVO — sugestão de preço, validação, rota da proposta e webhook, com Stripe e banco FALSOS (nada é cobrado).
// Rodar: npx tsx scripts/check-corporativo.mts   (Node 22.15+)
import assert from 'node:assert/strict'
import * as modulo from 'node:module'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

type L = Record<string, any>
const g = globalThis as any
const T: Record<string, L[]> = (g.__T = {})
const chamadas: string[] = []
const sessoes: Record<string, L> = {}, assinaturas: Record<string, L> = {}, porChave: Record<string, string> = {}
const falharCancelamento = { ligado: false }
g.__usuario = null
class Q {
  f: ((l: L) => boolean)[] = []; op = 'ler'; v: any = null; n = Infinity
  constructor(public t: string) {}
  select() { return this } order() { return this } limit(n: number) { this.n = n; return this }
  eq(c: string, v: unknown) { this.f.push((l) => l[c] === v); return this }
  in(c: string, v: unknown[]) { this.f.push((l) => v.includes(l[c])); return this }
  or(s: string) { const p = s.split(',').map((x) => x.split('.eq.')); this.f.push((l) => p.some(([c, v]) => l[c] === v)); return this }
  insert(v: L) { this.op = 'criar'; this.v = v; return this } update(v: L) { this.op = 'mudar'; this.v = v; return this } upsert(v: L) { this.op = 'upsert'; this.v = v; return this }
  res() {
    const tab = (T[this.t] ??= [])
    if (this.op === 'criar') { const l = { id: crypto.randomUUID(), situacao: 'aberta', expira_em: new Date(Date.now() + 864e5).toISOString(), stripe_session_id: null, ...this.v }; tab.push(l); return [l] }
    if (this.op === 'upsert') { let l = tab.find((x) => x.user_id === this.v.user_id); if (l) Object.assign(l, this.v); else tab.push((l = { ...this.v })); return [l] }
    const a = tab.filter((l) => this.f.every((fn) => fn(l)))
    if (this.op === 'mudar') a.forEach((l) => Object.assign(l, this.v))
    return a.slice(0, this.n).map((l) => ({ ...l }))
  }
  maybeSingle() { return Promise.resolve({ data: this.res()[0] ?? null, error: null }) } single() { return this.maybeSingle() }
  then(a: any, b: any) { return Promise.resolve({ data: this.res(), error: null }).then(a, b) }
}
g.__db = { from: (t: string) => new Q(t), rpc: async () => ({ data: null, error: null }) }
g.__Stripe = class {
  checkout = { sessions: {
    create: async (p: L, o: L) => { const ja = porChave[o?.idempotencyKey]; if (ja) return sessoes[ja]; const id = `cs_${Object.keys(sessoes).length + 1}`; if (o) porChave[o.idempotencyKey] = id; return (sessoes[id] = { id, status: 'open', url: `https://pagar/${id}`, ...p }) },
    retrieve: async (id: string) => sessoes[id], expire: async (id: string) => { sessoes[id].status = 'expired'; chamadas.push(`expirar ${id}`) },
  } }
  coupons = { retrieve: async () => ({ id: 'c', valid: true }) }
  subscriptions = {
    retrieve: async (id: string) => assinaturas[id],
    cancel: async (id: string, o: L) => { if (falharCancelamento.ligado) throw new Error('stripe fora'); assinaturas[id].status = 'canceled'; chamadas.push(`encerrar ${id}${o.prorate ? ' com credito' : ''}`) },
  }
  webhooks = { constructEvent: (b: string) => JSON.parse(b) }
}
const falsos: Record<string, string> = {
  stripe: 'module.exports = { __esModule: true, default: globalThis.__Stripe }',
  '@sentry/nextjs': 'module.exports = { captureException() {} }',
  'next/headers': 'module.exports = { cookies: async () => ({ getAll: () => [] }) }',
  '@supabase/ssr': 'module.exports = { createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: globalThis.__usuario } }) }, from: globalThis.__db.from }) }',
  supabaseServico: 'module.exports = { sobDemanda: (f) => f(), clienteServicoSobDemanda: () => globalThis.__db }',
}
const pasta = mkdtempSync(join(tmpdir(), 'corporativo-'))
const arquivos = Object.fromEntries(Object.entries(falsos).map(([k, codigo], i) => { const arq = join(pasta, `${i}.cjs`); writeFileSync(arq, codigo); return [k, pathToFileURL(arq).href] }))
;(modulo as any).registerHooks({ resolve(e: string, c: unknown, prox: (e: string, c: unknown) => unknown) {
  const k = e in arquivos ? e : /supabaseServico(\.ts)?$/.test(e) ? 'supabaseServico' : null
  return k ? { url: arquivos[k], format: 'commonjs', shortCircuit: true } : prox(e, c)
} })
const ok = (n: string) => console.log(`OK — ${n}`)

const P = await import('../lib/propostaCorporativa')
const { limiteRelatorios, ehPlano } = await import('../lib/planos')
const rota = await import('../app/api/stripe/corporativo/route')
const checkout = await import('../app/api/stripe/create-checkout/route')
const webhook = await import('../app/api/stripe/webhook/route')

// 1. Sugestão a partir do Premium (contas à mão: 597,90 / 10 = 59,79 por pessoa)
assert.deepEqual(P.sugerirProposta(100, 'mensal'), { valor_centavos: 597900, ia_openai: 20000, ia_anthropic: 3000, ia_nota: 2500, relatorios: 3000 })
assert.equal(P.sugerirProposta(25, 'mensal').valor_centavos, 149475)
assert.equal(P.sugerirProposta(100, 'anual').valor_centavos, 5974800) // 497,90 × 12 × 10
assert.equal(P.sugerirProposta(3, 'mensal').valor_centavos, 59790)
assert.equal(P.centavosDe('12.500,90'), 1250090); assert.equal(P.centavosDe('5979'), 597900)
for (const v of ['', '12.50', 'abc', '-5', '1,234']) assert.ok(Number.isNaN(P.centavosDe(v)), v)
ok('valor sugerido pelo Premium e leitura do valor digitado')

// 2. Validação e limites
const boa = { cliente_nome: 'Grande SA', cliente_email: ' Diretor@Grande.com ', periodo: 'mensal', pessoas: 100, ...P.sugerirProposta(100, 'mensal') }
assert.equal(P.validarProposta(boa)?.cliente_email, 'diretor@grande.com')
for (const ruim of [{ valor_centavos: NaN }, { valor_centavos: 99 }, { valor_centavos: '597900' }, { pessoas: 0 }, { pessoas: 1.5 }, { ia_nota: -1 }, { periodo: 'x' }, { cliente_email: 'x' }, { cliente_nome: ' ' }]) assert.equal(P.validarProposta({ ...boa, ...ruim }), null, JSON.stringify(ruim))
assert.equal(limiteRelatorios({ plano: 'corporate', relatorios: 3000 }), 3000)
assert.equal(limiteRelatorios({ plano: 'enterprise', relatorios: null }), 300)
assert.equal(ehPlano('corporate'), false)
ok('proposta inválida recusada; limites dos outros planos iguais')

// 3. Rota
const como = (id: string | null, email = '') => { g.__usuario = id ? { id, email } : null }
const post = async (b: L, r: any = rota) => { const x = await r.POST(new Request('http://x/api', { method: 'POST', body: JSON.stringify(b), headers: { 'stripe-signature': 's' } })); return { s: x.status, j: await x.json() } }
const get = async (q = '') => { const { NextRequest } = await import('next/server'); const x = await rota.GET(new NextRequest(`http://x/api${q}`)); return { s: x.status, j: await x.json() } }
T.axioma_admins = [{ user_id: 'elias' }]
T.empresas = [{ id: 'e1', user_id: 'cli' }, { id: 'outra', user_id: 'zz', plano: 'pro', plano_ativo: true }]
T.perfis = [{ user_id: 'cli', plano: 'enterprise', plano_ativo: true, stripe_customer_id: 'cus1', stripe_subscription_id: 'sub_velha' }]
assinaturas.sub_velha = { status: 'active', created: 100 }; assinaturas.sub_nova = { status: 'active', trial_end: null, created: 200 }
como(null); assert.equal((await post({ acao: 'criar', proposta: boa })).s, 401)
como('cli', 'diretor@grande.com'); assert.equal((await post({ acao: 'criar', proposta: boa })).s, 403); assert.equal((await get()).s, 403)
como('elias', 'e@a.com'); const nova = await post({ acao: 'criar', proposta: boa }); assert.equal(nova.s, 200)
const id = nova.j.proposta.id
assert.equal((await get()).j.propostas.length, 1)
como('intruso', 'x@y.com'); assert.equal((await get(`?proposta=${id}`)).s, 404); assert.equal((await post({ acao: 'pagar', id })).s, 404); assert.equal((await post({ acao: 'cancelar', id })).s, 403)
como('cli', 'Diretor@Grande.com')
assert.equal((await get(`?proposta=${id}`)).j.souCliente, true)
const [p1, p2] = await Promise.all([post({ acao: 'pagar', id, valor_centavos: 1 }), post({ acao: 'pagar', id })])
assert.equal(p1.j.url, p2.j.url); assert.equal(Object.keys(sessoes).length, 1)
const sessao = Object.values(sessoes)[0]
assert.equal(sessao.line_items[0].price_data.unit_amount, 597900); assert.equal(sessao.discounts, undefined); assert.equal(sessao.metadata.assinatura_anterior, 'sub_velha')
assert.equal((await post({ plano: 'corporate' }, checkout)).s, 400)
ok('só administrador cria; só o cliente certo paga; preço vem do banco; dois cliques = uma cobrança')

como('semempresa', 'novo@x.com'); T.propostas_corporativas.push({ ...T.propostas_corporativas[0], id: crypto.randomUUID(), cliente_email: 'novo@x.com', stripe_session_id: null })
assert.equal((await post({ acao: 'pagar', id: T.propostas_corporativas[1].id })).j.error, 'sem_empresa')
T.propostas_corporativas[1].expira_em = '2020-01-01'; assert.equal((await post({ acao: 'pagar', id: T.propostas_corporativas[1].id })).j.error, 'vencida')
ok('sem empresa ou proposta vencida: não cobra')

// 4. Webhook: libera, grava o contrato, encerra o plano antigo; a Stripe repetindo o aviso não estraga nada
const ev = (type: string, object: L) => post({ type, data: { object } }, webhook)
const pago = { id: sessao.id, customer: 'cus1', subscription: 'sub_nova', payment_status: 'paid', metadata: sessao.metadata }
sessao.status = 'complete'
falharCancelamento.ligado = true; assert.equal((await ev('checkout.session.completed', pago)).s, 500)
falharCancelamento.ligado = false; assert.equal((await ev('checkout.session.completed', pago)).s, 200)
const e1 = T.empresas[0]
assert.equal(e1.plano, 'corporate'); assert.equal(e1.plano_ativo, true); assert.deepEqual(e1.contrato, { pessoas: 100, openai: 20000, anthropic: 3000, nota: 2500, relatorios: 3000 })
assert.equal(T.propostas_corporativas[0].situacao, 'paga'); assert.deepEqual(chamadas, ['encerrar sub_velha com credito'])
await ev('checkout.session.completed', pago); assert.equal(chamadas.length, 1)
await ev('customer.subscription.deleted', { id: 'sub_velha', customer: 'cus1' }); assert.equal(e1.plano_ativo, true); assert.equal(T.perfis[0].plano, 'corporate')
como('cli', 'diretor@grande.com'); assert.equal((await post({ acao: 'pagar', id })).j.error, 'paga')
await ev('customer.subscription.deleted', { id: 'sub_nova', customer: 'cus1' }); assert.equal(e1.plano_ativo, false)
assert.equal(T.empresas[1].plano, 'pro')
ok('pagamento libera o contrato, encerra o plano antigo e o cancelamento bloqueia')

// 5. Planos comuns continuam como antes
await ev('checkout.session.completed', { id: 'cs_x', customer: 'cus2', subscription: 'sub_nova', metadata: { userId: 'zz', plano: 'business' } })
assert.equal(T.empresas[1].plano, 'business'); assert.ok(!('contrato' in T.empresas[1]))
await ev('customer.subscription.deleted', { id: 'sub_nova', customer: 'cus2' }); assert.equal(T.empresas[1].plano, 'starter')
ok('planos comuns: mesma liberação e mesmo cancelamento de antes')

// 5b. Troca entre planos comuns: encerra só a anterior, sem derrubar a nova
const troca = async (status: string, extra: L = {}) => {
  chamadas.length = 0
  T.perfis = [{ user_id: 'zz', plano: 'pro', plano_ativo: true, stripe_customer_id: 'cus2', stripe_subscription_id: 'A' }]
  Object.assign(T.empresas[1], { plano: 'pro', plano_ativo: true, assinante_user_id: 'zz' })
  assinaturas.A = { status, created: 100, ...extra }; assinaturas.B = { status: 'active', created: 200 }
  como('zz', 'zz@x.com'); const n = Object.keys(sessoes).length
  assert.equal((await post({ plano: 'enterprise', periodo: 'mensal' }, checkout)).s, 200)
  const s = Object.values(sessoes)[n]; assert.equal(s.metadata.assinatura_anterior, 'A'); assert.equal(s.line_items[0].price_data.unit_amount, 59790)
  return { customer: 'cus2', subscription: 'B', metadata: s.metadata }
}
const compra = await troca('active')
falharCancelamento.ligado = true; assert.equal((await ev('checkout.session.completed', compra)).s, 500); falharCancelamento.ligado = false
await ev('checkout.session.completed', compra); await ev('checkout.session.completed', compra)
assert.deepEqual(chamadas, ['encerrar A com credito'])
await ev('customer.subscription.deleted', { id: 'A', customer: 'cus2' })
await ev('invoice.payment_failed', { customer: 'cus2', parent: { subscription_details: { subscription: 'A' } } })
assert.equal(T.empresas[1].plano, 'enterprise'); assert.equal(T.empresas[1].plano_ativo, true); assert.equal(T.perfis[0].plano_ativo, true)
await ev('invoice.payment_failed', { customer: 'cus2', parent: { subscription_details: { subscription: 'B' } } }); assert.equal(T.empresas[1].plano_ativo, false)
for (const [st, ex, esperado] of [['trialing', {}, ['encerrar A']], ['past_due', {}, ['encerrar A']], ['canceled', {}, []], ['active', { cancel_at_period_end: true }, []]] as [string, L, string[]][]) {
  await ev('checkout.session.completed', await troca(st, ex)); assert.deepEqual(chamadas, esperado, st)
}
// Duas telas de pagamento abertas (metadata vazio na segunda) e aviso atrasado da assinatura velha: só a antiga cai
const semMeta = await troca('active'); await ev('checkout.session.completed', { ...semMeta, metadata: { userId: 'zz', plano: 'enterprise' } }); assert.deepEqual(chamadas, ['encerrar A com credito'])
await ev('checkout.session.completed', { customer: 'cus2', subscription: 'A', metadata: { userId: 'zz', plano: 'pro' } }); assert.equal(assinaturas.B.status, 'active'); assert.equal(T.empresas[1].plano, 'enterprise'); assert.equal(T.perfis[0].stripe_subscription_id, 'B')
// 1ª assinatura: nada a encerrar
chamadas.length = 0; T.perfis = []; await ev('checkout.session.completed', { customer: 'c9', subscription: 'B', metadata: { userId: 'zz', plano: 'pro', assinatura_anterior: '' } }); assert.deepEqual(chamadas, [])
ok('troca de plano: encerra só a assinatura anterior, com crédito se em dia, e o plano novo continua')

// 5c. Compra direta no site: o navegador só informa as pessoas; preço e limites vêm do servidor
T.perfis = []; T.empresas.push({ id: 'g1', user_id: 'grande' }); como('grande', 'g@g.com')
for (const pessoas of [undefined, 10, 1001, 11.5, '25', -1]) assert.equal((await post({ plano: 'corporate', pessoas }, checkout)).s, 400, String(pessoas))
for (const [periodo, pessoas, centavos] of [['mensal', 11, 65769], ['mensal', 25, 149475], ['anual', 100, 5974800], ['mensal', 1000, 5979000]] as const) {
  const n = Object.keys(sessoes).length
  assert.equal((await post({ plano: 'corporate', periodo, pessoas, valor_centavos: 1 }, checkout)).s, 200)
  assert.equal(Object.values(sessoes)[n].line_items[0].price_data.unit_amount, centavos)
  assert.deepEqual(Object.values(sessoes)[n].discounts, periodo === 'anual' ? undefined : [{ coupon: 'c' }]) // desconto só no mensal
}
const direta = Object.values(sessoes).at(-2)!
await ev('checkout.session.completed', { customer: 'c7', subscription: 'B', metadata: direta.metadata })
const g1 = T.empresas.find((x) => x.id === 'g1')!
assert.equal(g1.plano, 'corporate'); assert.deepEqual(g1.contrato, { pessoas: 100, openai: 20000, anthropic: 3000, nota: 2500, relatorios: 3000 })
como('sozinho', 's@s.com'); assert.equal((await post({ plano: 'corporate', pessoas: 20 }, checkout)).j.error, 'sem_empresa')
ok('compra direta: preço por pessoa calculado no servidor e limites liberados')

for (const [periodo, com] of [['mensal', true], ['anual', false]] as const) {
  const n = Object.keys(sessoes).length; await post({ plano: 'pro', periodo }, checkout)
  assert.equal(!!Object.values(sessoes)[n].discounts, com, periodo)
}
ok('desconto de inauguração: só no plano mensal, em todos os planos')

// 6. Cancelar proposta fecha a página de pagamento aberta
como('elias', 'e@a.com'); const c = (await post({ acao: 'criar', proposta: boa })).j.proposta.id
como('cli', 'diretor@grande.com'); await post({ acao: 'pagar', id: c })
como('elias', 'e@a.com'); assert.equal((await post({ acao: 'cancelar', id: c })).s, 200); assert.match(String(chamadas.at(-1)), /^expirar/)
como('cli', 'diretor@grande.com'); assert.equal((await post({ acao: 'pagar', id: c })).j.error, 'cancelada')
ok('proposta cancelada não pode mais ser paga')
