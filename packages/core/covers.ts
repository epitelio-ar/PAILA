// "Tapas para todo": una tapa en buena resolución por disco (Cover Art Archive con la edición de MusicBrainz, sin clave),
// embebida en los temas y como cover.jpg en la carpeta. Solo propone: todo pasa por Cambios pendientes. Nunca pisa una tapa
// buena con una peor. Solo se manda el artista y el nombre del disco.
// Deezer e iTunes ya no dan tapas (13/12/2026): sus condiciones no dejan guardarlas ni ponerlas en los archivos de cada uno
// (docs/pruebas/2026-12-13-condiciones-de-uso.md; Deezer, decisión del autor en docs/DECISIONES.md). Lo que se había
// encontrado ahí no se propone más, y sus imágenes guardadas se sueltan (`soltarTapasDeOtrosServicios`).
import fs from 'node:fs'
import path from 'node:path'
import type { Db } from './db'
import { albumGroups, type AlbumGroup } from './albums'
import { albumBase, albumNumber, pickCandidates, titleKey } from './albumcheck'
import type { AlbumCheck } from './albumrun'
import type { Changes } from './changes'
import { imageInfo, side, type CoverStore } from './coverstore'
import { FOLDER_NAMES, findFile } from './foldercover'
import { ERR, OnlineCache, Polite, realFetch, type FetchFn } from './online/http'
import { Cancelado, Seguidas, conCorte, motivoDeCorte } from './online/motor'
import type { Avance } from './online/avance'
import { anotarFalla } from './fallas'
import { fold, loose } from './names'
import { breather } from './ops/run'
import { similarity } from './online/hits'
import { bytesDeTapa, seParece, tapaDeAdentro } from './tapa-adentro'
import { carpetasQueMejoran, conCarpetas, tapaParaCarpeta } from './tapa-carpeta'
import { findFfmpeg } from './probe'
import type { CoverProposal, ModoTapa } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'
import { DE_OTROS, guardarTapas, soltarLasQueArmoSola } from './covers-guardadas'

// por qué se propone (o no) una tapa: se ve en Discos y tapas
const T = textos({
  yaBuena: { es: (w: number, h: number) => `Ya tiene una tapa buena (${w}×${h})`, en: (w: number, h: number) => `It already has a good cover (${w}×${h})` },
  noSePudo: { es: (msg: string) => `No se pudo buscar: ${msg}`, en: (msg: string) => `Couldn't search: ${msg}` },
  carpeta: { es: (name: string) => `la carpeta (${name})`, en: (name: string) => `the folder (${name})` },
  wma: { es: 'Son WMA: no se les puede poner la tapa adentro (convertilos primero en "Programas de DJ")', en: 'They are WMA: a cover cannot be put inside them (convert them first in "DJ software")' },
  noEncontro: { es: 'No se encontró una tapa de buena resolución en internet', en: 'No good resolution cover was found on the internet' },
  sinDisco: { es: 'El disco no está conectado', en: "The drive isn't connected" },
  escaneo: { es: (w: number, h: number) => `La de internet no es cuadrada (${w}×${h}): suele ser un escaneo, con colores lavados. Queda la que tiene`, en: (w: number, h: number) => `The one online isn't square (${w}×${h}): it's usually a scan, with washed-out colors. Keeping the current one` },
  igualOMejor: { es: (w: number, h: number) => `La que tiene ya es igual o mejor (${w}×${h})`, en: (w: number, h: number) => `The one it has is already as good or better (${w}×${h})` },
})

/** Una tapa de este lado (o más) ya es buena: no se cambia. */
export const GOOD_SIDE = 1000
/** Menos que esto no vale la pena proponer. */
const MIN_SIDE = 500
const NO_EMBED = new Set(['wma', 'wmv', 'asf'])
/** De varios discos de Deezer con el mismo nombre, cuántos se comparan (cada uno es un pedido más). */
const MAX_CANDIDATES = 5

/** Cuadrada: las tapas digitales lo son; un escaneo sale apenas rectangular. */
export const cuadrada = (i: { width: number; height: number }) => Math.abs(i.width - i.height) <= Math.max(i.width, i.height) * 0.005
/** Entre dos tapas de internet, la cuadrada gana aunque sea algo más chica. */
const puntaje = (i: { width: number; height: number }) => side(i) * (cuadrada(i) ? 1 : 0.7)
type Tapa = { width: number; height: number; trackId: number }
interface Found { sha: string; width: number; height: number; bytes: number; source: string }

