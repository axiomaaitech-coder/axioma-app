'use client'
import { useCallback, useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useLanguage } from '../../../../lib/LanguageContext'
import { cinzel } from '../../nexus/fonteJose'
import { reais } from '../../../../lib/planos'
import { centavosDe, sugerirProposta, type NovaProposta, type Proposta } from '../../../../lib/propostaCorporativa'

type Lang = 'pt' | 'en' | 'es'
type Vista = Omit<Proposta, 'stripe_session_id' | 'stripe_subscription_id'>
const COR = { fundo: '#020810', cartao: '#101b3d', menta: '#2ecc9b', texto: '#ffffff', suave: '#bcd6f8', erro: '#fca5a5' }
const caixa = { background: COR.cartao, border: '1px solid rgba(46,204,155,0.35)', color: COR.texto }
const campo = 'w-full mt-1 px-3 py-2.5 rounded-lg text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#2ecc9b]'
const botao = 'px-5 py-3 rounded-xl text-sm font-bold disabled:opacity-60 inline-flex items-center justify-center gap-2'

const TXT = {
  pt: {
    tituloCliente: 'Sua proposta Corporativa', tituloAdmin: 'Propostas do plano Corporativo', subAdmin: 'Crie a proposta com o valor combinado e envie a mensagem ao cliente. O acesso é liberado sozinho após o pagamento.',
    nome: 'Empresa cliente', email: 'E-mail de login do cliente', valor: 'Valor por cobrança (R$)', periodo: 'Cobrança', mensal: 'Mensal', anual: 'Anual', porMes: 'por mês', porAno: 'por ano',
    pessoas: 'Pessoas por empresa', openai: 'IA comum por mês', anthropic: 'IA avançada por mês', nota: 'Notas lidas pela IA por mês', relatorios: 'Relatórios em PDF por mês',
    sugestao: 'Valor, IA e relatórios são sugeridos pelo Premium, na proporção do número de pessoas. Ajuste o que quiser.',
    criar: 'Criar proposta', pagar: 'Pagar com cartão', copiar: 'Copiar mensagem', copiada: 'Copiada', cancelar: 'Cancelar', confirmar: 'Confirmar cancelamento', nenhuma: 'Nenhuma proposta criada ainda.', validade: 'Válida até',
    renova: 'A assinatura é renovada automaticamente. Se você já tem um plano, ele é encerrado e o que não foi usado vira crédito.', seguro: 'Pagamento seguro via Stripe. O Axioma não vê os dados do cartão.', tentar: 'Tentar de novo',
    estado: { ok: 'Aguardando pagamento', paga: 'Paga', cancelada: 'Cancelada', vencida: 'Vencida' } as Record<string, string>,
    erros: { login: 'Entre na sua conta para continuar.', sem_permissao: 'Esta área é só da equipe Axioma.', nao_encontrada: 'Proposta não encontrada para este e-mail. Entre com o e-mail que recebeu a proposta.', dados: 'Confira os campos: há um valor ausente ou inválido.', sem_empresa: 'Cadastre sua empresa no Axioma antes de pagar.', paga: 'Esta proposta já foi paga.', cancelada: 'Esta proposta foi cancelada.', vencida: 'Esta proposta venceu. Peça uma nova à equipe.', copiar: 'Não foi possível copiar. Copie o texto abaixo.', falha: 'Algo deu errado. Tente de novo em instantes.' } as Record<string, string>,
    mensagem: (p: Vista, link: string, v: string) => `Olá! A proposta do Axioma Corporativo para ${p.cliente_nome} está pronta: ${v}, com até ${p.pessoas} pessoas por empresa.\n\n1. Crie sua conta ou entre em ${new URL(link).origin} com o e-mail ${p.cliente_email}\n2. Já conectado, abra: ${link}\n3. Confira os dados e pague com cartão. O acesso é liberado em seguida.`,
  },
  en: {
    tituloCliente: 'Your Corporate proposal', tituloAdmin: 'Corporate plan proposals', subAdmin: 'Create the proposal with the agreed price and send the message to the customer. Access is unlocked automatically after payment.',
    nome: 'Customer company', email: 'Customer login email', valor: 'Amount per charge (R$)', periodo: 'Billing', mensal: 'Monthly', anual: 'Yearly', porMes: 'per month', porAno: 'per year',
    pessoas: 'People per company', openai: 'Standard AI per month', anthropic: 'Advanced AI per month', nota: 'Invoices read by AI per month', relatorios: 'PDF reports per month',
    sugestao: 'Price, AI and reports are suggested from Premium, in proportion to the number of people. Adjust anything you like.',
    criar: 'Create proposal', pagar: 'Pay by card', copiar: 'Copy message', copiada: 'Copied', cancelar: 'Cancel', confirmar: 'Confirm cancellation', nenhuma: 'No proposals yet.', validade: 'Valid until',
    renova: 'The subscription renews automatically. If you already have a plan, it is ended and the unused part becomes credit.', seguro: 'Secure payment via Stripe. Axioma never sees your card details.', tentar: 'Try again',
    estado: { ok: 'Awaiting payment', paga: 'Paid', cancelada: 'Cancelled', vencida: 'Expired' } as Record<string, string>,
    erros: { login: 'Sign in to continue.', sem_permissao: 'This area is for the Axioma team only.', nao_encontrada: 'No proposal found for this email. Sign in with the email that received the proposal.', dados: 'Check the fields: a value is missing or invalid.', sem_empresa: 'Register your company in Axioma before paying.', paga: 'This proposal has already been paid.', cancelada: 'This proposal was cancelled.', vencida: 'This proposal has expired. Ask the team for a new one.', copiar: 'Could not copy. Copy the text below.', falha: 'Something went wrong. Try again shortly.' } as Record<string, string>,
    mensagem: (p: Vista, link: string, v: string) => `Hello! The Axioma Corporate proposal for ${p.cliente_nome} is ready: ${v}, with up to ${p.pessoas} people per company.\n\n1. Create your account or sign in at ${new URL(link).origin} with the email ${p.cliente_email}\n2. Once signed in, open: ${link}\n3. Check the details and pay by card. Access is unlocked right after.`,
  },
  es: {
    tituloCliente: 'Su propuesta Corporativa', tituloAdmin: 'Propuestas del plan Corporativo', subAdmin: 'Cree la propuesta con el valor acordado y envíe el mensaje al cliente. El acceso se libera solo después del pago.',
    nome: 'Empresa cliente', email: 'E-mail de acceso del cliente', valor: 'Valor por cobro (R$)', periodo: 'Cobro', mensal: 'Mensual', anual: 'Anual', porMes: 'por mes', porAno: 'por año',
    pessoas: 'Personas por empresa', openai: 'IA común por mes', anthropic: 'IA avanzada por mes', nota: 'Facturas leídas por IA por mes', relatorios: 'Informes en PDF por mes',
    sugestao: 'Valor, IA e informes se sugieren a partir del Premium, en proporción al número de personas. Ajuste lo que quiera.',
    criar: 'Crear propuesta', pagar: 'Pagar con tarjeta', copiar: 'Copiar mensaje', copiada: 'Copiado', cancelar: 'Cancelar', confirmar: 'Confirmar cancelación', nenhuma: 'Todavía no hay propuestas.', validade: 'Válida hasta',
    renova: 'La suscripción se renueva automáticamente. Si ya tiene un plan, se termina y lo no usado se convierte en crédito.', seguro: 'Pago seguro vía Stripe. Axioma no ve los datos de la tarjeta.', tentar: 'Intentar de nuevo',
    estado: { ok: 'Esperando pago', paga: 'Pagada', cancelada: 'Cancelada', vencida: 'Vencida' } as Record<string, string>,
    erros: { login: 'Inicie sesión para continuar.', sem_permissao: 'Esta área es solo del equipo Axioma.', nao_encontrada: 'No hay propuesta para este e-mail. Entre con el e-mail que recibió la propuesta.', dados: 'Revise los campos: falta un valor o no es válido.', sem_empresa: 'Registre su empresa en Axioma antes de pagar.', paga: 'Esta propuesta ya fue pagada.', cancelada: 'Esta propuesta fue cancelada.', vencida: 'Esta propuesta venció. Pida una nueva al equipo.', copiar: 'No se pudo copiar. Copie el texto de abajo.', falha: 'Algo salió mal. Intente de nuevo en instantes.' } as Record<string, string>,
    mensagem: (p: Vista, link: string, v: string) => `¡Hola! La propuesta de Axioma Corporativo para ${p.cliente_nome} está lista: ${v}, con hasta ${p.pessoas} personas por empresa.\n\n1. Cree su cuenta o entre en ${new URL(link).origin} con el e-mail ${p.cliente_email}\n2. Ya conectado, abra: ${link}\n3. Revise los datos y pague con tarjeta. El acceso se libera enseguida.`,
  },
}

