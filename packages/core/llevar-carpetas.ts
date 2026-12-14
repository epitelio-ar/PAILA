// Llevar con carpetas por artista y disco (el autor, 13/12: «Toda tu música» al pendrive del auto o al celular; muchos estéreos
// navegan por carpetas y 3.000 temas en una sola no sirven): Artista/Disco/«NN - Título», con los criterios del Organizador
// (core/organizer.ts): una carpeta por artista aunque los tags lo escriban distinto, "Varios Artistas" para los compilados que
// tenés juntos (con el artista en el nombre de cada tema), y un tema solo de su disco sin carpeta de disco. Lo que no tiene disco
// va a "Artista/Sueltos" si ese artista también tiene discos; si no, directo en la carpeta del artista. Carpetas que aceptan
// Windows, FAT32 y exFAT, cortas. La usan export.ts (pendrive) y carry.ts (celular). Los originales no se tocan: es solo el nombre.
import path from 'node:path'
import type { Db } from './db'
import { COMPILATION_HERE, VARIOS, folderArtistOf, targetFor, type TagRow } from './organizer'
import { unificarCarpetas } from './organizer-unificar'
import { officialSpelling, wholeNames } from './organizer-names'
import { loose } from './names'
import type { CarpetasResumen } from '@paila/shared/types'

/** Lo suelto de un artista que también tiene discos. Se escribe en el pendrive: no se traduce. */
export const SUELTOS = 'Sueltos'
const DESCONOCIDO = 'Artista desconocido'
const REGLA = { rule: '%artista%/%album%/%n% - %titulo%', dest: '' }
/** En un compilado, el artista de cada tema va en el nombre: la carpeta dice "Varios Artistas". */
const REGLA_VA = { rule: '%artista%/%album%/%n% - %artista% - %titulo%', dest: '' }
/** Largo de cada carpeta: con el destino y el nombre del archivo queda lejos de los 260 de Windows. */
const MAX_CARPETA = 60
/** Nombres que Windows (y un pendrive) no deja usar aunque no tengan signos raros ("Aux", "Con"). */
const RESERVADO = /^(con|prn|aux|nul|com\d|lpt\d)$/i
/** Muchos estéreos de auto no muestran más que esto (carpetas en el pendrive o temas en una carpeta). */
export const TOPE_ESTEREO = 255

/** Dónde va un tema, relativo a la carpeta de destino: `dir` con /, `base` sin extensión. `rel`: dónde está hoy (para ordenar). */
export interface Lugar { dir: string; base: string; rel: string }

/**
 * Corta `s` a `max` unidades (lo que cuentan Windows y FAT32) sin partir una letra al medio: un emoji o una letra de fuera del plano
 * básico ocupan dos y, cortados entre las dos, la carpeta salía con un «�» (revisión del 13/12, m7).
 */
export function cortar(s: string, max: number): string {
  if (s.length <= max) return s
  const c = s.charCodeAt(max - 1)
  return s.slice(0, c >= 0xd800 && c <= 0xdbff ? max - 1 : max)
}

/** Una carpeta segura para Windows, FAT32 y exFAT: sin signos prohibidos ni punto o espacio al final, corta y en NFC. */
export function carpetaPendrive(s: string): string {
  let o = s.normalize('NFC').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/\s{2,}/g, ' ').replace(/^[\s.]+|[\s.]+$/g, '')
  if (o.length > MAX_CARPETA) o = cortar(o, MAX_CARPETA).replace(/[\s.]+$/, '')
  if (RESERVADO.test(o)) o = `${o}_`
  return o || DESCONOCIDO
}

/**
 * Un título o un disco como se lee bien en una pantalla chica, antes de sacarle lo que Windows no deja: "Live: 1992" → "Live - 1992"
 * (no "Live_ 1992"), "A / B" → "A - B", sin "?" ("Who's That Chick?" → "Who's That Chick", no "Chick_"), con comillas simples y sin
 * una extensión que quedó en el tag ("La_Original.mp3" daba "La_Original.mp3.mp3"). Organizar deja el
 * nombre del archivo como estaba para no renombrar lo ordenado; acá es una copia nueva y se puede elegir el mejor.
 */
