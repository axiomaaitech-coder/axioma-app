import { useState } from 'react'
import { Building, Loader2, Minus, Plus } from 'lucide-react'
import { cinzel } from '../app/(interno)/nexus/fonteJose'
import { CORPORATIVO, reais } from '../lib/planos'
import { CORPORATIVO_MAX, CORPORATIVO_MIN, pessoasValidas, sugerirProposta } from '../lib/propostaCorporativa'

const TXT = {
  pt: { pessoas: 'Quantas pessoas?', menos: 'Menos uma pessoa', mais: 'Mais uma pessoa', mes: '/mês', cada: 'por pessoa', ano: (v: string) => `cobrado ${v} por ano`, faixa: `Escolha de ${CORPORATIVO_MIN} a ${CORPORATIVO_MAX} pessoas.`, ia: 'IA por mês', comum: 'perguntas IA comum', avancada: 'perguntas IA avançada', notas: 'notas lidas pela IA', relatorios: 'relatórios em PDF' },
  en: { pessoas: 'How many people?', menos: 'One person less', mais: 'One person more', mes: '/mo', cada: 'per person', ano: (v: string) => `billed ${v} per year`, faixa: `Choose from ${CORPORATIVO_MIN} to ${CORPORATIVO_MAX} people.`, ia: 'AI per month', comum: 'standard AI questions', avancada: 'advanced AI questions', notas: 'invoices read by AI', relatorios: 'PDF reports' },
  es: { pessoas: '¿Cuántas personas?', menos: 'Una persona menos', mais: 'Una persona más', mes: '/mes', cada: 'por persona', ano: (v: string) => `cobrado ${v} por año`, faixa: `Elija de ${CORPORATIVO_MIN} a ${CORPORATIVO_MAX} personas.`, ia: 'IA por mes', comum: 'preguntas IA común', avancada: 'preguntas IA avanzada', notas: 'facturas leídas por IA', relatorios: 'informes en PDF' },
}

// Cartão largo do plano Corporativo, abaixo dos 4 planos (página inicial e tela Planos). O preço mostrado é o mesmo cálculo
// que o servidor refaz na hora de cobrar.
export function PlanoCorporativo({ lang, periodo = 'mensal', botao, onComprar, carregando = false, desativado = false }: {
  lang: 'pt' | 'en' | 'es'; periodo?: 'mensal' | 'anual'; botao: string; onComprar: (pessoas: number) => void; carregando?: boolean; desativado?: boolean
}) {
  const [texto, setTexto] = useState('25')
  const c = CORPORATIVO[lang], t = TXT[lang]
  const n = /^\d+$/.test(texto) ? Number(texto) : 0
  const valido = pessoasValidas(n)
  const limitado = Math.min(CORPORATIVO_MAX, Math.max(CORPORATIVO_MIN, n))
  const s = sugerirProposta(limitado, periodo)
  const porMes = periodo === 'anual' ? s.valor_centavos / 12 : s.valor_centavos
  const num = (v: number) => v.toLocaleString(lang === 'en' ? 'en-US' : 'pt-BR')
  const passo = (d: number) => setTexto(String(Math.min(CORPORATIVO_MAX, Math.max(CORPORATIVO_MIN, n + d))))
  const redondo = 'w-11 h-11 shrink-0 rounded-xl flex items-center justify-center transition-transform active:scale-95 disabled:opacity-40'
  return (
    <div className="max-w-7xl mx-auto mt-5 rounded-2xl p-6 md:p-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr] gap-6 lg:gap-10 text-left"
      style={{ background: '#101b3d', border: '1px solid rgba(46,204,155,0.35)', color: '#ffffff' }}>
      <div>
        <div className="flex items-center gap-3 mb-1">
          <Building size={22} style={{ color: '#2ecc9b' }} aria-hidden />
          <h3 className="text-2xl font-bold" style={{ color: '#2ecc9b', fontFamily: cinzel.style.fontFamily }}>{c.nome}</h3>
        </div>
        <p className="text-sm font-medium mb-4" style={{ color: '#ffffff' }}>{c.desc}</p>
        <ul className="space-y-2">
          {c.recursos.map((r) => (
            <li key={r} className="flex items-start gap-2 text-sm font-medium" style={{ color: '#ffffff' }}>
              <span style={{ color: '#2ecc9b' }} aria-hidden>✓</span> <span>{r}</span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <label className="block text-sm font-bold mb-2" style={{ color: '#ffffff' }} htmlFor="corporativo-pessoas">{t.pessoas}</label>
        <div className="flex gap-2 mb-2">
          <button type="button" aria-label={t.menos} onClick={() => passo(-1)} disabled={valido && n <= CORPORATIVO_MIN} className={redondo} style={{ border: '1px solid #2ecc9b', color: '#2ecc9b' }}><Minus size={18} /></button>
          <input id="corporativo-pessoas" inputMode="numeric" value={texto} onChange={(e) => setTexto(e.target.value.replace(/\D/g, '').slice(0, 5))} aria-invalid={!valido} aria-describedby="corporativo-faixa"
            className="w-full min-w-0 h-11 rounded-xl text-center text-lg font-bold outline-none focus-visible:ring-2 focus-visible:ring-[#2ecc9b]" style={{ background: '#ffffff', color: '#101b3d' }} />
          <button type="button" aria-label={t.mais} onClick={() => passo(1)} disabled={valido && n >= CORPORATIVO_MAX} className={redondo} style={{ border: '1px solid #2ecc9b', color: '#2ecc9b' }}><Plus size={18} /></button>
        </div>
        <p id="corporativo-faixa" className="text-xs mb-4 font-medium" style={{ color: valido ? '#ffffff' : '#fca5a5' }}>{t.faixa}</p>
        <div className="rounded-xl p-3 text-sm" style={{ background: '#2ecc9b', color: '#101b3d' }}>
          <p className="font-bold mb-1" style={{ color: '#101b3d' }}>{t.ia}</p>
          <p>{num(s.ia_openai)} {t.comum}</p>
          <p>{num(s.ia_anthropic)} {t.avancada}</p>
          <p>{num(s.ia_nota)} {t.notas}</p>
          <p>{num(s.relatorios)} {t.relatorios}</p>
        </div>
      </div>
      <div className="md:col-span-2 lg:col-span-1 flex flex-col justify-center" aria-live="polite">
        <p className="flex flex-wrap items-end gap-x-1.5">
          <span className="text-3xl xl:text-4xl font-bold whitespace-nowrap" style={{ color: '#ffffff', fontFamily: cinzel.style.fontFamily }}>{reais(porMes, lang)}</span>
          <span className="text-sm mb-1" style={{ color: '#ffffff' }}>{t.mes}</span>
        </p>
        <p className="text-sm mt-1 font-medium" style={{ color: '#ffffff' }}>{reais(porMes / limitado, lang)} {t.cada}</p>
        {periodo === 'anual' && <p className="text-xs mt-1" style={{ color: '#ffffff' }}>{t.ano(reais(s.valor_centavos, lang))}</p>}
        <button type="button" onClick={() => onComprar(n)} disabled={!valido || carregando || desativado}
          className="mt-5 w-full px-6 py-3.5 rounded-xl font-black text-xs tracking-widest uppercase flex items-center justify-center gap-2 transition-transform hover:scale-[1.02] active:scale-95 disabled:opacity-60"
          style={{ background: '#2ecc9b', color: '#101b3d' }}>
          {carregando && <Loader2 size={16} className="animate-spin" />}{botao}
        </button>
      </div>
    </div>
  )
}