async function api(corpo?: object, proposta?: string | null) {
  try {
    const r = await fetch(`/api/stripe/corporativo${proposta ? `?proposta=${encodeURIComponent(proposta)}` : ''}`,
      corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) } : undefined)
    const j = await r.json().catch(() => null)
    return r.ok && j ? j : { error: j?.error ?? 'falha' }
  } catch { return { error: 'falha' } }
}

export default function TelaCorporativo({ propostaId }: { propostaId: string | null }) {
  const { idioma } = useLanguage()
  const lang: Lang = idioma === 'en' || idioma === 'es' ? idioma : 'pt'
  const t = TXT[lang]
  return (
    <div className="min-h-screen px-4 py-10" style={{ background: COR.fundo, color: COR.texto }}>
      <div className="max-w-4xl mx-auto">
        <h1 className={`${cinzel.className} text-2xl md:text-4xl font-bold mb-2`} style={{ color: COR.menta }}>{propostaId ? t.tituloCliente : t.tituloAdmin}</h1>
        {propostaId ? <Cliente id={propostaId} lang={lang} /> : <Admin lang={lang} />}
      </div>
    </div>
  )
}

const valorPor = (p: Pick<Vista, 'valor_centavos' | 'periodo'>, lang: Lang) => `${reais(p.valor_centavos, lang)} ${p.periodo === 'anual' ? TXT[lang].porAno : TXT[lang].porMes}`
const estadoDe = (p: Vista) => p.situacao !== 'aberta' ? p.situacao : new Date(p.expira_em) <= new Date() ? 'vencida' : 'ok'
const dataDe = (iso: string, lang: Lang) => new Date(iso).toLocaleDateString(lang === 'en' ? 'en-US' : lang === 'es' ? 'es-ES' : 'pt-BR')
const Erro = ({ lang, codigo }: { lang: Lang; codigo: string }) => <p role="alert" className="my-4 text-sm font-semibold" style={{ color: COR.erro }}>{TXT[lang].erros[codigo] ?? TXT[lang].erros.falha}</p>

