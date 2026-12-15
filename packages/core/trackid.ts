// Track ID («¿qué tema es?», D192/7 del 12/12): un solo lugar para saber qué suena en un audio. Un archivo cualquiera,
// esté o no en la biblioteca: PAILA lo escucha y decide sola si es un set (arma el tracklist como core/setlists.ts, sin
// guardar nada) o un tema suelto (lo busca en la biblioteca por cómo suena, en AcoustID con su huella y, si está
// prendido, en el reconocedor con 15 s). Y los temas sin nombre de la biblioteca, de a muchos. Nunca escribe en un
// archivo: lo que se acepta va a Cambios pendientes desde la app.
import path from 'node:path'
import { visible, type Db } from './db'
import { encodeFingerprint } from './analysis/chromaprint'
import { setPrint } from './analysis/setprint'
import { fingerprintOf, libraryPrints, type LibraryPrints } from './soundindex-base'
import { FRAMES_PER_SECOND } from './soundmatch'
import { setReason } from './sets'
import { nameGuess } from './inbox'
import { findHits, HOP, WINDOW, type SetHit } from './tracklist'
import { buildTracklist } from './tracklist-build'
import { SetLists } from './setlists'
import { recognizeGaps, refiner, scanSet, twins, type Progress, type Recognizers } from './setlists-scan'
import { audioClip, type AuddResult } from './online/audd'
import { KeyError } from './online/http'
import type { AcoustHit } from './online/sources'
import { ajustarParte, conNombreHoy, elegirGrabaciones, parteDe, parteDelArchivo, separadaPorPailaRuta, sinNombreUtil, yaLoDice } from './trackid-nombres'
export * from './trackid-nombres'
import type { TrackIdGuess, TrackIdLote, TrackIdResult, TrackIdSinNombre, TrackInSet } from '@paila/shared/types'
import { num, textos } from '@paila/shared/idioma'

const T = textos({
  escuchando: { es: 'Escuchando el audio', en: 'Listening to the audio' },
  biblioteca: { es: 'Buscando en tu biblioteca', en: 'Looking in your library' },
  internet: { es: 'Buscando por internet', en: 'Looking it up on the internet' },
  noSeEscucho: { es: 'No se pudo escuchar ese archivo (¿está vacío o dañado?)', en: "Couldn't listen to that file (is it empty or damaged?)" },
  muyCorto: { es: 'Es muy corto para reconocerlo: hacen falta unos 20 segundos.', en: "It's too short to recognize: it takes about 20 seconds." },
  faltaClave: { es: 'No está en tu biblioteca. Para buscarlo por internet hace falta la clave de AcoustID (Configuración → Servicios de internet).', en: "It isn't in your library. To look it up on the internet you need an AcoustID key (Settings → Internet services)." },
  reconocedor: { es: 'Reconocedor', en: 'Recognizer' },
  deCuantos: { es: (i: number, n: number, nombre: string) => `${num(i)} de ${num(n)}: ${nombre}`, en: (i: number, n: number, nombre: string) => `${num(i)} of ${num(n)}: ${nombre}` },
  separada: { es: 'Es una separación hecha por PAILA (acapella o instrumental): queda con el nombre que le puso PAILA.', en: 'It is a separation made by PAILA (acapella or instrumental): it keeps the name PAILA gave it.' },
  topeReconocedor: { es: (n: number) => `El reconocedor cobra por pedido: se usó en los primeros ${n} que AcoustID no conocía.`, en: (n: number) => `The recognizer charges per request: it was used on the first ${n} that AcoustID didn't know.` },
})


/** Dos ventanas que caen en el mismo lugar del tema (± esto) cuentan como el mismo pedazo sonando en orden. */
const MISMO_LUGAR_S = 3

