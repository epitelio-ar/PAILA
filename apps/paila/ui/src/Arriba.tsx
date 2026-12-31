// La barra de arriba: el logo, las cuatro solapas (Inicio, Tu música, Bandeja con lo que espera, y Arreglar), el buscador y, a la
// derecha, la tira con lo que PAILA está haciendo y los cambios por aplicar (Tira.tsx y ChangesBar.tsx, que llegan como `children`).
// El logo y las solapas son las piezas de las dos apps (@paila/diseno, Arriba.tsx).
import type { ReactNode } from 'react'
import { Marca, Solapas } from '@paila/diseno'
import logo from './assets/logo.png'
import { T } from './App.textos'
import { irAlContenido } from './atajos'
import { buscarArtistas, useBuscaArtistas } from './buscaArtistas'
import Buscador from './Buscador'
import { n } from './format'
import { useBandeja } from './hooks/useBandeja'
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
      <Marca logo={logo} nombre="PAILA" titulo={T.irInicio} onClick={() => onPage('home')} />
      <Solapas etiqueta={T.solapas} aca={aca} onIr={(id) => onPage(paginaDe(id))} solapas={SOLAPAS.map((s) => {
        const cuenta = s.id === 'bandeja' ? esperan : 0
        return { id: s.id, label: s.label, icon: s.icon, tip: cuenta ? `${s.help}. ${T.esperan(cuenta)}` : s.help, cuenta: cuenta ? n(cuenta) : null }
      })} />
      {/* en Artistas filtra ahí mismo; en las demás, busca en Temas */}
      <Buscador {...(page === 'artistas' ? { query: artistas, donde: ARTISTAS.label, onQuery: buscarArtistas } : { query, donde, onQuery })} onPaleta={onPaleta} />
      <div className="tira">{children}</div>
    </header>
  )
}
