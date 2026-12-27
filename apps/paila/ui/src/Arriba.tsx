// La barra de arriba: el logo, las cuatro solapas (Inicio, Tu música, Bandeja con lo que espera, y Arreglar), el buscador y, a la
// derecha, la tira con lo que PAILA está haciendo y los cambios por aplicar (Tira.tsx y ChangesBar.tsx, que llegan como `children`).
import type { ReactNode } from 'react'
import logo from './assets/logo.png'
import { T } from './App.textos'
import { irAlContenido } from './atajos'
import { buscarArtistas, useBuscaArtistas } from './buscaArtistas'
import Buscador from './Buscador'
import { n } from './format'
import { useBandeja } from './hooks/useBandeja'
import { Icon } from './icons'
import { SOLAPAS, paginaDe, solapaDe } from './marco'
import { NAV_TOP, type PageKey } from './nav'

const ARTISTAS = NAV_TOP.find((x) => x.page === 'artistas')!

export default function Arriba({ page, onPage, query, donde, onQuery, onPaleta, children }: {
  page: PageKey; onPage: (p: PageKey) => void
  query: string; donde: string | null; onQuery: (q: string) => void
  /** Abrir Ctrl+K con el mouse. */
  onPaleta: () => void
  children: ReactNode
}) {
  const aca = solapaDe(page), { esperan } = useBandeja(), artistas = useBuscaArtistas()
  return (
    <header className="top">
      <button className="saltar" onClick={irAlContenido}>{T.saltar}</button>
      <button type="button" className="brand" title={T.irInicio} onClick={() => onPage('home')}><img src={logo} alt="" /><span className="brand-name">PAILA</span></button>
      <nav className="solapas" aria-label={T.solapas}>
        {SOLAPAS.map((s) => {
          const cuenta = s.id === 'bandeja' ? esperan : 0
          return (
            <button key={s.id} type="button" data-solapa={s.id} className={`solapa${aca === s.id ? ' on' : ''}`} aria-current={aca === s.id ? 'page' : undefined} title={cuenta ? `${s.help}. ${T.esperan(cuenta)}` : s.help} onClick={() => onPage(paginaDe(s.id))}>
              <Icon name={s.icon} size={17} />{s.label}{cuenta > 0 && <span key={cuenta} className="solapa-n num">{n(cuenta)}</span>}
            </button>
          )
        })}
      </nav>
      {/* en Artistas filtra ahí mismo; en las demás, busca en Temas */}
      <Buscador {...(page === 'artistas' ? { query: artistas, donde: ARTISTAS.label, onQuery: buscarArtistas } : { query, donde, onQuery })} onPaleta={onPaleta} />
      <div className="tira">{children}</div>
    </header>
  )
}
