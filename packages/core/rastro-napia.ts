// «¿Dónde quedó cada tema?» para las listas de NAPIA: lee su historial (historial.json, en sus datos: solo lectura) y le pasa al rastro
// (core/rastro-bajadas.ts) lo que llegó de cada lista, con la hora en que empezó a bajar. Cada lista dice cómo terminó: la cortaste,
// se frenó sola (la conexión, la cuenta) o terminó (core/sockseek/tanda.ts, comoTermino). Lo usa Sonido (apps/paila/electron/ipc/rastro.ts).
import path from 'node:path'
import type { Db } from './db'
import { leerHistorial, comoTermino } from './sockseek/tanda'
import { Rastreador, resumirRastro, type Entrada, type OpcionesRastro } from './rastro-bajadas'
import type { EntradaHistorial } from '@paila/shared/napia'
import type { DetalleRastro, ListaRastro } from '@paila/shared/types'

/** "todas": todo lo que llegó en todas las listas, una vez cada tema. */
export const TODAS = 'todas'

/** El historial de NAPIA de la primera carpeta de datos que lo tenga (la portable primero). */
export function historialNapia(carpetas: string[]): EntradaHistorial[] {
  for (const c of carpetas) { const h = leerHistorial(path.join(c, 'historial.json')); if (h.length) return h }
  return []
}

export function listaRastro(e: EntradaHistorial): ListaRastro {
  const { como, sinTerminar } = comoTermino(e)
  return { id: e.id, lista: e.lista, inicio: e.inicio, fin: e.fin, llegaron: e.llegaron.length, sinTerminar: como === 'terminada' ? 0 : sinTerminar, como, problema: e.problema }
}

/** Las listas donde llegó algo (la más nueva primero, como el historial). */
export function listasRastro(h: EntradaHistorial[]): ListaRastro[] {
  return h.filter((e) => e.llegaron.some((t) => t.path)).map(listaRastro)
}

const entradasDe = (e: EntradaHistorial): Entrada[] => e.llegaron.filter((t) => t.path).map((t) => ({ path: t.path!, desde: e.inicio, artist: t.artist, title: t.title }))

/** Dónde quedó cada tema de una lista (o de todas: lo que bajó dos veces cuenta una, con la hora de la primera). */
export function detalleRastro(db: Db, o: OpcionesRastro, h: EntradaHistorial[], id: string): DetalleRastro {
  const e = id === TODAS ? null : h.find((x) => x.id === id) ?? null
  let entradas: Entrada[]
  if (e) entradas = entradasDe(e)
  else if (id === TODAS) {
    const vistos = new Map<string, Entrada>()
    // de la más vieja a la más nueva: vale la primera vez que llegó
    for (const x of [...h].reverse()) for (const t of entradasDe(x)) { const key = path.resolve(t.path).toLowerCase(); if (!vistos.has(key)) vistos.set(key, t) }
    entradas = [...vistos.values()]
  } else entradas = []
  const temas = new Rastreador(db, o).seguirTodos(entradas)
  return { lista: e ? listaRastro(e) : null, temas, resumen: resumirRastro(temas) }
}
