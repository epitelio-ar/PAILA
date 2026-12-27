// Organizar: un disco que llegó junto queda junto (el autor, 14/12: «me separó Toro y Pampa»). NAPIA bajó el disco entero, pero un
// tema traía de tag otro disco (el de donde lo sacó quien lo compartía: «Por Ser Yo», de «Piedra Libre»), y Ordenar lo mandaba suelto
// a la carpeta del artista. Si en una carpeta la mayoría (3 o más, y 60 %) es un mismo disco, lo del mismo artista que no tiene disco, o cuyo disco no
// tiene otros temas en la biblioteca, va a la carpeta de ese disco. Cambia en `rows` solo lo que usa la carpeta (como
// organizer-unificar.ts): los tags no se tocan. Lo que tiene su propio disco en otro lado sigue yendo con ese disco.
import path from 'node:path'
import { folderArtistOf, type TagRow } from './organizer'
import { loose } from './names'

/** Desde cuántos temas del mismo disco una carpeta "es" ese disco, y qué parte de la carpeta tienen que ser. */
const DISCO_MIN = 3, DISCO_PARTE = 0.6

export function discoJunto(rows: TagRow[], fuera: (r: TagRow) => boolean = () => false) {
  const artista = (r: TagRow) => loose(folderArtistOf(r))
  const clave = (r: TagRow) => `${r.rootId}|${artista(r)}|${loose(r.album ?? '')}`
  const enDisco = new Map<string, number>(), porCarpeta = new Map<string, TagRow[]>()
  for (const r of rows) {
    if (fuera(r)) continue
    if (r.album?.trim()) enDisco.set(clave(r), (enDisco.get(clave(r)) ?? 0) + 1)
    const d = `${r.rootId}|${path.posix.dirname(r.rel)}`
    const en = porCarpeta.get(d); if (en) en.push(r); else porCarpeta.set(d, [r]) // sin copiar la lista por tema: una carpeta puede tener miles
  }
  for (const rs of porCarpeta.values()) {
    if (rs.length < DISCO_MIN + 1) continue
    const votos = new Map<string, { n: number; r: TagRow }>()
    for (const r of rs) if (r.album?.trim()) { const v = votos.get(clave(r)); if (v) v.n++; else votos.set(clave(r), { n: 1, r }) }
    const top = [...votos.entries()].sort((a, b) => b[1].n - a[1].n)[0]
    if (!top || top[1].n < DISCO_MIN || top[1].n < DISCO_PARTE * rs.length) continue
    const [k, { r: modelo }] = top
    for (const r of rs) {
      if (clave(r) === k || artista(r) !== artista(modelo)) continue
      if (r.album?.trim() && (enDisco.get(clave(r)) ?? 0) >= 2) continue // su disco tiene otros temas: va con ellos
      r.album = modelo.album
    }
  }
}