export { albumNumber } // vive en albumcheck.ts; se sigue ofreciendo desde acá
export const sameNumber = (a: string, b: string) => albumNumber(a) === albumNumber(b)

/**
 * ¿Un nombre es el otro más invitados? "Wisin & Yandel" contiene a "Wisin", "Rihanna feat. Drake" a "Rihanna"; "Luis Miguel del
 * Amargue" no contiene a "Luis Miguel": es otro artista (Deezer daba su "Grandes Éxitos" para el de Luis Miguel; repaso del 24/10).
 */
const withGuests = (long: string, short: string) => {
  const l = fold(long).trim(), s = fold(short).trim()
  if (!s || !l.startsWith(s)) return false
  const rest = l.slice(s.length).trim()
  return !rest || /^(?:&|,|;|\/|\+|feat\.?|ft\.?|featuring|x|y|and|with|con|vs\.?)(?:\s|$)/.test(rest)
}

/**
 * ¿Es este disco? El mismo nombre (sin "(Remastered)", "Deluxe"…) con el mismo número final, y el mismo artista. 'quizas': un
 * artista contiene al otro con algo más que no es un invitado ("Robert Glasper Experiment", pero también "Luis Miguel del Amargue"):
 * vale solo si el disco tiene alguno de tus temas.
 */
export function albumMatch(g: AlbumGroup, artist: string, album: string): 'si' | 'quizas' | null {
  const a = albumBase(album), b = albumBase(g.album)
  if (!(a === b || (similarity(a, b) >= 0.85 && sameNumber(album, g.album)))) return null
  const x = loose(artist), y = loose(g.artist)
  if (g.various || x === y || withGuests(artist, g.artist) || withGuests(g.artist, artist) || similarity(x, y) >= 0.8) return 'si'
  return x.includes(y) || y.includes(x) ? 'quizas' : null
}
export const sameAlbum = (g: AlbumGroup, artist: string, album: string) => albumMatch(g, artist, album) === 'si'
/** ¿Es del año de tus tags? (sin año en tus tags, no se puede saber: no) */
const sameYear = (g: AlbumGroup, date: string | null | undefined) => !!g.year && !!date && date.startsWith(g.year.slice(0, 4))

export interface DeezerAlbum { id?: number; title: string; artist?: { name: string }; cover_xl?: string }
export interface DeezerAlbumInfo { release_date?: string; tracks?: { data?: { title: string }[] } }
/**
 * Varios discos de Deezer con el mismo nombre ("Grandes Éxitos" de Luis Miguel hay más de uno): el que tiene más de tus temas; si
 * empatan, el del año de tus tags, y después el que tiene menos temas que no son tuyos. Si no se puede decidir, el primero, como
 * antes (el autor, 24/10).
 */
export async function pickByTracks(g: AlbumGroup, cands: DeezerAlbum[], info: (id: number) => Promise<DeezerAlbumInfo | null>, unsure: Set<DeezerAlbum> = new Set()): Promise<DeezerAlbum | undefined> {
  const mine = new Set(g.tracks.map((t) => titleKey(t.title ?? '', t.artist ?? g.artist)).filter(Boolean))
  let best = cands.find((c) => !unsure.has(c)), bestScore = -1
  for (const c of cands.slice(0, MAX_CANDIDATES)) {
    const a = c.id == null ? null : await info(c.id)
    if (!a) continue
    const list = a.tracks?.data ?? []
    // cada tema tuyo cuenta una vez (la "Super Deluxe" trae también la versión en vivo de alguno)
    const matched = new Set(list.map((t) => titleKey(t.title, g.artist)).filter((k) => mine.has(k))).size
    const year = g.year && a.release_date?.startsWith(g.year.slice(0, 4)) ? 1 : 0
    // después, el de menos temas que no son tuyos: el disco original antes que la "Super Deluxe" ("Appetite for Destruction")
    const score = matched * 1000 + year * 100 - Math.min(99, list.length - matched)
    // "Luis Miguel del Amargue": ninguno de tus temas, es otro artista; un compilado ("Reggaeton Classics") vale también con tu año
    if (unsure.has(c) && !matched && !(g.various && year)) continue
    if (score > bestScore) { best = c; bestScore = score }
  }
  return best
}