function Limites({ p, lang }: { p: Vista; lang: Lang }) {
  const t = TXT[lang], n = (v: number) => v.toLocaleString(lang === 'en' ? 'en-US' : 'pt-BR')
  return (
    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-sm">
      {([[t.pessoas, p.pessoas], [t.openai, p.ia_openai], [t.anthropic, p.ia_anthropic], [t.nota, p.ia_nota], [t.relatorios, p.relatorios]] as const).map(([r, v]) => (
        <div key={r} className="flex justify-between gap-4 py-1.5" style={{ borderBottom: '1px solid rgba(188,214,248,0.18)' }}><dt style={{ color: COR.suave }}>{r}</dt><dd className="font-bold tabular-nums">{n(v)}</dd></div>
      ))}
    </dl>
  )
}

function Cliente({ id, lang }: { id: string; lang: Lang }) {
  const t = TXT[lang]
  const [r, setR] = useState<{ proposta?: Vista; estado?: string; souCliente?: boolean; error?: string } | null>(null)
  const [indo, setIndo] = useState(false)
  const [erro, setErro] = useState('')
  useEffect(() => { let vivo = true; api(undefined, id).then((x) => { if (vivo) setR(x) }); return () => { vivo = false } }, [id])
  if (!r) return <Loader2 className="animate-spin mt-8" style={{ color: COR.menta }} />
  if (!r.proposta) return <Erro lang={lang} codigo={r.error ?? 'falha'} />
  const p = r.proposta
  const pagar = async () => {
    setIndo(true); setErro('')
    const x = await api({ acao: 'pagar', id })
    if (x.url) window.location.assign(x.url)
    else { setErro(x.error); setIndo(false) }
  }
  return (
    <div className="mt-6 rounded-2xl p-6 md:p-8" style={caixa}>
      <p className="text-lg font-semibold">{p.cliente_nome}</p>
      <p className={`${cinzel.className} text-3xl md:text-4xl font-bold my-3`}>{valorPor(p, lang)}</p>
      <p className="text-sm mb-6" style={{ color: COR.suave }}>{r.estado === 'ok' ? `${t.validade} ${dataDe(p.expira_em, lang)}` : t.estado[r.estado ?? '']}</p>
      <Limites p={p} lang={lang} />
      {erro && <Erro lang={lang} codigo={erro} />}
      {r.estado !== 'ok' ? <Erro lang={lang} codigo={r.estado ?? 'falha'} /> : r.souCliente && (
        <>
          <button onClick={pagar} disabled={indo} className={`${botao} w-full mt-8`} style={{ background: COR.menta, color: COR.cartao }}>{indo && <Loader2 size={16} className="animate-spin" />}{t.pagar}</button>
          <p className="text-xs mt-4" style={{ color: COR.suave }}>{t.renova}</p>
          <p className="text-xs mt-1" style={{ color: COR.suave }}>{t.seguro}</p>
        </>
      )}
    </div>
  )
}

