// Ordenar y los discos incompletos (V64, PENDIENTES): cuando Ordenar va a juntar en su carpeta los temas de un disco (dos temas
// sueltos del mismo disco, o los que ya estaban más los que llegan), PAILA mira la lista oficial de ese disco (MusicBrainz, Deezer,
// Discogs: lo guardado de «Discos completos», core/albumrun.ts) y dice cuáles le faltan. Solo lo ofrece: si querés, se anotan para
// conseguirlos (motivo "falta del disco", como en Discos completos) y desde «Te faltan» van a NAPIA. PAILA no baja música.
// Solo lee la base (y la caché de internet); anotar lo hace AlbumCheck.toWanted. Tests: tests/ordenar-discos.test.ts.
import path from 'node:path'
import { visible, type Db } from './db'
import { albumDisc, albumKey, realAlbum, type AlbumGroup, type AlbumTrack } from './albums'
import type { AlbumCheck } from './albumrun'
import { normalize } from './dupnames'
import { fold } from './names'
import { conFuturo } from './organizer-futuro'
import { folderArtistOf, type TagRow } from './organizer'
import { propuestas } from './propuestas'
import { apagados, claveProp } from './revision-apagados'
import { setReason } from './sets'
import type { AlbumReport, DiscosAlOrdenar } from '@paila/shared/types'

/** Cuántos discos se muestran de una (los demás, con «y N más»). */
const TOPE = 30

const num = (v: string | null) => { const n = parseInt(v ?? '', 10); return Number.isFinite(n) && n > 0 ? n : null }
function masUsado(vs: (string | null)[]): string | null {
  const n = new Map<string, number>()
  for (const v of vs) if (v?.trim()) n.set(v.trim(), (n.get(v.trim()) ?? 0) + 1)
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

/**
 * Los discos que Ordenar va a juntar: de cada tema que cambia de carpeta (tildado y sin falla) con un disco de verdad en el tag (como va a
 * quedar, con los nombres para aplicar), todos los temas de ese disco que tenés, estén donde estén. Como Organizar, la carpeta de
 * un disco se arma desde 2 temas; los compilados ("Varios Artistas") y los sets no cuentan.
 */
export function discosQueSeJuntan(db: Db): AlbumGroup[] {
  const off = apagados(db)
  const destino = new Map<number, string>()
  // solo lo que cambia de carpeta: un nombre de archivo que se arregla en la misma carpeta no arma ningún disco
  const carpeta = (rel: string) => path.posix.dirname(rel).toLowerCase()
  for (const p of propuestas(db, 'mover')) if (!p.error && p.despues && carpeta(p.despues) !== carpeta(p.rel) && !off.has(claveProp(p.fileId, p.tipo))) destino.set(p.fileId, p.despues)
  if (!destino.size) return []
  const filas = db.prepare(`SELECT id, root_id AS rootId, rel_path AS rel, ext, kind, artist, album_artist AS albumArtist, title, album, track, year, genre, duration
    FROM files WHERE ${visible()} AND error IS NULL AND kind = 'musica'`).all() as unknown as TagRow[]
  const porDisco = new Map<string, { t: TagRow; base: string; disc: number | null; artista: string }[]>()
  for (const t of conFuturo(db, filas, true)) {
    if (!realAlbum(t.album) || setReason(t.rel, t.duration, t)) continue
    const artista = folderArtistOf(t)
    if (!artista || artista === 'Varios Artistas') continue
    const { base, disc } = albumDisc(t.album!)
    const k = `${fold(artista)}|${fold(base)}`
    porDisco.set(k, [...(porDisco.get(k) ?? []), { t, base, disc, artista }])
  }
  const out: AlbumGroup[] = []
  for (const items of porDisco.values()) {
    if (items.length < 2 || !items.some((x) => destino.has(x.t.id))) continue
    const artist = masUsado(items.map((x) => x.artista))!, album = masUsado(items.map((x) => x.base))!
    const dir = masUsado(items.map((x) => path.posix.dirname(destino.get(x.t.id) ?? x.t.rel))) ?? ''
    const tracks: AlbumTrack[] = items.map(({ t, disc }) => ({ id: t.id, rel: t.rel, title: t.title, artist: t.artist, track: num(t.track), disc, duration: t.duration ?? null, ext: t.ext }))
      .sort((a, b) => (a.disc ?? 1) - (b.disc ?? 1) || (a.track ?? 1e6) - (b.track ?? 1e6) || a.rel.localeCompare(b.rel, 'es', { numeric: true }))
    out.push({ key: albumKey(artist, album), dir, artist, album, year: masUsado(items.map((x) => x.t.year?.slice(0, 4) ?? null)), ownFolder: true, checkable: true, various: false, tracks })
  }
  return out.sort((a, b) => a.tracks.length - b.tracks.length || a.artist.localeCompare(b.artist, 'es') || a.album.localeCompare(b.album, 'es'))
}

/** Lo que ya está anotado para conseguir (o lo ignoraste): no se vuelve a ofrecer. */
function yaAnotados(db: Db): Set<string> {
  return new Set((db.prepare('SELECT artist, title FROM wanted WHERE file_id IS NULL').all() as { artist: string; title: string }[]).map((w) => `${normalize(w.artist)}|${normalize(w.title)}`))
}

/** El informe de cada disco que se junta, con lo que le falta sin lo ya anotado. */
export function informesAlOrdenar(db: Db, check: AlbumCheck, grupos = discosQueSeJuntan(db)): { grupo: AlbumGroup; r: AlbumReport }[] {
  const anotados = yaAnotados(db)
  return grupos.map((grupo) => {
    const r = check.reportOf(grupo)
    return { grupo, r: { ...r, missing: r.missing.filter((m) => !anotados.has(`${normalize(m.artist || r.artist)}|${normalize(m.title)}`)) } }
  })
}

/**
 * Lo que dice la línea de Ordenar: los discos que se juntan y les faltan temas según su lista oficial (con lo ya guardado, sin
 * pedir nada a internet), y cuántos todavía no se buscaron. Un disco que marcaste «No me interesa» (o «No revisar» en Discos
 * completos) no aparece; uno con la edición en duda tampoco (se elige en Discos completos).
 */
export function discosAlOrdenar(db: Db, check: AlbumCheck, informes = informesAlOrdenar(db, check)): DiscosAlOrdenar {
  const incompletos = informes.filter(({ r }) => r.status === 'faltan' && r.missing.length > 0 && r.edition)
    .map(({ grupo, r }) => ({ key: r.key, artista: r.artist, disco: r.album, total: r.edition!.tracks, tenes: r.edition!.tracks - r.missing.length, faltan: r.missing.map((m) => m.title), dir: grupo.dir }))
  return { incompletos: incompletos.slice(0, TOPE), masIncompletos: Math.max(0, incompletos.length - TOPE), faltanTotal: incompletos.reduce((a, d) => a + d.faltan.length, 0),
    sinBuscar: informes.filter(({ r }) => r.status === 'sin_buscar').length }
}

/** Anota para conseguir lo que les falta a esos discos (todos los incompletos si no se dice cuáles). Devuelve cuántos temas sumó. */
export function anotarAlOrdenar(db: Db, check: AlbumCheck, wanted: Parameters<AlbumCheck['toWanted']>[0], keys?: string[]): number {
  const rs = informesAlOrdenar(db, check).map((x) => x.r).filter((r) => r.status === 'faltan')
  return check.toWanted(wanted, keys ?? rs.map((r) => r.key), rs)
}