export class Covers {
  private cache: OnlineCache
  private caa: Polite
  last: CoverProposal[] = []
  /** El lado de la tapa embebida de cada tema, de la última revisión (0 = sin tapa). Se guarda con lo encontrado (covers-guardadas.ts). */
  sides = new Map<number, number>()
  constructor(private db: Db, private changes: Changes, private pathOf: (id: number) => string | null, private albums: AlbumCheck,
    private opts: { ua: string; fetchFn?: FetchFn; gapMs?: number; ffmpeg?: string | null }) {
    this.cache = new OnlineCache(db)
    // el ritmo de cada servicio: online/ritmo.ts (`gapMs` solo lo pasan los tests)
    this.caa = new Polite('Cover Art Archive', opts.gapMs, opts.fetchFn ?? realFetch, opts.ua)
  }
  private get store(): CoverStore { return this.changes.covers }
  private get ffmpeg(): string | null { return this.opts.ffmpeg ?? findFfmpeg() }

  /** Baja una imagen y la guarda; null si no hay (404) o no es una imagen. */
  private async image(http: Polite, url: string, source: string): Promise<Found | null> {
    const res = await http.get(url, { Accept: 'image/*' })
    if (res.status === 404) return null
    if (!res.ok) throw new Error(ERR.respondio(http.name, res.status))
    const bytes = new Uint8Array(await res.arrayBuffer!())
    const info = imageInfo(bytes)
    if (!info || info.mime !== 'image/jpeg') return null // el cover.jpg tiene que ser JPG
    return { sha: this.store.put(bytes), width: info.width, height: info.height, bytes: bytes.length, source }
  }

  /** La mejor tapa de internet para un disco (guardada en la caché: no se vuelve a buscar). */
  async find(g: AlbumGroup, mb: { id: string; groupId: string | null } | null): Promise<Found | null> {
    // los compilados se buscan una vez más con la regla nueva (temas o año): lo guardado antes pudo ser la tapa de otro que se llama igual
    const key = g.various ? `tapa|varios2|${g.key}` : `tapa|${g.key}`
    const hit = this.cache.get<Found | null>('tapas', key)
    // una tapa encontrada antes en Deezer o iTunes no vale: se busca de nuevo en las fuentes que sí lo permiten
    if (hit?.status === 'ok' && (!hit.data || (!DE_OTROS.has(hit.data.source) && this.store.path(hit.data.sha)))) return hit.data
    const tries: (() => Promise<Found | null>)[] = []
    let release = mb
    if (!release) {
      // un compilado con nombre genérico ("Reggaeton Classics" hay muchos): la edición, solo si es de tu año
      const e = pickCandidates(await this.albums.sources.editions(g.artist, g.album), g, 1).filter((x) => !g.various || sameYear(g, x.date))[0]
      release = e ? { id: e.id, groupId: e.groupId } : null
    }
    if (release) {
      tries.push(() => this.image(this.caa, `https://coverartarchive.org/release/${release!.id}/front-1200`, 'Cover Art Archive'))
      if (release.groupId) tries.push(() => this.image(this.caa, `https://coverartarchive.org/release-group/${release!.groupId}/front-1200`, 'Cover Art Archive'))
    }
    let best: Found | null = null
    for (const t of tries) {
      const f = await t()
      if (f && side(f) >= MIN_SIDE && (!best || puntaje(f) > puntaje(best))) best = f
      if (best && side(best) >= GOOD_SIDE) break
    }
    // una consulta que falla corta la búsqueda (find tira): "no hay tapa" se guarda solo si se preguntó todo
    this.cache.put('tapas', key, 'ok', best)
    return best
  }

