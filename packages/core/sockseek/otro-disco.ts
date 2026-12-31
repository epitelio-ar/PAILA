// NAPIA: el mismo tema pedido de dos discos son dos pedidos (23/12). «De Música Ligera» de «Canción Animal» y la de «El Último Concierto» se
// llaman igual: NAPIA reconoce cada tema de una lista por artista y título (progress.ts; cambiar eso es E178), así que en una sola lista
// entra uno, y el otro se perdía sin aviso. Acá una lista así se parte: en la primera va todo y, detrás, otra con los repetidos de otro
// disco. El mismo tema del mismo disco sigue siendo uno solo; si de alguno no se sabe el disco, también (no hay cómo decir que es otro),
// pero ese no cuenta para los demás: antes, uno sin disco en el medio hacía perder al tercero, de un disco que sí se sabe (24/12).
// Qué es un repetido lo dice filas.ts. Tests: tests/napia-otro-disco.test.ts y, con NAPIA entera, napia-cierre.test.ts.
import type { NapiaList, NapiaOptions } from '@paila/shared/napia'
import { textos } from '@paila/shared/idioma'
import { sameSong } from '../listmatch'
import { comoSePide, repetido } from './filas'

const T = textos({ otro: { es: (n: number) => (n > 1 ? `(otro disco ${n})` : '(otro disco)'), en: (n: number) => (n > 1 ? `(other album ${n})` : '(other album)') } })

/** El mismo disco, con la misma vara que un título: «Canción Animal (Remastered)» es «Canción Animal». */
const mismoDisco = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase() || sameSong({ artist: '', title: a }, { artist: '', title: b })
/** ¿`t` ya está entre estos repetidos? Se compara con los que tienen disco; si no se sabe el suyo o el de ninguno, cuenta como el mismo. */
function yaEsta(suyos: { album?: string | null }[], t: { album?: string | null }): boolean {
  const conDisco = suyos.flatMap((s) => (s.album?.trim() ? [s.album] : []))
  return suyos.length > 0 && (!t.album?.trim() || !conDisco.length || conDisco.some((d) => mismoDisco(d, t.album!)))
}

/** La lista, partida si hace falta: casi siempre vuelve ella misma, sola. */
export function porDisco(list: NapiaList, o: Pick<NapiaOptions, 'sacarRemaster' | 'primeros'> & Partial<NapiaOptions>): NapiaList[] {
  if (list.disco) return [list] // un disco entero: todos son del mismo
  type Tema = NapiaList['tracks'][number]
  const partes: { temas: Tema[]; vistos: Map<string, ReturnType<typeof comoSePide<Tema>>[]> }[] = [{ temas: [], vistos: new Map() }]
  list.tracks.forEach((tema, i) => {
    const t = comoSePide(tema, o)
    const suyos = partes.map((p) => (p.vistos.get(repetido.clave(t)) ?? []).filter((s) => repetido(s, t)))
    let n = suyos.findIndex((ss) => yaEsta(ss, t)) // ya está, de este disco: va con él y filas.ts lo saca
    if (n < 0) n = suyos.findIndex((ss) => !ss.length)
    if (n < 0) { n = partes.length; partes.push({ temas: [], vistos: new Map() }) }
    if (n > 0 && o.primeros && i >= o.primeros) return // con «solo los primeros», los de más allá no se piden
    const p = partes[n], k = repetido.clave(t)
    // antes del que no dice el disco: de los repetidos se pide el primero (filas.ts), y así va el que se sabe
    const sinDisco = t.album?.trim() ? p.temas.findIndex((x) => !x.album?.trim() && repetido(comoSePide(x, o), t)) : -1
    p.temas.splice(sinDisco < 0 ? p.temas.length : sinDisco, 0, tema); p.vistos.set(k, [...(p.vistos.get(k) ?? []), t])
  })
  if (!partes.slice(1).some((p) => p.temas.length)) return [list]
  const { carpeta, ...resto } = list
  return partes.filter((p) => p.temas.length).map((p, i) => (i ? { ...resto, name: `${list.name} ${T.otro(i)}`, skipped: [], tracks: p.temas } : { ...list, tracks: p.temas }))
}
