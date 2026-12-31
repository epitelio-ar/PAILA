// Los temas de una lista tal como se le piden a sockseek: sin «Remaster», la de estudio si se prefiere, sin repetidos y con «solo los
// primeros». Sin nada de Node, porque también los cuenta la pantalla de Buscar (el número de «Bajar N temas» es el de la tanda). El CSV y los
// argumentos: args.ts.
import type { ExportTrack } from '../listexport'
import { requestTitle, sameSong, titleParts } from '../listmatch'
import { NO_ESTUDIO, tituloDeEstudio } from '@paila/shared/como-se-pide'
import type { NapiaOptions, TrackProgress } from '@paila/shared/napia'

type Pide = Pick<NapiaOptions, 'sacarRemaster' | 'primeros'> & Partial<NapiaOptions>
/** Un tema como se le pide a sockseek, según las opciones. */
export const comoSePide = <T extends ExportTrack>(t: T, o: Pide): T & { estudio?: boolean } => { const r = o.sacarRemaster ? { ...t, title: requestTitle(t.title) } : t; return o.preferirEstudio ? deEstudio(r) : r }
/** ¿Es el mismo pedido? El mismo tema aunque cambie "feat." o un remaster (sameSong). `clave`: dos repetidos la tienen igual, así no se compara cada tema con todos. */
export const repetido = Object.assign(
  (a: ExportTrack, b: ExportTrack) => a.artist.toLowerCase() === b.artist.toLowerCase() && a.title.toLowerCase() === b.title.toLowerCase() || sameSong(a, b),
  { clave: (t: ExportTrack) => titleParts(t.title).base || t.title.toLowerCase() },
)

/**
 * Los temas tal como van a sockseek: con `sacarRemaster`, sin " - 2011 Remaster" (casi nadie lo usa en Soulseek); sin
 * repetidos ni renglones sin título (`repetido`; el mismo tema de otro disco ya viene en otra lista: otro-disco.ts; el que queda se lleva los `renglones` de los demás); con `primeros`, solo esos. Son también las filas del avance (sockseek las nombra igual).
 */
export function listRows<T extends ExportTrack>(tracks: T[], o: Pide): (T & { estudio?: boolean })[] {
  const seen = new Map<string, T[]>()
  const rows = tracks.map((t) => ({ ...comoSePide(t, o) })).filter((t) => {
    if (!t.title.trim()) return false
    const k = repetido.clave(t)
    const same = seen.get(k) ?? []
    const ya = same.find((s) => repetido(s, t))
    if (ya) { if (t.renglones) ya.renglones = [...(ya.renglones ?? []), ...t.renglones]; return false }
    seen.set(k, [...same, t]); return true
  })
  return o.primeros ? rows.slice(0, o.primeros) : rows
}

/**
 * Con «Buscar la de estudio en vez de la pedida»: "De Música Ligera (En Vivo)" se busca como "De Música Ligera", y un disco en vivo ("El Último
 * Concierto", "MTV Unplugged") no se usa para buscar (sockseek prefiere las carpetas con el nombre del disco: llevaría al vivo otra vez).
 * Solo se toca lo que está entre paréntesis o después de " - ": "Live Forever" (Oasis) queda igual. `estudio`: se le sacó algo.
 */
export function deEstudio<T extends ExportTrack>(t: T): T & { estudio?: boolean } {
  const title = tituloDeEstudio(t.title)
  const albumVivo = !!t.album && NO_ESTUDIO.test(t.album)
  if (title === t.title && !albumVivo) return t
  // la duración era la de la copia en vivo: con ella, sockseek elegía justo la versión en vivo (prueba real 05/12)
  return { ...t, title, duration: null, ...(albumVivo ? { album: null } : {}), estudio: true }
}

/** Un tema de la lista antes de empezar, como se muestra en el avance. */
export const enEspera = (r: ExportTrack): TrackProgress => ({ artist: r.artist, title: r.title, state: 'espera', percent: null, detail: null, path: null, format: null, ...(r.renglones ? { renglones: r.renglones } : {}) })