  /** Cómo está cada disco hoy: la tapa más chica entre sus temas, cuántos no tienen y la de la carpeta. */
  local(g: AlbumGroup): { min: Tapa | null; minAny: Tapa | null; max?: Tapa | null; without: number; folder: CoverProposal['folder']; win: { width: number; height: number } | null } {
    let min: Tapa | null = null, max: Tapa | null = null, without = 0
    for (const t of g.tracks) {
      const p = this.pathOf(t.id)
      if (!p || NO_EMBED.has(t.ext.toLowerCase())) continue
      let info: { width: number; height: number } | null = null
      try { const b = bytesDeTapa(p); info = b ? imageInfo(b) : null } catch (e) { anotarFalla('leer la tapa de adentro del archivo', e); continue } // la librería de tags no lo puede abrir: no se toca
      this.sides.set(t.id, side(info))
      if (!info) { without++; continue }
      if (!min || side(info) < side(min)) min = { width: info.width, height: info.height, trackId: t.id }
      if (!max || side(info) > side(max)) max = { width: info.width, height: info.height, trackId: t.id }
    }
    let folder: CoverProposal['folder'] = null, win: { width: number; height: number } | null = null
    const first = (g.enSuCarpeta ?? g.tracks.map((t) => t.id)).map((id) => this.pathOf(id)).find(Boolean)
    if (g.ownFolder && first) {
      for (const n of FOLDER_NAMES) {
        const f = findFile(path.dirname(first), n)
        const info = f ? imageInfo(fs.readFileSync(f)) : null
        if (info && (!folder || side(info) > side(folder))) folder = { name: path.basename(f!), width: info.width, height: info.height }
        if (info && n === 'folder.jpg') win = info // el de Windows Media: se reemplaza si es más chico
      }
    }
    return { min: without ? null : min, minAny: min, max, without, folder, win }
  }

  /** Propuestas para todos los discos (los de Tu música): lee cómo están y busca lo que falta en internet. */
  scan(onProgress: (p: Avance) => void, isCancelled: () => boolean): Promise<CoverProposal[]> {
    return conCorte(isCancelled, [this.caa, this.albums.sources], () => this.revisar(onProgress, isCancelled))
  }
  private async revisar(onProgress: (p: Avance) => void, isCancelled: () => boolean): Promise<CoverProposal[]> {
    // nada de lo que sigue deja la ventana sin respuesta más de unos ms seguidos (banco del 14/12: el pedido trababa 0,46 s): primero
    // se suelta el proceso para que el pedido conteste, y después cada vuelta cede cuando pasaron ~30 ms
    const ceder = breather(30)
    await new Promise((r) => setImmediate(r))
    const groups = albumGroups(this.db)
    await new Promise((r) => setImmediate(r))
    const mb = await this.albums.mbReleasesLuego(ceder)
    const out: CoverProposal[] = []
    // va disco por disco (una cadena de intentos, no una lista de pedidos), con el ritmo, el corte y la regla de fallas del motor común
    let done = 0, found = 0, errors = 0
    const seguidas = new Seguidas()
    for (const g of groups) {
      await ceder()
      if (isCancelled()) break
      onProgress({ done, total: groups.length, current: `${g.artist} - ${g.album}`, found, errors })
      const l = this.local(g)
      const base: CoverProposal = { key: g.key, dir: g.dir, artist: g.artist, album: g.album, tracks: g.tracks.length, current: l.min, without: l.without, propia: l.without ? l.max ?? null : null, folder: l.folder, proposed: null, embed: 0, folderFile: false, windowsFolder: false, why: null }
      // ya está todo bien: cada tema con una buena adentro y, si la carpeta es del disco, una buena en la carpeta
      const inside = g.tracks.filter((t) => this.sides.has(t.id))
      if (inside.every((t) => this.sides.get(t.id)! >= GOOD_SIDE) && (!g.ownFolder || (l.folder && side(l.folder) >= GOOD_SIDE && (!l.win || side(l.win) >= GOOD_SIDE)))) {
        out.push(this.anotar(g, inside.length ? { ...base, why: T.yaBuena(l.minAny!.width, l.minAny!.height) } : await this.decide(g, base, l, null))); done++; continue
      }
      let f: Found | null = null
      try {
        // la carpeta ya tiene una buena (un Front.jpg de 1200) y los temas una chica adentro: se usa esa, sin ir a internet
        f = this.fromFolder(g, l) ?? await this.find(g, mb.get(g.key) ?? null)
        seguidas.ok()
      } catch (e) {
        if (e instanceof Cancelado) break
        errors++
        out.push({ ...base, why: T.noSePudo((e as Error).message) }); done++
        if (seguidas.falla(e)) throw new Error(motivoDeCorte(e))
        continue
      }
      out.push(this.anotar(g, await this.decide(g, base, l, f, ceder)))
      if (f) found++
      done++
    }
    onProgress({ done, total: groups.length, current: '', found, errors })
    this.last = out
    guardarTapas(this.db, out, this.sides) // queda en la base: salís, volvés (o cerrás PAILA) y sigue ahí
    return out
  }