/**
 * Cuántas ventanas del audio dicen lo mismo de un tema: que suena EN ORDEN (lo que avanza el audio avanza en el tema). Un
 * bombo en negras o un loop se parecen a la entrada de cualquier tema de house: cada ventana cae al principio del otro
 * tema, y eso no es el mismo tema. Y dos ventanas seguidas comparten 20 de sus 30 s: un loop de 40 s alcanza para que
 * coincidan dos. Corrida del 13/12 con la biblioteca real: dos vinilos sin nombre salían «alta» como otros tres temas de
 * house, con dos ventanas en orden como mucho; el mismo tema da de 7 a 9. Por eso: alta desde 4 (un minuto del mismo audio
 * en orden), media con 3, y baja con menos (hay que escucharlo). `posibles`: cuántas ventanas tiene el audio; uno corto que
 * coincide entero (un pedazo de 25 s de un tema) es media.
 */
export function confianza(hits: Pick<SetHit, 'at' | 'pos' | 'matched'>[], posibles: number): { n: number; matched: number; confidence: TrackIdGuess['confidence'] } {
  const d = hits.map((h) => ({ delta: h.pos - h.at, matched: h.matched })).sort((a, b) => a.delta - b.delta)
  let n = 0, matched = 0
  for (let i = 0; i < d.length; i++) {
    let k = 0, m = 0
    for (let j = i; j < d.length && d[j].delta - d[i].delta <= MISMO_LUGAR_S; j++) { k++; m += d[j].matched }
    if (k > n || (k === n && m > matched)) { n = k; matched = m }
  }
  const confidence = n >= 4 ? 'alta' as const : n === 3 || (n >= 1 && n >= posibles) ? 'media' as const : 'baja' as const
  return { n, matched, confidence }
}
/** Cuántas ventanas de ~30 s (cada ~10 s) tiene una huella, como las recorre findHits. */
export const ventanas = (frames: number) => (frames <= WINDOW ? 1 : Math.floor((frames - WINDOW) / HOP) + 1)

/** Lo mínimo que hace falta escuchar para buscar una huella. */
const MIN_SECONDS = 20
/** El reconocedor cobra por pedido: como mucho tantos por tanda de temas sin nombre. */
export const AUDD_MAX_LOTE = 25

/** Lo que hace falta de AcoustID y del reconocedor (así los tests ponen los suyos). */
export interface Reconocedores {
  acoustid: { lookup(fingerprint: string, duration: number): Promise<AcoustHit[]> } | null
  audd: { recognize(clip: Uint8Array): Promise<AuddResult | null> } | null
}

/** ¿Es un set (o un enganchado, o un recital) y no un tema? Lo mismo que decide «Sets y en vivo» (core/sets.ts). */
export const esSet = (archivo: string, seconds: number): boolean => !!setReason(archivo, seconds, { artist: null, title: null })

/**
 * Los temas de la biblioteca que suenan igual que esta huella, el más parecido primero, con su seguridad según cuántas
 * partes suenan igual y en orden (`confianza`).
 */
export async function enBiblioteca(lib: LibraryPrints, fp: Uint32Array, exclude?: (id: number) => boolean): Promise<{ fileId: number; confidence: TrackIdGuess['confidence'] }[]> {
  const hits = await findHits(lib, fp, { exclude })
  const por = new Map<number, SetHit[]>()
  for (const h of hits) por.set(h.fileId, [...(por.get(h.fileId) ?? []), h])
  const posibles = ventanas(fp.length)
  return [...por].map(([fileId, hs]) => ({ fileId, ...confianza(hs, posibles) })).sort((a, b) => b.n - a.n || b.matched - a.matched).slice(0, 3)
    .map(({ fileId, confidence }) => ({ fileId, confidence }))
}


/**
 * Un tema por internet: AcoustID con la huella (hasta 3 grabaciones distintas, la más segura primero) y, si no lo conoce
 * y el reconocedor está prendido, 15 s de audio (`clip`). Una clave que no anda corta ese servicio y lo dice en `note`.
 */
