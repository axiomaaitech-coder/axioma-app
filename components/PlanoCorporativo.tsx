import { Building, Loader2 } from 'lucide-react'
import { cinzel } from '../app/(interno)/nexus/fonteJose'
import { PLANOS, PLANO_DESCRICAO, PLANO_RECURSOS, reais } from '../lib/planos'

const TXT = {
  pt: { pessoas: (n: number) => `até ${n} pessoas`, mes: '/mês', ano: (v: string) => `cobrado ${v} por ano`, ia: 'IA por mês', comum: 'perguntas IA comum', avancada: 'perguntas IA avançada', notas: 'notas lidas pela IA', relatorios: 'relatórios em PDF' },
  en: { pessoas: (n: number) => `up to ${n} people`, mes: '/mo', ano: (v: string) => `billed ${v} per year`, ia: 'AI per month', comum: 'standard AI questions', avancada: 'advanced AI questions', notas: 'invoices read by AI', relatorios: 'PDF reports' },
  es: { pessoas: (n: number) => `hasta ${n} personas`, mes: '/mes', ano: (v: string) => `cobrado ${v} por año`, ia: 'IA por mes', comum: 'preguntas IA común', avancada: 'preguntas IA avanzada', notas: 'facturas leídas por IA', relatorios: 'informes en PDF' },
}

// Cartão largo do plano Corporativo, abaixo dos 4 planos (página inicial e tela Planos). Preço fechado, do catálogo.
export function PlanoCorporativo({ lang, periodo = 'mensal', botao, onComprar, carregando = false, desativado = false }: {
  lang: 'pt' | 'en' | 'es'; periodo?: 'mensal' | 'anual'; botao: string; onComprar: () => void; carregando?: boolean; desativado?: boolean
}) {
  const p = PLANOS.corporate, t = TXT[lang]
  const num = (v: number) => v.toLocaleString(lang === 'en' ? 'en-US' : 'pt-BR')
  return (
    <div className="max-w-7xl mx-auto mt-5 rounded-2xl p-6 md:p-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr] gap-6 lg:gap-10 lg:items-center text-left"
      style={{ background: '#101b3d', border: '1px solid rgba(46,204,155,0.35)', color: '#ffffff' }}>
      <div>
        <div className="flex items-center gap-3 mb-1">
          <Building size={22} style={{ color: '#2ecc9b' }} aria-hidden />
          <h3 className="text-2xl font-bold" style={{ color: '#2ecc9b', fontFamily: cinzel.style.fontFamily }}>{p.nome[lang]}</h3>
        </div>
        <p className="text-sm font-medium mb-4" style={{ color: '#ffffff' }}>{PLANO_DESCRICAO.corporate[lang]}</p>
        <ul className="space-y-2">
          {PLANO_RECURSOS.corporate[lang].map((r) => (
            <li key={r} className="flex items-start gap-2 text-sm font-medium" style={{ color: '#ffffff' }}>
              <span style={{ color: '#2ecc9b' }} aria-hidden>✓</span> <span>{r}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="rounded-xl p-4 text-sm" style={{ background: '#2ecc9b', color: '#101b3d' }}>
        <p className="font-bold mb-1" style={{ color: '#101b3d' }}>{t.ia}</p>
        <p>{num(p.ia.openai)} {t.comum}</p>
        <p>{num(p.ia.anthropic)} {t.avancada}</p>
        <p>{num(p.ia.nota)} {t.notas}</p>
        <p>{num(p.relatorios)} {t.relatorios}</p>
      </div>
      <div className="md:col-span-2 lg:col-span-1">
        <p className="flex flex-wrap items-end gap-x-1.5">
          <span className="text-3xl xl:text-4xl font-bold whitespace-nowrap" style={{ color: '#ffffff', fontFamily: cinzel.style.fontFamily }}>{reais(periodo === 'anual' ? p.anualPorMesCentavos : p.mensalCentavos, lang)}</span>
          <span className="text-sm mb-1" style={{ color: '#ffffff' }}>{t.mes}</span>
        </p>
        <p className="text-sm mt-1 font-medium" style={{ color: '#ffffff' }}>{t.pessoas(p.pessoas)}</p>
        {periodo === 'anual' && <p className="text-xs mt-1" style={{ color: '#ffffff' }}>{t.ano(reais(p.anualPorMesCentavos * 12, lang))}</p>}
        <button type="button" onClick={onComprar} disabled={carregando || desativado}
          className="mt-5 w-full px-6 py-3.5 rounded-xl font-black text-xs tracking-widest uppercase flex items-center justify-center gap-2 transition-transform hover:scale-[1.02] active:scale-95 disabled:opacity-60"
          style={{ background: '#2ecc9b', color: '#101b3d' }}>
          {carregando && <Loader2 size={16} className="animate-spin" />}{botao}
        </button>
      </div>
    </div>
  )
}