  /**
   * Lo que se decidió de cada disco queda en la base (si hay una tapa para poner o no): de ahí cuenta el estado de la colección
   * (core/estado-grupos.ts) los discos con tapa para poner y los que nunca se revisaron. Un disco que no se pudo revisar no se anota.
   * Y lo que PAILA había sumado sola a la lista con otra imagen sale (core/covers-guardadas.ts): la pantalla ya muestra esta.
   */
  private anotar(g: AlbumGroup, p: CoverProposal): CoverProposal {
    soltarLasQueArmoSola(this.db, g.tracks.map((t) => t.id), p)
    this.cache.put('tapas', `veredicto|${p.key}`, 'ok', { poner: !!p.proposed })
    return p
  }

  /** La tapa buena (JPG) que ya está en la carpeta del disco, guardada para usarla; null si no hay. */
  private fromFolder(g: AlbumGroup, l: ReturnType<Covers['local']>): Found | null {
    const first = (g.enSuCarpeta ?? g.tracks.map((t) => t.id)).map((id) => this.pathOf(id)).find(Boolean)
    if (!l.folder || side(l.folder) < GOOD_SIDE || !first) return null
    const file = findFile(path.dirname(first), l.folder.name.toLowerCase())
    const bytes = file ? fs.readFileSync(file) : null
    if (!bytes || imageInfo(bytes)?.mime !== 'image/jpeg') return null
    // tiene que ser la misma tapa que ya tienen los temas: en "El Círculo" el folder.jpg grande era la de la edición instrumental
    if (l.minAny && !seParece(this.pathOf(l.minAny.trackId), bytes, this.ffmpeg)) return null
    return { sha: this.store.put(bytes), width: l.folder.width, height: l.folder.height, bytes: bytes.length, source: T.carpeta(l.folder.name) }
  }

  /** Qué se haría con la tapa encontrada: solo donde la de hoy es peor (o no hay). */
  async decide(g: AlbumGroup, base: CoverProposal, l: ReturnType<Covers['local']>, f: Found | null, ceder = breather(30)): Promise<CoverProposal> {
    if (!f) {
      if (!l.minAny && !l.folder && g.tracks.every((t) => NO_EMBED.has(t.ext.toLowerCase()))) return { ...base, why: T.wma }
      return { ...base, why: T.noEncontro }
    }
    const bar = Math.min(GOOD_SIDE, Math.round(side(f) * 0.8)) // una de 1000 no se cambia por una de 1200
    const worse = (info: { width: number; height: number } | null) => side(info) < bar
    const embed = this.embedIds(g, bar, side(f)).length
    const windowsFolder = g.ownFolder && !!l.win && worse(l.win)
    const folderFile = g.ownFolder && (!l.folder || worse(l.folder) || windowsFolder)
    const enCarpetas = (p: CoverProposal, have: { width: number; height: number } | null) => conCarpetas(p, g.enSuCarpeta ?? g.tracks.map((t) => t.id), this.pathOf, this.store, T.igualOMejor(have?.width ?? 0, have?.height ?? 0))
    // los temas ya llevan su tapa y no se tocan: la de la carpeta sale de ellos, nunca otra de internet (BAILAR O MORIR, 14/12; Eye In The Sky, 23/12). La que ya estaba en la carpeta (`fromFolder`) sigue
    if (!embed && folderFile && l.minAny && f.source !== T.carpeta(l.folder?.name ?? '')) {
      const files = g.tracks.filter((t) => !NO_EMBED.has(t.ext.toLowerCase())).map((t) => this.pathOf(t.id))
      return enCarpetas({ ...base, why: T.igualOMejor(l.minAny.width, l.minAny.height), ...await tapaParaCarpeta(files, l.folder, windowsFolder, this.ffmpeg, this.store, ceder) }, l.minAny)
    }
    // una no cuadrada (1200×1192) suele ser un escaneo de la tapa impresa, con colores lavados: no reemplaza a una cuadrada que se ve bien (Room On Fire: el autor, 14/12). «Mide 500» mira el lado más largo: 500×499 ya cuenta como cuadrada
    if (!cuadrada(f) && l.minAny && cuadrada(l.minAny) && Math.max(l.minAny.width, l.minAny.height) >= MIN_SIDE) return { ...base, why: T.escaneo(f.width, f.height) }
    if (!embed && !folderFile) {
      const have = l.minAny ?? l.folder
      // los WMA no llevan tapa adentro (no se les escriben tags) y su carpeta no es solo del disco: no hay dónde ponerla
      if (!have) return { ...base, why: g.tracks.every((t) => NO_EMBED.has(t.ext.toLowerCase())) ? T.wma : T.sinDisco }
      return { ...base, why: T.igualOMejor(have.width, have.height) }
    }
    return enCarpetas({ ...base, proposed: f, embed, folderFile, windowsFolder }, l.folder ?? l.minAny)
  }