const VAZIO = { cliente_nome: '', cliente_email: '', valor: '', periodo: 'mensal' as 'mensal' | 'anual', pessoas: '', ia_openai: '', ia_anthropic: '', ia_nota: '', relatorios: '' }
const inteiroDe = (v: string) => /^\d+$/.test(v.trim()) ? Number(v) : NaN

function Admin({ lang }: { lang: Lang }) {
  const t = TXT[lang]
  const [lista, setLista] = useState<Vista[] | null>(null)
  const [erro, setErro] = useState('')
  const [f, setF] = useState(VAZIO)
  const [salvando, setSalvando] = useState(false)
  const [copiada, setCopiada] = useState('')
  const [texto, setTexto] = useState('')
  const [cancelando, setCancelando] = useState('')
  const aplicar = useCallback((x: { propostas?: Vista[]; error?: string }) => { if (x.propostas) { setLista(x.propostas); setErro('') } else setErro(x.error ?? 'falha') }, [])
  useEffect(() => { let vivo = true; api().then((x) => { if (vivo) aplicar(x) }); return () => { vivo = false } }, [aplicar])

  if (!lista) return erro ? <><Erro lang={lang} codigo={erro} />{erro === 'falha' && <button className={botao} style={caixa} onClick={() => api().then(aplicar)}>{t.tentar}</button>}</> : <Loader2 className="animate-spin mt-8" style={{ color: COR.menta }} />

  const criar = async (e: React.FormEvent) => {
    e.preventDefault(); setSalvando(true); setErro('')
    const proposta: NovaProposta = { cliente_nome: f.cliente_nome, cliente_email: f.cliente_email, periodo: f.periodo, valor_centavos: centavosDe(f.valor), pessoas: inteiroDe(f.pessoas), ia_openai: inteiroDe(f.ia_openai), ia_anthropic: inteiroDe(f.ia_anthropic), ia_nota: inteiroDe(f.ia_nota), relatorios: inteiroDe(f.relatorios) }
    const x = await api({ acao: 'criar', proposta })
    if (x.proposta) { setLista([x.proposta, ...lista]); setF(VAZIO) } else setErro(x.error)
    setSalvando(false)
  }
  const copiar = async (p: Vista) => {
    const msg = t.mensagem(p, `${window.location.origin}/planos/corporativo?proposta=${p.id}`, valorPor(p, lang))
    setTexto(''); setErro('')
    try { await navigator.clipboard.writeText(msg); setCopiada(p.id) } catch { setErro('copiar'); setTexto(msg) }
  }
  const cancelar = async (p: Vista) => {
    if (cancelando !== p.id) return setCancelando(p.id)
    setCancelando(''); setErro('')
    const x = await api({ acao: 'cancelar', id: p.id })
    if (x.ok) setLista(lista.map((y) => y.id === p.id ? { ...y, situacao: 'cancelada' } : y)); else setErro(x.error)
  }
  // Mudou pessoas ou cobrança: recalcula a sugestão a partir do Premium (depois dá para ajustar cada campo).
  const comSugestao = (novo: typeof VAZIO) => {
    const n = inteiroDe(novo.pessoas)
    if (!(n > 0)) return setF(novo)
    const s = sugerirProposta(n, novo.periodo)
    setF({ ...novo, valor: (s.valor_centavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 }), ia_openai: String(s.ia_openai), ia_anthropic: String(s.ia_anthropic), ia_nota: String(s.ia_nota), relatorios: String(s.relatorios) })
  }
  const entrada = (k: Exclude<keyof typeof VAZIO, 'periodo'>, rotulo: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="text-sm font-medium">{rotulo}
      <input required value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={campo} style={{ background: '#ffffff', color: COR.cartao }} {...extra} />
    </label>
  )
  return (
    <>
      <p className="text-sm mb-6" style={{ color: COR.suave }}>{t.subAdmin}</p>
      <form onSubmit={criar} className="rounded-2xl p-6 grid grid-cols-1 sm:grid-cols-2 gap-4" style={caixa}>
        {entrada('cliente_nome', t.nome, { maxLength: 120 })}
        {entrada('cliente_email', t.email, { type: 'email' })}
        {entrada('pessoas', t.pessoas, { inputMode: 'numeric', onChange: (e) => comSugestao({ ...f, pessoas: e.target.value }) })}
        <label className="text-sm font-medium">{t.periodo}
          <select value={f.periodo} onChange={(e) => comSugestao({ ...f, periodo: e.target.value as 'mensal' | 'anual' })} className={campo} style={{ background: '#ffffff', color: COR.cartao }}>
            <option value="mensal">{t.mensal}</option><option value="anual">{t.anual}</option>
          </select>
        </label>
        <p className="sm:col-span-2 text-xs" style={{ color: COR.suave }}>{t.sugestao}</p>
        {entrada('valor', t.valor, { inputMode: 'decimal', placeholder: '5.979,00' })}
        {entrada('ia_openai', t.openai, { inputMode: 'numeric' })}
        {entrada('ia_anthropic', t.anthropic, { inputMode: 'numeric' })}
        {entrada('ia_nota', t.nota, { inputMode: 'numeric' })}
        {entrada('relatorios', t.relatorios, { inputMode: 'numeric' })}
        <button disabled={salvando} className={`${botao} self-end`} style={{ background: COR.menta, color: COR.cartao }}>{salvando && <Loader2 size={16} className="animate-spin" />}{t.criar}</button>
      </form>
      {erro && <Erro lang={lang} codigo={erro} />}
      {texto && <textarea readOnly value={texto} rows={7} className={campo} style={{ background: '#ffffff', color: COR.cartao }} onFocus={(e) => e.target.select()} />}
      <div className="mt-8 space-y-4">
        {!lista.length && <p className="text-sm" style={{ color: COR.suave }}>{t.nenhuma}</p>}
        {lista.map((p) => {
          const estado = estadoDe(p)
          return (
            <article key={p.id} className="rounded-2xl p-6" style={caixa}>
              <div className="flex flex-wrap justify-between gap-3 mb-4">
                <div className="min-w-0"><h2 className="font-bold break-words">{p.cliente_nome}</h2><p className="text-sm break-all" style={{ color: COR.suave }}>{p.cliente_email}</p></div>
                <div className="sm:text-right"><p className="font-bold">{valorPor(p, lang)}</p><p className="text-sm" style={{ color: estado === 'paga' ? COR.menta : COR.suave }}>{t.estado[estado]}{estado === 'ok' && ` · ${t.validade} ${dataDe(p.expira_em, lang)}`}</p></div>
              </div>
              <Limites p={p} lang={lang} />
              {p.situacao === 'aberta' && (
                <div className="flex flex-wrap gap-3 mt-5">
                  {estado === 'ok' && <button onClick={() => copiar(p)} className={botao} style={{ background: COR.menta, color: COR.cartao }}>{copiada === p.id ? t.copiada : t.copiar}</button>}
                  <button onClick={() => cancelar(p)} className={botao} style={{ border: `1px solid ${COR.suave}` }}>{cancelando === p.id ? t.confirmar : t.cancelar}</button>
                </div>
              )}
            </article>
          )
        })}
      </div>
    </>
  )
}
