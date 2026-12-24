import { Building } from 'lucide-react'
import { cinzel } from '../app/(interno)/nexus/fonteJose'
import { CORPORATIVO, CONTATO_CORPORATIVO } from '../lib/planos'

// Cartão largo do plano Corporativo, abaixo dos 4 planos (página inicial e tela Planos).
export function PlanoCorporativo({ lang, contato = CONTATO_CORPORATIVO }: { lang: 'pt' | 'en' | 'es'; contato?: string }) {
  if (!contato) return null
  const c = CORPORATIVO[lang]
  const externo = contato.startsWith('https:')
  const email = contato.startsWith('mailto:') ? contato.slice(7).split('?')[0] : '' // escrito também: nem todo computador abre o programa de e-mail
  return (
    <div className="max-w-7xl mx-auto mt-5 rounded-2xl p-6 md:p-8 grid grid-cols-1 lg:grid-cols-[1fr_1.4fr_auto] gap-6 lg:gap-10 lg:items-center text-left"
      style={{ background: '#101b3d', border: '1px solid rgba(46,204,155,0.35)', color: '#ffffff' }}>
      <div>
        <div className="flex items-center gap-3 mb-1">
          <Building size={22} style={{ color: '#2ecc9b' }} aria-hidden />
          <h3 className="text-2xl font-bold" style={{ color: '#2ecc9b', fontFamily: cinzel.style.fontFamily }}>{c.nome}</h3>
        </div>
        <p className="text-sm font-medium mb-3" style={{ color: '#ffffff' }}>{c.desc}</p>
        <p className="text-2xl font-bold" style={{ color: '#ffffff', fontFamily: cinzel.style.fontFamily }}>{c.preco}</p>
        <p className="text-sm font-medium" style={{ color: '#ffffff' }}>{c.pessoas}</p>
      </div>
      <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2">
        {c.recursos.map((r) => (
          <li key={r} className="flex items-start gap-2 text-sm font-medium" style={{ color: '#ffffff' }}>
            <span style={{ color: '#2ecc9b' }} aria-hidden>✓</span> <span>{r}</span>
          </li>
        ))}
      </ul>
      <div className="text-center">
        <a href={contato} target={externo ? '_blank' : undefined} rel={externo ? 'noopener noreferrer' : undefined}
          className="px-6 py-3.5 rounded-xl font-black text-xs tracking-widest uppercase whitespace-nowrap block transition-transform hover:scale-105 active:scale-95"
          style={{ background: '#2ecc9b', color: '#101b3d' }}>
          {c.botao}
        </a>
        {email && <p className="mt-3 text-xs font-medium select-all break-all" style={{ color: '#ffffff' }}>{email}</p>}
      </div>
    </div>
  )
}
