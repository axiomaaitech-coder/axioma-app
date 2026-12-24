// PLANO CORPORATIVO — regras da proposta (preço, pessoas e IA combinados caso a caso). Sem banco nem Stripe aqui:
// a rota /api/stripe/corporativo e o webhook usam estas mesmas funções. SQL: PLANO-CORPORATIVO-SQL.sql.
import { PLANOS } from './planos'

export const PLANO_CORPORATIVO = 'corporate' // de propósito fora de PLANOS: o checkout comum recusa

export type Proposta = {
  id: string; cliente_nome: string; cliente_email: string; valor_centavos: number; periodo: 'mensal' | 'anual'
  pessoas: number; ia_openai: number; ia_anthropic: number; ia_nota: number; relatorios: number
  situacao: 'aberta' | 'paga' | 'cancelada'; expira_em: string; criado_em: string
  stripe_session_id?: string | null; stripe_subscription_id?: string | null
}
export type NovaProposta = Pick<Proposta, 'cliente_nome' | 'cliente_email' | 'valor_centavos' | 'periodo' | 'pessoas' | 'ia_openai' | 'ia_anthropic' | 'ia_nota' | 'relatorios'>

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const inteiro = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max

// Devolve a proposta limpa ou null (nunca "conserta" número inválido).
export function validarProposta(x: Record<string, unknown> | null | undefined): NovaProposta | null {
  if (!x) return null
  const nome = typeof x.cliente_nome === 'string' ? x.cliente_nome.trim() : ''
  const email = typeof x.cliente_email === 'string' ? x.cliente_email.trim().toLowerCase() : ''
  if (!nome || nome.length > 120 || email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null
  if (x.periodo !== 'mensal' && x.periodo !== 'anual') return null
  if (!inteiro(x.valor_centavos, 100, 99_999_999) || !inteiro(x.pessoas, 1, 100_000)) return null // 99.999.999 = teto da Stripe por cobrança
  if (![x.ia_openai, x.ia_anthropic, x.ia_nota, x.relatorios].every((v) => inteiro(v, 0, 1_000_000))) return null
  return {
    cliente_nome: nome, cliente_email: email, valor_centavos: x.valor_centavos as number, periodo: x.periodo, pessoas: x.pessoas as number,
    ia_openai: x.ia_openai as number, ia_anthropic: x.ia_anthropic as number, ia_nota: x.ia_nota as number, relatorios: x.relatorios as number,
  }
}

// Valor sugerido (Elias 2026-12-24): o Premium por pessoa × número de pessoas; IA e relatórios na mesma proporção.
// Nunca abaixo do Premium. É só sugestão: quem cria a proposta pode mudar cada número.
export function sugerirProposta(pessoas: number, periodo: 'mensal' | 'anual') {
  const p = PLANOS.enterprise
  const cobranca = periodo === 'anual' ? p.anualPorMesCentavos * 12 : p.mensalCentavos
  const proporcional = (v: number) => Math.round((v * Math.max(pessoas, p.pessoas)) / p.pessoas)
  return { valor_centavos: proporcional(cobranca), ia_openai: proporcional(p.ia.openai), ia_anthropic: proporcional(p.ia.anthropic), ia_nota: proporcional(p.ia.nota), relatorios: proporcional(p.relatorios) }
}

// Compra direta no site: até 10 pessoas o Premium já atende; acima do teto, só por proposta.
export const CORPORATIVO_MIN = PLANOS.enterprise.pessoas + 1, CORPORATIVO_MAX = 1000
export const pessoasValidas = (n: unknown): n is number => inteiro(n, CORPORATIVO_MIN, CORPORATIVO_MAX)

// "12.500,90" ou "12500,90" → centavos; qualquer outra coisa → NaN (validarProposta recusa).
export const centavosDe = (v: string) => /^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(v.trim()) ? Math.round(Number(v.trim().replace(/\./g, '').replace(',', '.')) * 100) : NaN

// Limites gravados na empresa (coluna contrato), lidos por equipe_vagas e ia_situacao.
export const contratoDaProposta = (p: Pick<NovaProposta, 'pessoas' | 'ia_openai' | 'ia_anthropic' | 'ia_nota' | 'relatorios'>) =>
  ({ pessoas: p.pessoas, openai: p.ia_openai, anthropic: p.ia_anthropic, nota: p.ia_nota, relatorios: p.relatorios })

export const ehDoCliente = (p: { cliente_email: string }, email: string) => p.cliente_email === email.trim().toLowerCase()

export function podePagar(p: Pick<Proposta, 'situacao' | 'expira_em'>, agora = new Date()): 'ok' | 'paga' | 'cancelada' | 'vencida' {
  if (p.situacao !== 'aberta') return p.situacao
  return new Date(p.expira_em) <= agora ? 'vencida' : 'ok'
}