export async function porInternet(fp: Uint32Array, seconds: number, rec: Reconocedores, clip: () => Promise<Uint8Array | null>): Promise<{ guesses: TrackIdGuess[]; note: string | null; claveMala?: 'acoustid' | 'audd' }> {
  const guesses: TrackIdGuess[] = []
  let note: string | null = null, claveMala: 'acoustid' | 'audd' | undefined
  if (rec.acoustid) {
    try {
      const res = await rec.acoustid.lookup(encodeFingerprint(fp.subarray(0, Math.round(120 * FRAMES_PER_SECOND))), seconds)
      guesses.push(...elegirGrabaciones(res, seconds))
    } catch (err) { note = `AcoustID: ${(err as Error).message}`; if (err instanceof KeyError) claveMala = 'acoustid' }
  }
  if (!guesses.length && rec.audd) {
    try {
      const c = await clip()
      const r = c ? await rec.audd.recognize(c) : null
      if (r) guesses.push({ source: 'audd', fileId: null, artist: r.artist, title: r.title, confidence: 'media' })
    } catch (err) { note = `${T.reconocedor}: ${(err as Error).message}`; if (err instanceof KeyError) claveMala = 'audd' }
  }
  return { guesses, note, claveMala }
}

export class TrackId {
  constructor(private db: Db, private pathOf: (id: number) => string | null, private ffmpeg: string) {}

  private esSetMemo = new Map<number, boolean>()
  /**
   * ¿Ese archivo de la biblioteca es un set (o un enganchado)? No se propone como «el tema»: un tema que está dentro de un
   * enganchado salía con el nombre del enganchado. Lo mismo que hace «Sets de tu biblioteca» (core/setlists.ts).
   */
  private esUnSet = (id: number): boolean => {
    let v = this.esSetMemo.get(id)
    if (v == null) {
      const r = this.db.prepare('SELECT rel_path AS rel, duration, kind, artist, title FROM files WHERE id = ?').get(id) as { rel: string; duration: number | null; kind: string; artist: string | null; title: string | null } | undefined
      v = !r || r.kind === 'sets' || !!setReason(r.rel, r.duration, r)
      this.esSetMemo.set(id, v)
    }
    return v
  }

  private separadaMemo = new Map<number, boolean>()
  /** ¿Ese archivo de la biblioteca lo separó PAILA? Su carpeta, su forma de nombrar o el registro de Separar voz. */
  private separadaPorPaila = (id: number): boolean => {
    let v = this.separadaMemo.get(id)
    if (v == null) {
      const f = this.db.prepare('SELECT root_id AS root, rel_path AS rel FROM files WHERE id = ?').get(id) as { root: number; rel: string } | undefined
      v = !!f && (separadaPorPailaRuta(f.rel) || !!this.db.prepare('SELECT 1 FROM stems_made WHERE root_id = ? AND rel = ? AND undone_at IS NULL').get(f.root, f.rel))
      this.separadaMemo.set(id, v)
    }
    return v
  }
  /** Lo que nunca es la respuesta: un set, o algo que separó PAILA (sale de un tema; no es «el tema»). */
  private noEsRespuesta = (id: number) => this.esUnSet(id) || this.separadaPorPaila(id)

  /** ¿Ese tema de la biblioteca no tiene un nombre que diga qué tema es? (`sinNombreUtil`) */
  private sinNombreId(fileId: number): boolean {
    const f = this.db.prepare('SELECT artist, title FROM files WHERE id = ?').get(fileId) as { artist: string | null; title: string | null } | undefined
    return !f || sinNombreUtil(f.artist, f.title)
  }

  /** Un tema de la biblioteca como propuesta, con su nombre como está hoy (o lo que dice el archivo). */
  private deBiblioteca(fileId: number, confidence: TrackIdGuess['confidence']): TrackIdGuess | null {
    const f = this.db.prepare('SELECT rel_path AS rel, artist, title, album FROM files WHERE id = ?').get(fileId) as { rel: string; artist: string | null; title: string | null; album: string | null } | undefined
    if (!f) return null
    const guess = f.artist || f.title ? null : nameGuess(f.rel)
    return { source: 'biblioteca', fileId, rel: f.rel, artist: f.artist ?? guess?.artist ?? null, title: guess?.title ?? f.title ?? f.rel.split('/').pop()!.replace(/\.[^.]+$/, ''), ...(f.album ? { album: f.album } : {}), confidence }
  }

