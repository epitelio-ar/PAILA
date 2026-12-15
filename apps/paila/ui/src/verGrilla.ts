// «Ver la grilla en grande» (el botón del renglón «Grilla» de la ficha): abre ese tema en Escuchando, donde está la onda de cerca con
// cada golpe. Lo menos sorpresivo: el tema queda cargado en el primer golpe y en pausa (no empieza a sonar solo); si ya es el que
// suena, se abre Escuchando sin tocar la reproducción. El botón avisa con `paila:ver-grilla`; App.tsx lo toma con `useVerGrilla`.
import { useEffect, useRef } from 'react'
import type { PageKey } from './nav'
import type { PlayRequest } from './playerprefs'

const EVENTO = 'paila:ver-grilla'
export interface VerGrilla { id: number; desde: number }

/** Desde el botón de la ficha: pide abrir el tema en Escuchando, empezando en `desde` segundos (el primer golpe). */
export const verGrillaEnGrande = (id: number, desde: number) => window.dispatchEvent(new CustomEvent<VerGrilla>(EVENTO, { detail: { id, desde } }))

/** El pedido al reproductor: cargar el tema en pausa en el primer golpe; null si ya es el que suena (solo se abre Escuchando). */
export function pedidoDeVerGrilla(d: VerGrilla, suena: number | null, ids: number[], label: string, at: number): PlayRequest | null {
  if (suena === d.id) return null
  return { kind: 'play', id: d.id, ids: ids.includes(d.id) ? ids : [d.id], label, at, desde: d.desde, pausado: true }
}

interface Estado { suena: number | null; ids: number[]; label: string; pedir: (r: PlayRequest) => void; ir: (p: PageKey) => void }
/** Lo que hace App con el aviso: el reproductor carga el tema (si no es el que suena) y se va a Escuchando. */
export const oyenteVerGrilla = (estado: () => Estado) => (e: Event) => {
  const a = estado(), r = pedidoDeVerGrilla((e as CustomEvent<VerGrilla>).detail, a.suena, a.ids, a.label, Date.now())
  if (r) a.pedir(r)
  a.ir('escuchando')
}

/** App.tsx: escucha el aviso del botón. */
export function useVerGrilla(suena: number | null, ids: number[], label: string, pedir: Estado['pedir'], ir: Estado['ir']) {
  const al = useRef<Estado>({ suena, ids, label, pedir, ir }); al.current = { suena, ids, label, pedir, ir }
  useEffect(() => {
    const f = oyenteVerGrilla(() => al.current)
    window.addEventListener(EVENTO, f)
    return () => window.removeEventListener(EVENTO, f)
  }, [])
}