  /** Tapa en todo el disco o en ninguno: si algún tema la tiene peor (o no tiene), la nueva va a todos los que admiten tapa, salvo los que ya tienen esa misma imagen (mismo lado). Si ninguno la tiene peor, no va a ninguno. */
  embedIds(g: AlbumGroup, bar: number, nueva?: number): number[] {
    const ok = g.tracks.filter((t) => !NO_EMBED.has(t.ext.toLowerCase()))
    const sin = (t: { id: number }) => this.sides.has(t.id) && this.sides.get(t.id)! < bar
    if (!ok.some(sin)) return []
    return ok.filter((t) => sin(t) || nueva == null || this.sides.get(t.id) !== nueva).map((t) => t.id)
  }

  armados: { id: number; field: string }[] = [] // lo que armó el último `stage`, para anotarlo como elegido a mano (ipc/albums.ts)
  /** Arma los Cambios pendientes de los discos elegidos: la tapa en los temas que la tienen peor y el cover.jpg. */
  /** Suma las tapas de esos discos; `modos` por disco (shared/types/albums.ts, ModoTapa; «faltantes» no toca el cover.jpg). */
  stage(keys: string[], modos: Record<string, ModoTapa> = {}): { tracks: number; folders: number } {
    const want = new Set(keys)
    const all = albumGroups(this.db), groups = new Map(all.map((g) => [g.key + '\u0000' + g.dir, g]))
    // si Organizar lo movió después de buscar, el disco se encuentra por su clave (si hay uno solo con esa clave)
    const porClave = (k: string) => { const gs = all.filter((g) => g.key === k); return gs.length === 1 ? gs[0] : undefined }
    const items: { id: number; field: 'cover' | 'folderCover'; value: string }[] = []
    const done = new Set<CoverProposal>()
    for (const p of this.last) {
      if (!want.has(p.key) || !p.proposed) continue
      // un disco que se movió o se renombró entre "Buscar" y "Proponer" (Organizar en el medio) ya no está ahí: no se marca
      // como propuesto (choques del 27/10, C7); al volver a buscar aparece en su lugar nuevo
      const g = groups.get(p.key + '\u0000' + p.dir) ?? porClave(p.key)
      if (!g) continue
      const modo = modos[p.key] ?? 'todos'
      const sinTapa = g.tracks.filter((t) => !NO_EMBED.has(t.ext.toLowerCase()) && this.sides.get(t.id) === 0).map((t) => t.id)
      let mime = 'image/jpeg', ref = p.proposed.sha
      if (modo === 'propia') {
        const propia = p.propia ? tapaDeAdentro(this.pathOf(p.propia.trackId)) : null
        if (!propia) continue // no se pudo leer la de los otros temas: no se suma nada de este disco (se ve al volver a buscar)
        mime = propia.info.mime
        ref = this.store.put(propia.bytes)
      }
      const value = JSON.stringify({ mime, ref })
      done.add(p)
      const bar = Math.min(GOOD_SIDE, Math.round(side(p.proposed) * 0.8))
      const ids = modo !== 'todos' ? sinTapa : p.embed ? this.embedIds(g, bar, side(p.proposed)) : [] // «los temas no se tocan» se cumple
      for (const id of ids) items.push({ id, field: 'cover', value })
      if (modo === 'faltantes' || mime !== 'image/jpeg') continue // el cover.jpg tiene que ser un JPEG
      // en un disco doble, solo en las carpetas donde mejora lo que hay: nunca una peor sobre una mejor (revisión de E202)
      if (p.folderFile) for (const id of carpetasQueMejoran(g.enSuCarpeta ?? g.tracks.map((t) => t.id), this.pathOf, this.store, ref)) items.push({ id, field: 'folderCover', value })
    }
    this.changes.stageMany(items)
    for (const p of done) p.staged = true // lo que ya se mandó no se vuelve a ofrecer (antes seguía diciendo "Proponer las N tildadas")
    this.armados = [...this.changes.armados]
    return { tracks: items.filter((i) => i.field === 'cover').length, folders: this.armados.filter((i) => i.field === 'folderCover').length }
  }
}