  /**
   * Un archivo cualquiera: se escucha entero y, según lo que dura y cómo se llama, se trata como set o como tema. No
   * guarda nada en la base.
   */
  async archivo(file: string, opts: Progress & { internet?: boolean; recognizers?: Recognizers } = {}): Promise<TrackIdResult> {
    const nombre = path.basename(file)
    const got = await setPrint({ ffmpeg: this.ffmpeg, file, channels: null, duration: null, onProgress: (x) => opts.onProgress?.({ done: Math.round(x * 100), total: 100, current: T.escuchando }), isCancelled: opts.isCancelled })
    if (!got.fp.length) throw new Error(T.noSeEscucho)
    const { fp, seconds } = got
    const rec = (opts.internet && opts.recognizers) || { acoustid: null, audd: null }
    opts.onProgress?.({ done: 0, total: 100, current: T.biblioteca })
    const lib = await libraryPrints(this.db)
    if (esSet(nombre, seconds)) {
      const read = (from: number, secs: number, speed: number) => setPrint({ ffmpeg: this.ffmpeg, file, channels: null, duration: null, from, seconds: secs, speed }).then((x) => x.fp)
      const onStep = (current: string, done: number) => opts.onProgress?.({ done, total: 100, current })
      let hits = await scanSet(lib, fp, seconds, read, { exclude: this.noEsRespuesta, onStep, isCancelled: opts.isCancelled })
      // como «Sets de tu biblioteca»: las carpetas de los temas que ya reconoce se escuchan enteras y se busca de nuevo
      const long = await new SetLists(this.db, this.pathOf, this.ffmpeg).carpetasEnteras(hits, opts)
      if (long.length) hits = await scanSet(lib, fp, seconds, read, { exclude: this.noEsRespuesta, long, onStep, isCancelled: opts.isCancelled })
      let entries: TrackInSet[] = buildTracklist(hits, seconds, (id) => lib.duration(id), undefined, refiner(lib, fp), twins(lib)).map((e) => {
        const g = e.fileId == null ? null : this.deBiblioteca(e.fileId, e.confidence)
        return { start: Math.round(e.start), until: Math.round(e.heardUntil), source: g ? 'biblioteca' as const : null, fileId: g ? e.fileId : null, alsoIds: e.alsoIds, artist: g?.artist ?? null, title: g?.title ?? null, rel: g?.rel, confidence: e.confidence, rate: e.rate, windows: e.windows }
      })
      let note: string | null = null
      if (opts.internet) await recognizeGaps(entries, fp, file, this.ffmpeg, rec, opts).then((r) => { entries = r.entries; note = r.info.note })
      return { tipo: 'set', archivo: nombre, seconds, guesses: [], entries, note }
    }
    if (seconds < MIN_SECONDS) return { tipo: 'tema', archivo: nombre, seconds, guesses: [], entries: [], note: T.muyCorto }
    // lo que separó PAILA se queda con el nombre que le puso PAILA
    if (separadaPorPailaRuta(file)) return { tipo: 'tema', archivo: nombre, seconds, guesses: [], entries: [], note: T.separada }
    const parte = parteDelArchivo(file, null)
    const guesses = (await enBiblioteca(lib, fp, this.noEsRespuesta)).map((h) => this.deBiblioteca(h.fileId, h.confidence)).filter((g): g is TrackIdGuess => !!g)
    let note: string | null = null
    // lo que ya está en la biblioteca con seguridad y CON NOMBRE no se pregunta afuera. Un tema de la biblioteca sin nombre
    // útil (el mismo archivo, si se eligió uno de la biblioteca) no dice qué tema es: se pregunta igual (corrida del 13/12)
    // Y una instrumental o acapella que solo encontró la versión con voz busca también la edición oficial
    if (!guesses.some((g) => g.confidence !== 'baja' && g.fileId != null && !this.sinNombreId(g.fileId) && (!parte || parteDe(g.title) === parte))) {
      if (!rec.acoustid && !rec.audd) note = guesses.length ? null : T.faltaClave
      else {
        opts.onProgress?.({ done: 50, total: 100, current: T.internet })
        const r = await porInternet(fp, seconds, rec, () => audioClip(this.ffmpeg, file, seconds))
        guesses.push(...r.guesses); note = r.note
      }
    }
    return { tipo: 'tema', archivo: nombre, seconds, guesses: ajustarParte(guesses, parte), entries: [], note }
  }

