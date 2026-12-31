// Lo que espera en la Bandeja, con un solo dueño: lo que PAILA reconoció en la carpeta vigilada, cómo va la vigilancia y lo que se soltó
// en la ventana. De acá salen el número de la solapa (Arriba.tsx) y la pantalla (Inbox.tsx): antes la solapa sumaba lo soltado por su
// lado y la pantalla guardaba lo ignorado en el suyo, la solapa seguía en 9 con 3 adentro y lo ignorado volvía al salir (26/12).
import { useEffect, useState } from 'react'
import type { InboxItem, InboxResult, InboxWatchState } from '@paila/shared/types'
import { esperanEnBandeja } from '../bandejaDiscos'

export interface LoDeLaBandeja {
  /** La vigilancia (null: todavía no contestó). */
  vigia: InboxWatchState | null
  llegaron: InboxResult[]
  /** Lo soltado en la ventana. Lo que además está entre lo que llegó va ahí, que dice más: no se cuenta dos veces. */
  soltados: InboxItem[]
}

let actual: LoDeLaBandeja = { vigia: null, llegaron: [], soltados: [] }
const oyen = new Set<() => void>()
const poner = (x: Partial<LoDeLaBandeja>) => { actual = { ...actual, ...x }; for (const f of oyen) f() }
let pedido = 0

/** Vuelve a pedir lo que hay (al pasar, apartar, reemplazar o elegir otra carpeta). Vale solo la última respuesta. */
export async function refrescarBandeja(): Promise<void> {
  const yo = ++pedido
  const [llegaron, vigia] = await Promise.all([window.paila.inboxResults(), window.paila.inboxState()])
  if (yo === pedido) poner({ llegaron, vigia })
}
const callado = () => { void refrescarBandeja().catch(() => { /* sin respuesta: queda lo último */ }) }

/** Archivos soltados en la ventana, ya mirados: los nuevos primero; uno que ya estaba se pone al día. */
export const soltarEnBandeja = (items: InboxItem[]) => poner({ soltados: [...items, ...actual.soltados.filter((x) => !items.some((i) => i.path === x.path))] })
export const limpiarSoltados = () => poner({ soltados: [] })
/** Ese archivo ya se resolvió (se ignoró o reemplazó a uno tuyo): sale de los dos lados en el momento, y se vuelve a pedir. */
export function salioDeLaBandeja(ruta: string) {
  poner({ llegaron: actual.llegaron.filter((r) => r.path !== ruta), soltados: actual.soltados.filter((x) => x.path !== ruta) })
  callado()
}
export async function ignorarEnBandeja(ruta: string) { await window.paila.inboxIgnore(ruta); salioDeLaBandeja(ruta) }

let parar: (() => void) | null = null
/** Escucha la vigilancia mientras alguien mire: avisa a cada paso, pero lo que hay se pide de nuevo solo si terminó de revisar otro o si salió algo (desde cualquier pantalla). */
function mirar(f: () => void) {
  oyen.add(f)
  if (!parar) {
    parar = window.paila.onInboxUpdate((s) => {
      const otro = !actual.vigia || actual.vigia.processed !== s.processed || actual.vigia.salidas !== s.salidas || actual.vigia.folder !== s.folder
      poner({ vigia: s })
      if (otro) callado()
    })
    callado()
  }
  return () => { oyen.delete(f); if (!oyen.size) { parar?.(); parar = null } }
}

export function useBandeja(): LoDeLaBandeja & { /** El número de la solapa. */ esperan: number } {
  const [x, setX] = useState(actual)
  useEffect(() => { const f = () => setX(actual); f(); return mirar(f) }, [])
  const estan = new Set(x.llegaron.map((r) => r.path)), soltados = x.soltados.filter((s) => !estan.has(s.path))
  return { ...x, soltados, esperan: esperanEnBandeja(x.llegaron, soltados.length) }
}