export const legible = (s: string | null) => (s == null ? s : s.replace(/\.(mp3|wav|flac|m4a|aiff?|ogg|wma)$/i, '').replace(/\s*:\s+/g, ' - ').replace(/\s+\/\s+/g, ' - ').replace(/\//g, '-').replace(/"/g, "'").replace(/\?/g, '').replace(/\s{2,}/g, ' ').trim() || null)

/**
 * Dónde va cada tema (pura, para los tests). `rows`: los temas que se llevan (se copian: los de afuera no cambian). `whole`: los
 * nombres con coma que son un solo artista; `official`: el nombre oficial de un artista (los dos, de la caché de internet).
 */
export function lugaresLlevar(rows: TagRow[], o: { whole?: (n: string) => boolean; official?: (n: string) => string | null } = {}): Map<number, Lugar> {
  const rs = rows.map((r) => ({ ...r, title: legible(r.title), album: legible(r.album), whole: o.whole }))
  unificarCarpetas(rs, o.whole ?? (() => false), o.official ?? (() => null))
  const isVa = (r: TagRow) => !!r.albumArtist && VARIOS.test(r.albumArtist.trim())
  const albumKey = (r: TagRow) => `${loose(folderArtistOf(r))}|${loose(r.album ?? '')}`
  const dirOf = (r: TagRow) => `${r.rootId}|${path.posix.dirname(r.rel)}`
  const perAlbum = new Map<string, number>(), perDir = new Map<string, number>(), perAlbumDir = new Map<string, number>()
  const add = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1)
  for (const r of rs) {
    add(perDir, dirOf(r))
    if (r.album && targetFor(r, REGLA, false)) { add(perAlbum, albumKey(r)); add(perAlbumDir, `${albumKey(r)}|${dirOf(r)}`) }
  }
  // un compilado lleva su carpeta solo si sus temas están juntos donde están hoy (como en Organizar); si no, cada uno con su artista
  const compiladoSuelto = (r: TagRow) => {
    if (!isVa(r)) return false
    const n = perAlbumDir.get(`${albumKey(r)}|${dirOf(r)}`) ?? 0
    return n < COMPILATION_HERE || n * 2 < (perDir.get(dirOf(r)) ?? 0)
  }
  const crudo = new Map<number, string[]>()
  for (const r of rs) {
    const alone = !r.album || (perAlbum.get(albumKey(r)) ?? 0) < 2 || compiladoSuelto(r)
    let to = targetFor(r, REGLA, alone)
    const a = r.artist?.trim()
    if (to && to.split('/').length > 2 && to.startsWith('Varios Artistas/') && a && !VARIOS.test(a)) to = targetFor(r, REGLA_VA, alone)
    // sin título (o sin artista) Organizar no lo mueve; acá igual se lleva: con su artista (o "Artista desconocido") y su nombre
    const segs = to ? to.split('/') : [folderArtistOf(r) || DESCONOCIDO, path.posix.basename(r.rel)]
    segs[segs.length - 1] = segs[segs.length - 1].replace(/\.[^./]+$/, '')
    crudo.set(r.id, segs)
  }
  // "Sueltos" solo si el artista también tiene discos: uno con dos temas sueltos no necesita otra carpeta más para abrir
  const conDiscos = new Set([...crudo.values()].filter((s) => s.length > 2).map((s) => s[0].toLowerCase()))
  const out = new Map<number, Lugar>(), relDe = new Map(rs.map((r) => [r.id, r.rel]))
  const escrita = new Map<string, string>() // la misma carpeta, siempre escrita igual (en Windows "abc" y "ABC" son una)
  for (const [id, segs] of crudo) {
    const dirs = segs.slice(0, -1)
    if (dirs.length === 1 && conDiscos.has(dirs[0].toLowerCase())) dirs.push(SUELTOS)
    const dir = dirs.map(carpetaPendrive).join('/')
    if (!escrita.has(dir.toLowerCase())) escrita.set(dir.toLowerCase(), dir)
    out.set(id, { dir: escrita.get(dir.toLowerCase())!, base: segs[segs.length - 1], rel: relDe.get(id)! })
  }
  return out
}

/** Lo mismo, con los temas de la base (y los nombres con coma y oficiales que ya están en la caché de internet). */
export function lugaresDe(db: Db, ids: number[]): Map<number, Lugar> {
  const q = db.prepare(`SELECT id, root_id AS rootId, rel_path AS rel, ext, kind, artist, album_artist AS albumArtist, title, album, track, year, genre
    FROM files WHERE id = ?`)
  const rows = [...new Set(ids)].map((id) => q.get(id) as unknown as TagRow | undefined).filter((r): r is TagRow => !!r)
  return lugaresLlevar(rows, { whole: wholeNames(db, rows), official: officialSpelling(db, rows) })
}

/**
 * Para la vista previa: cuántas carpetas quedan (contando las de artista), las que pasan el tope de muchos estéreos y unas de
 * ejemplo repartidas (un disco, un compilado, unos sueltos y otras de punta a punta de la lista), cada una con sus primeros archivos.
 * Los ejemplos salen de las carpetas "comunes" (que empiezan con una letra y tienen más de un tema), si hay: las primeras por orden
 * alfabético suelen ser las raras ("[unknown]", "@Remixes") y no muestran cómo queda la mayoría.
 */
export function resumenCarpetas(items: { dir: string; name: string }[], cuantos = 6): CarpetasResumen {
  const por = new Map<string, string[]>(), todas = new Set<string>()
  for (const it of items) {
    por.set(it.dir, [...(por.get(it.dir) ?? []), it.name])
    const segs = it.dir.split('/')
    for (let k = 1; k <= segs.length; k++) todas.add(segs.slice(0, k).join('/').toLowerCase())
  }
  const todos = [...por.keys()]
  const comunes = todos.filter((d) => /^\p{L}/u.test(d) && por.get(d)!.length > 1)
  const dirs = comunes.length >= cuantos ? comunes : todos
  const elegidas: string[] = []
  const sumar = (d: string | undefined) => { if (d && !elegidas.includes(d) && elegidas.length < cuantos) elegidas.push(d) }
  const medio = (l: string[]) => l[Math.floor(l.length / 2)]
  sumar(medio(dirs.filter((d) => d.split('/').length > 1 && !d.endsWith(`/${SUELTOS}`) && por.get(d)!.length > 2)))
  sumar(dirs.find((d) => d.startsWith('Varios Artistas/')))
  sumar(medio(dirs.filter((d) => d.endsWith(`/${SUELTOS}`))))
  for (let i = 0; i < cuantos; i++) sumar(dirs[Math.floor(((i + 0.5) * dirs.length) / cuantos)])
  elegidas.sort((a, b) => todos.indexOf(a) - todos.indexOf(b))
  return {
    carpetas: todas.size,
    masDe255: todos.filter((d) => por.get(d)!.length > TOPE_ESTEREO),
    ejemplos: elegidas.map((d) => ({ dir: d, temas: por.get(d)!.length, archivos: por.get(d)!.slice(0, 3) })),
  }
}
