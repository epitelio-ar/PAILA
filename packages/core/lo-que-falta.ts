// «Te faltan», una sola cuenta (E206): los temas de tus listas que no tenés, los que anotaste sueltos y los que les faltan a los discos que
// pediste completar (en dos discos son dos: el del vivo no es el de estudio). Sonido decía 647 contando lo anotado, aunque 184 ya no les faltaban a los discos, y NAPIA los volvía a
// buscar; más abajo, en la misma pantalla, los discos sumaban otra cosa. La referencia de un disco es la de siempre: lo que dice su lista de
// temas (core/faltan-grupos.ts). La usan Sonido (el número, los ejemplos y lo que manda), «Anotados para conseguir» de Mejorar calidad y
// «Anotar los N» de Discos completos. Tests: tests/numeros-te-faltan.test.ts.
import type { Db } from './db'
import { limpio, pideElTema, yaAnotado } from './falta-del-disco'
import type { Wanted } from './wanted'
import type { GrupoQueFalta, TemaQueFalta } from '@paila/shared/faltan'
import { siguePorMejorar, type AlbumReport, type WantedItem } from '@paila/shared/types'

const clave = (...x: (string | null)[]) => x.map((s) => limpio(s ?? '')).join('|')

export interface LoQueFalta {
  /** Los que ya están en la lista (tabla `wanted`), en el orden en que venían. */
  anotados: WantedItem[]
  /** Los que el disco pide y nadie anotó (cambió la edición, o se sumó un tema): se anotan al mandarlos. */
  sinAnotar: TemaQueFalta[]
  n: number
}

/** `items`: la lista entera (Wanted.list). `grupos`: lo que falta de cada disco (discosQueFaltan). */
export function loQueFalta(items: readonly WantedItem[], grupos: readonly GrupoQueFalta[]): LoQueFalta {
  const filas = items.filter((i) => i.fileId == null), abiertas = filas.filter((i) => siguePorMejorar(i.status))
  const porTitulo = new Map<string, WantedItem[]>()
  for (const i of abiertas) { const k = limpio(i.title); porTitulo.set(k, [...(porTitulo.get(k) ?? []), i]) }
  // de una lista traída, o anotado suelto: falta mientras no llegue. Uno anotado por un disco, solo si el disco lo sigue pidiendo
  const van = new Set(abiertas.filter((i) => i.requests.length || !i.reasons.includes('falta_disco') || !i.album).map((i) => i.key))
  const sinAnotar = new Map<string, TemaQueFalta>()
  for (const t of grupos.filter((g) => g.tipo === 'disco').flatMap((g) => g.temas)) {
    const c = porTitulo.get(limpio(t.title)) ?? []
    const fila = c.find((i) => !!i.album && pideElTema(i, t)) ?? c.find((i) => pideElTema(i, t))
    if (fila) van.add(fila.key)
    else sinAnotar.set(clave(t.artist, t.title, t.album), t)
  }
  const anotados = abiertas.filter((i) => van.has(i.key))
  return { anotados, sinAnotar: [...sinAnotar.values()], n: anotados.length + sinAnotar.size }
}

/** Antes de mandar a NAPIA todo lo que falta: anota lo que los discos piden y no estaba, y devuelve las claves de lo que va. */
export function anotarLoQueFalta(wanted: Wanted, grupos: readonly GrupoQueFalta[]): Set<string> {
  const f = loQueFalta(wanted.list(), grupos)
  return new Set([...f.anotados.map((i) => i.key), ...f.sinAnotar.map((t) => wanted.addMissing(t.artist, t.title, null, t.album))])
}

/** La lista sin los temas anotados que ya no hacen falta: el disco los tiene, o cambió de edición y no los pide. */
export function sinLoQueYaNoFalta(items: readonly WantedItem[], grupos: readonly GrupoQueFalta[]): WantedItem[] {
  const falta = new Set(loQueFalta(items, grupos).anotados.map((i) => i.key))
  return items.filter((i) => i.fileId != null || !siguePorMejorar(i.status) || falta.has(i.key))
}

/** De cada disco, cuántos de los que le faltan no están anotados todavía (lo que «Anotar» sumaría). `discos`: ya sin lo que tenés (sinLoQueTenes). */
export function porAnotar(db: Db, discos: readonly Pick<AlbumReport, 'key' | 'artist' | 'album' | 'status' | 'missing'>[]): Record<string, number> {
  const anotado = yaAnotado(db), contados = new Set<string>()
  const out: Record<string, number> = {}
  for (const r of discos) {
    if (r.status !== 'faltan') continue
    const nuevos = new Set(r.missing.filter((m) => !anotado(r, m)).map((m) => clave(m.artist || r.artist, m.title, r.album)).filter((k) => !contados.has(k)))
    for (const k of nuevos) contados.add(k) // el mismo disco en dos carpetas se anota una vez
    out[r.key] = (out[r.key] ?? 0) + nuevos.size
  }
  return out
}