  /**
   * Los temas de la biblioteca cuyo nombre no dice qué tema es (sin título o con uno de relleno: «Track 5», «Pista 12»;
   * `sinNombreUtil`) y tienen huella (los sets no): los más nuevos primero.
   */
  sinNombre(): TrackIdSinNombre[] {
    const rows = this.db.prepare(`SELECT f.id, f.rel_path AS rel, f.duration, f.artist, f.title FROM files f JOIN analysis a ON a.file_id = f.id
      WHERE ${visible('f')} AND f.error IS NULL AND f.kind IN ('musica', 'revisar')
      AND a.chromaprint IS NOT NULL AND f.duration >= ${MIN_SECONDS} ORDER BY f.id DESC`).all() as { id: number; rel: string; duration: number; artist: string | null; title: string | null }[]
    return rows.filter((r) => sinNombreUtil(r.artist, r.title) && !this.separadaPorPaila(r.id) && !setReason(r.rel, r.duration, { artist: null, title: null })).map((r) => ({ fileId: r.id, rel: r.rel, seconds: Math.round(r.duration) }))
  }

  /**
   * Varios temas de la biblioteca (los sin nombre, o los que se eligieron con «¿Qué tema es?»): cada uno contra los temas
   * CON nombre de la biblioteca (el mismo audio ya identificado) y, si no, por internet. El reconocedor, como mucho `AUDD_MAX_LOTE` veces.
   */
  async varios(ids: number[], opts: Progress & { recognizers?: Recognizers } = {}): Promise<TrackIdLote> {
    let { acoustid, audd } = opts.recognizers ?? { acoustid: null, audd: null }
    const lib = await libraryPrints(this.db)
    const sin = new Set(this.sinNombre().map((r) => r.fileId))
    const fila = this.db.prepare('SELECT id AS fileId, rel_path AS rel, duration AS seconds FROM files WHERE id = ?')
    const out: TrackIdLote = { temas: [], note: null }
    let auddLeft = AUDD_MAX_LOTE, i = 0
    for (const id of ids) {
      if (opts.isCancelled?.()) break
      const r = fila.get(id) as TrackIdSinNombre | undefined, fp = fingerprintOf(this.db, id)
      i++
      if (!r || !fp) continue
      // lo que separó PAILA se queda con el nombre que le puso PAILA: no se busca nada
      if (this.separadaPorPaila(id)) { out.temas.push({ ...r, guesses: [] }); continue }
      const hoy = this.db.prepare('SELECT artist, title FROM files WHERE id = ?').get(id) as { artist: string | null; title: string | null }
      const parte = parteDelArchivo(r.rel, hoy.title)
      opts.onProgress?.({ done: i, total: ids.length, current: T.deCuantos(i, ids.length, r.rel.split('/').pop()!) })
      const guesses = (await enBiblioteca(lib, fp, (x) => x === id || sin.has(x) || this.noEsRespuesta(x))).filter((h) => h.confidence !== 'baja').map((h) => this.deBiblioteca(h.fileId, h.confidence)).filter((g): g is TrackIdGuess => !!g)
      if (!guesses.some((g) => !parte || parteDe(g.title) === parte) && (acoustid || audd)) {
        const usaAudd = !!audd && auddLeft > 0
        const p = this.pathOf(id)
        const got = await porInternet(fp, r.seconds, { acoustid, audd: usaAudd ? audd : null }, () => (p ? audioClip(this.ffmpeg, p, r.seconds) : Promise.resolve(null)))
        if (usaAudd && !got.guesses.some((g) => g.source === 'acoustid')) { auddLeft--; if (!auddLeft) out.note = T.topeReconocedor(AUDD_MAX_LOTE) }
        if (got.claveMala === 'acoustid') acoustid = null
        if (got.claveMala === 'audd') audd = null
        if (got.note) out.note = got.note
        guesses.push(...got.guesses)
      }
      // lo que dice lo mismo que ya tiene («[unknown] - Mmbl» → «MMBL») no es una propuesta: aceptarlo no arregla nada
      out.temas.push({ ...r, guesses: ajustarParte(guesses, parte).filter((g) => !yaLoDice(hoy, g)).map((g) => conNombreHoy(hoy, g)) })
    }
    return out
  }
}
