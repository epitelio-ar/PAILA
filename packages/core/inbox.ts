// Bandeja: archivos nuevos (de la carpeta de descargas o arrastrados a la ventana) que PAILA empareja con temas de tu
// biblioteca: primero por cómo suenan (huella acústica, con los temas pedidos primero), después por tags o por el nombre
// con la duración, y si no, quedan para mirar a mano. Solo mira: reemplazar es otro paso (Replace, core/inboxflow.ts).
import { anotarFalla } from './fallas'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { visible, type Db } from './db'
import { analyzePrints } from './analysis/analyze'
import { SinAvance, vigilarAvance } from './sinavance'
import { causaDe, causaDelTar, ConCausa, fraseDe, type Causa } from './causas'
import { libreEn, Senal, seRinde } from './reintento'
import { zipPideClave } from './archive/zipread'
import { consejoZip, dejoZip } from './inbox.textos'
import { carpetasDeMusica, temaDeEsteArchivo, type Carpeta, type Raiz } from './mismo-archivo'
import { estaTomado, moveNoClobber, sacarTemporal } from './safefs'
import { normalize } from './duplicates'
import { matchByPrint, type MatchOptions, type PrintCandidate } from './printmatch'
import { sameLength } from './soundmatch'
import { fingerprintOf } from './soundindex-base'
import { fechaDeStat, sigueIgual } from './fecha-archivo'
// `usados`, `no-sirvió` y `descartados`: qué carpetas no se miran lo dice la regla de las llegadas (core/llegada.ts)
import { hijosDe, realDe } from './inbox-carpeta'
import { canalesDeTema } from './identidad/mezcla'
import { vistazo } from './inbox-vistazo'
import { INBOX_DONE_DIRS, INBOX_SKIP_DIRS, Llegadas, ZIPS_ANIDADOS, clave, nombreDeLlegada } from './llegada'
export { INBOX_DONE_DIRS, INBOX_SKIP_DIRS } from './llegada'
import type { ProbeResult } from './probe'
import { nameGuess } from './inbox-nombre'
export { nameGuess } from './inbox-nombre'
import { sameSong } from './listmatch'
import type { InboxItem, InboxMatch, InboxMatchKind, OtraCopia } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'

/** Las notas que se ven al lado de cada archivo de la Bandeja (solo se muestran: no se escriben en ningún lado). */
const T = textos({
  noZip: { es: (m: string) => `No se pudo abrir el ZIP: ${m}`, en: (m: string) => `Couldn't open the ZIP: ${m}` },
  zipMuyAdentro: {
    es: `Es un ZIP adentro de otros ${ZIPS_ANIDADOS}: PAILA no abre tantos, uno adentro del otro. Abrilo a mano y dejá sus temas en la Bandeja`,
    en: `It's a ZIP inside ${ZIPS_ANIDADOS} others: PAILA doesn't open that many, one inside another. Open it by hand and leave its tracks in the Inbox`,
  },
  cortada: {
    es: (n: number) => `Son más de ${n} archivos: se muestran los primeros ${n}. Soltá carpetas más chicas para ver el resto`,
    en: (n: number) => `There are more than ${n} files: the first ${n} are shown. Drop smaller folders to see the rest`,
  },
  otraVersion: {
    es: (n: string, s: number | null) => `Suena como otra versión de "${n}" (comparten ${s} s): no se reemplaza solo`,
    en: (n: string, s: number | null) => `It sounds like another version of "${n}" (they share ${s} s): it isn't replaced on its own`,
  },
  noSuenaIgual: {
    es: (n: string) => `Se llama como "${n}" pero no suena igual: escuchalos antes de hacer nada`,
    en: (n: string) => `It has the same name as "${n}" but doesn't sound the same: listen to them before you do anything`,
  },
  sePareceUnPoco: {
    es: (n: string) => `Se parece un poco a "${n}": escuchalo para saber si es el mismo tema`,
    en: (n: string) => `It sounds a bit like "${n}": listen to it to find out if it's the same track`,
  },
})

/** El tar de Windows (bsdtar) abre ZIP; si hay otro tar en el PATH (por ejemplo el de Git) no sirve. */
export const TAR = process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar'
/** El tar de la Mac, ante un ZIP con contraseña, la pide y se queda esperando para siempre: con una cualquiera dice que no es esa y termina. */
const SIN_PREGUNTAR = process.platform === 'darwin' ? ['--passphrase', 'PAILA no abre los que tienen'] : []

/** ¿El ZIP pide contraseña? Si no se puede leer, o su disco no contesta en unos segundos, vale lo que haya dicho el tar. */
const pideClave = (zip: string) => Promise.race([zipPideClave(zip).catch(() => false), new Promise<boolean>((r) => { setTimeout(() => r(false), 15_000).unref() })])

const LOSSLESS = new Set(['flac', 'wav', 'aiff', 'aif', 'alac', 'ape', 'wv', 'tta'])
const RANK: Record<string, number> = { 'A+': 0, A: 1, B: 2, C: 3, D: 4, F: 5 }

/** Lo que la Bandeja necesita saber de la lista «Faltan o suenan mal» (core/wanted.ts). */
export interface WantedInfo {
  requested(): number[]
  missing(): { id: number; artist: string; title: string; refRel: string | null; duration?: number | null }[]
}

/** Cada cuánto se vuelve a probar un ZIP que no se pudo abrir (roto, o su disco dejó de responder), si no cambió. Hasta cuándo: core/reintento.ts. */
const ZIP_DE_NUEVO_MS = 30 * 60_000
/** Lo que lleva abierto un ZIP: mientras crece, el tar no está colgado. */
async function pesoDe(dir: string): Promise<string> {
  const n = await fs.promises.readdir(dir, { recursive: true })
  const pesos = await Promise.all(n.map(async (f) => (await fs.promises.stat(path.join(dir, f))).size))
  return `${n.length}|${pesos.reduce((a, b) => a + b, 0)}`
}

/**
 * Se listó todo menos los ZIP que no se pudieron abrir: `archivos` es el resto, que se usa igual. `dejado`: ya no se prueba solo.
 * `cortada`: quien listó pidió un tope y había más (solo lo arrastrado a la ventana: lo que vigila la Bandeja no tiene tope).
 */
export class ListaIncompleta extends Error {
  constructor(readonly archivos: string[], readonly zips: { ruta: string; motivo: string; dejado: boolean }[], readonly cortada: string | null = null) {
    super([...zips.map((z) => `${path.basename(z.ruta)}: ${z.motivo}`), ...(cortada ? [cortada] : [])].join(' · '))
  }
}

export type Match = InboxMatch & { kind: InboxMatchKind; sharedSeconds: number | null }
export interface Identified {
  artist: string | null; title: string | null
  match: Match | null
  /** Es un tema que te faltaba (de la lista): no reemplaza a nada. */
  missing: { wantedId: number; artist: string; title: string; refRel: string | null } | null
  note: string | null
  /** Tus otras copias que también suenan igual, además de la emparejada (solo cuando se emparejó por el sonido). */
  iguales?: number[]
}
type LibRow = { id: number; rootId: number; rel: string; ext: string; kbps: number | null; duration: number | null; grade: string | null }

export class Inbox {
  /** ffmpeg: para sacar la huella acústica (sin él, no se intenta). wanted: los pedidos van primero y los que faltan se reconocen. raiz: dónde está cada carpeta de tu música (`propio`). */
  constructor(private db: Db, readonly ffprobe: string, readonly workDir: string, private ffmpeg: string | null = null, private wanted: WantedInfo | null = null, readonly raiz: Raiz | null = null) {}
  // el tema de tu música que es este mismo archivo, o null (core/mismo-archivo.ts): ese nunca es su propia pareja
  propio = (file: string) => temaDeEsteArchivo(this.db, file, { raiz: this.raiz, aFondo: true })
  /** La regla de las llegadas con lo de ahora: qué carpeta se vigila y cuáles son canastos (core/llegada.ts). */
  private llegan: Llegadas | null = null
  get llegadas() { return this.llegan ??= new Llegadas(this.db, () => this.raiz) }
  /**
   * ¿El archivo de esta fila está en su lugar? Con su disco a mano y el archivo ausente (lo renombraron o movieron a mano y falta
   * escanear), la fila no es algo que tengas ahí: no se compara contra ella. Podría ser el mismo archivo que se está mirando.
   */
  private enSuLugar = (cs: Carpeta[], r: LibRow) => { const c = cs.find((x) => x.id === r.rootId); return !c || fs.existsSync(path.join(c.real, ...r.rel.split('/'))) }

  /**
   * Con qué temas de la biblioteca suena igual una huella (core/printmatch.ts). La app la cambia por la del hilo aparte
   * (core/huellas-hilo.ts): en el proceso principal trababa la ventana segundos seguidos cuando llegaban muchos archivos.
   */
  porHuella: (print: string, opts: MatchOptions) => Promise<PrintCandidate[]> = (print, opts) => matchByPrint(this.db, print, opts)

  /** Huellas ya calculadas (ruta|tamaño|fecha), para no volver a decodificar cada vez que se abre la Bandeja. */
  private printCache = new Map<string, string | null>()

  // ---------- qué archivos mirar ----------

  /** Los ZIP que se están abriendo (si se piden dos veces, se espera al mismo) y los que no se pudieron. */
  private abriendo = new Map<string, Promise<void>>()
  private noAbren = new Map<string, { desde: number; causa: Causa; frase: () => string; veces: number; dejado: boolean; senal: Senal }>()
  /** La persona pidió revisar de nuevo: se vuelven a probar todos, también los que PAILA había dejado de probar sola. */
  probarZipsDeNuevo() { this.noAbren.clear() }

  /**
   * Abre un ZIP en `dest`. Se abre en otra carpeta al lado, que recién con todo afuera pasa a llamarse `dest`: si se corta o el ZIP está
   * roto, `dest` no existe y nadie toma por completo lo que quedó a medias (faltarían temas sin que nada lo diga).
   */
  private async abrirZip(zip: string, dest: string): Promise<void> {
    const parcial = `${dest}.abriendo`
    try {
      fs.rmSync(parcial, { recursive: true, force: true })
      fs.mkdirSync(parcial, { recursive: true })
      fs.closeSync(fs.openSync(zip, 'r')) // tomado por otro programa: lo dice Windows y se arregla solo; el tar lo contaría como roto
      await new Promise<void>((resolve, reject) => {
        const p = execFile(TAR, [...SIN_PREGUNTAR, '-xf', zip, '-C', parcial], { windowsHide: true }, (e, _o, err) => { if (v.corte) reject(v.corte); else if (e) void this.porQueNoAbrio(zip, err).then((c) => reject(new ConCausa(c))); else resolve() })
        const v = vigilarAvance(p, reject, () => pesoDe(parcial))
      })
      // recién escrita, el antivirus puede tenerla un instante
      for (let i = 0; ; i++) try { moveNoClobber(parcial, dest); break } catch (e) { if (i >= 20 || !estaTomado(e)) throw e; await new Promise((r) => setTimeout(r, 100)) }
    } catch (e) { sacarTemporal(parcial, 'abrir un ZIP de la Bandeja'); throw new Error(T.noZip((e as Error).message), { cause: e }) }
  }

  /** Con el disco lleno el tar deja los temas a medias, igual que con un ZIP roto: si no entraba, es eso. */
  private async porQueNoAbrio(zip: string, salida: string): Promise<Causa> {
    const c = causaDelTar(salida)
    // con la contraseña inventada, lo que contesta el tar no alcanza: su control es de un byte, y 1 de cada 256 la da por buena y dice «roto»
    if (SIN_PREGUNTAR.length && c !== 'clave' && c !== 'sin-lugar' && await pideClave(zip)) return 'clave'
    try { return (c === 'roto' || c === 'otra') && libreEn(this.workDir) < fs.statSync(zip).size ? 'sin-lugar' : c } catch { return c }
  }

  /**
   * Carpetas → sus audios (a cualquier profundidad, sin `usados/` ni `no-sirvió/`; cada carpeta una vez, por si un enlace vuelve sobre sí
   * misma), ZIP → se abren en una carpeta de trabajo (hasta `ZIPS_ANIDADOS`, uno adentro del otro), archivos → tal cual.
   * Un ZIP que no se puede abrir no frena al resto: al final tira `ListaIncompleta`, con lo demás. Sin tope de archivos: el de 800
   * que había desde la primera Bandeja contaba también los temas que ya eran tuyos, y con 900 de esos en la carpeta una llegada
   * no la veía nadie. `tope` es solo para lo arrastrado a la ventana, y si corta lo dice (`ListaIncompleta.cortada`).
   */
  async expand(paths: string[], o: { tope?: number } = {}): Promise<string[]> {
    const out: string[] = [], fallaron: ListaIncompleta['zips'] = [], tope = o.tope ?? Infinity
    let cortada = false
    const enlaces = new Set<string>()
    let vueltas = 0
    /** `carpeta`: lo dijo quien listó la carpeta de arriba (sin preguntarle al disco por cada archivo). `raiz`: desde dónde se recorre. */
    const visit = async (p: string, depth: number, zips = 0, carpeta?: boolean, raiz = realDe(p)) => {
      if (cortada) return
      try { carpeta ??= fs.statSync(p).isDirectory() } catch { return }
      if (carpeta) {
        const name = clave(path.basename(p))
        if (name === '_paila' || INBOX_SKIP_DIRS.includes(name) || (depth === 1 && INBOX_DONE_DIRS.map(clave).includes(name)) || this.llegadas.apartado(p, true)) return
        if (++vueltas % 200 === 0) await new Promise((r) => setImmediate(r)) // una carpeta enorme no deja a PAILA sin contestar
        for (const h of hijosDe(p, raiz, enlaces)) await visit(h.p, depth + 1, zips, h.carpeta, raiz)
      } else if (path.extname(p).toLowerCase() === '.zip') {
        if (zips >= ZIPS_ANIDADOS) { fallaron.push({ ruta: p, motivo: T.zipMuyAdentro, dejado: false }); return } // el freno está; que se sepa
        let st: fs.Stats
        try { st = fs.statSync(p) } catch { return }
        const dest = this.zipDir(p, st.size)
        if (!fs.existsSync(dest)) {
          const clave = `${dest}|${st.mtimeMs}`, antes = this.noAbren.get(clave)
          const senal = !!antes?.senal.llego() // lo soltaron, o se hizo lugar: se prueba ya
          if (antes && !senal && (antes.dejado || Date.now() < antes.desde + ZIP_DE_NUEVO_MS)) { fallaron.push(this.noAbrio(p, antes)); return }
          let yendo = this.abriendo.get(dest)
          if (!yendo) this.abriendo.set(dest, yendo = this.abrirZip(p, dest).finally(() => this.abriendo.delete(dest)))
          try { await yendo } catch (e) {
            const veces = (antes?.veces ?? 0) + 1, causa = causaDe(e), de = (e as Error).cause ?? e
            const falla = { desde: Date.now(), causa, frase: () => fraseDe(de, causa), veces, dejado: seRinde(causa, veces), senal: new Senal(causa, e, [this.workDir], senal) }
            this.noAbren.set(clave, falla)
            fallaron.push(this.noAbrio(p, falla))
            return
          }
        }
        await visit(dest, depth + 1, zips + 1, true, realDe(dest))
      } else if (nombreDeLlegada(path.basename(p))) { if (out.length < tope) out.push(p); else cortada = true } // corta recién si hay uno más
    }
    for (const p of paths) await visit(p, 0)
    if (fallaron.length || cortada) throw new ListaIncompleta(out, fallaron, cortada ? T.cortada(tope) : null)
    return out
  }

  /** Por qué no abrió y qué hacer, en el idioma de ahora. */
  private noAbrio = (ruta: string, f: { causa: Causa; frase: () => string; dejado: boolean }) => ({ ruta, motivo: `${T.noZip(f.frase())}. ${consejoZip(f.causa)}${f.dejado ? dejoZip() : ''}`, dejado: f.dejado })

  /** Dónde se abre un ZIP de la Bandeja (en la carpeta de trabajo; el nombre lleva el tamaño por si llega otro igual). */
  zipDir(zip: string, size = fs.statSync(zip).size): string {
    return path.join(this.workDir, `${path.basename(zip, path.extname(zip))}-${size}`)
  }

  ignored(file: string): boolean {
    const st = fs.statSync(file)
    const r = this.db.prepare('SELECT size, mtime FROM inbox_ignored WHERE path = ?').get(file) as { size: number; mtime: number } | undefined
    return sigueIgual(st, r)
  }

  ignore(file: string) {
    const st = fs.statSync(file)
    this.db.prepare('INSERT INTO inbox_ignored (path, size, mtime) VALUES (?, ?, ?) ON CONFLICT (path) DO UPDATE SET size = excluded.size, mtime = excluded.mtime').run(file, st.size, fechaDeStat(st))
  }

  // ---------- emparejar ----------

  /** El vistazo rápido (sin analizar la calidad): para lo arrastrado a la ventana (core/inbox-vistazo.ts). */
  inspect(paths: string[], opts: { includeIgnored?: boolean } = {}): Promise<InboxItem[]> { return vistazo(this, paths, opts) }

  /**
   * Con qué tema de la biblioteca se corresponde un archivo nuevo.
   * - Nivel 1, la huella (matchByPrint), comparando primero los temas pedidos y los que se llaman igual: `mismo`, `version` o `dudoso`.
   * - Nivel 2, tags o nombre del archivo + duración ±3 s (o 2 %): `probable`, solo si no se puede comparar el sonido (si se puede y
   *   no suena igual, es `dudoso`: se llama igual pero es otra cosa, como un archivo mal nombrado).
   * - Un tema que falta en tu biblioteca (de la lista) se reconoce por el nombre y no se empareja con nada.
   */
  async identify(file: string, m: ProbeResult, opts: { bySound?: boolean } = {}): Promise<Identified> {
    let artist = m.artist ?? null, title = m.title ?? null
    let by: 'tags' | 'nombre' = 'tags'
    if (!artist || !title) {
      const guess = nameGuess(file)
      if (guess) { artist = artist ?? guess.artist; title = title ?? guess.title; by = 'nombre' }
    }
    // un tema que falta se reconoce por los tags o por el nombre del archivo (los tags pueden venir de otra cosa)
    const fromName = nameGuess(file)
    const keys = new Set([artist && title ? `${normalize(artist)}|${normalize(title)}` : '', fromName ? `${normalize(fromName.artist)}|${normalize(fromName.title)}` : ''].filter(Boolean))
    // también sin el "- 2018 Remaster" de una lista de Spotify y con la duración que traía la lista (core/listmatch.ts)
    const names = [artist && title ? { artist, title } : null, fromName].filter((n): n is { artist: string; title: string } => !!n)
    const miss = keys.size ? this.wanted?.missing().find((w) => keys.has(`${normalize(w.artist)}|${normalize(w.title)}`)
      || names.some((n) => sameSong({ ...n, duration: m.duration ?? null }, w))) : undefined
    if (miss) return { artist, title, match: null, missing: { wantedId: miss.id, artist: miss.artist, title: miss.title, refRel: miss.refRel }, note: null }
    const propio = this.propio(file)?.id ?? null // barrera 2: la fila de este mismo archivo no es candidata, ni por el sonido ni por el nombre
    const carpetas = carpetasDeMusica(this.db, this.raiz)
    const named = artist && title ? this.find(artist, title, m.duration ?? null, propio, carpetas) : null
    const cp = opts.bySound !== false ? await this.printOf(file, m.channels ?? null) : null
    const asMatch = (r: LibRow, kind: InboxMatchKind, how: 'tags' | 'nombre' | 'sonido', shared: number | null): Match =>
      ({ fileId: r.id, rel: r.rel, ext: r.ext, kbps: r.kbps, grade: r.grade, duration: r.duration, by: how, kind, sharedSeconds: shared })
    if (cp) {
      const requested = new Set(this.wanted?.requested() ?? [])
      const found = (await this.porHuella(cp, { duration: m.duration ?? null, prefer: [...requested, ...(named ? [named.id] : [])], sin: propio == null ? [] : [propio] }))
        .filter((c) => c.fileId !== propio).map((c) => ({ c, r: this.row(c.fileId) })).filter((x): x is { c: typeof x.c; r: LibRow } => !!x.r && this.enSuLugar(carpetas, x.r))
      const same = found.filter((x) => x.c.kind === 'mismo')
      if (same.length) {
        // de varias copias: la pedida, y si no la de peor nota (la que más necesita la mejora)
        const pick = same.sort((a, b) => Number(requested.has(b.r.id)) - Number(requested.has(a.r.id)) || (RANK[b.r.grade ?? ''] ?? 6) - (RANK[a.r.grade ?? ''] ?? 6))[0]
        return { artist, title, match: asMatch(pick.r, 'mismo', 'sonido', pick.c.sharedSeconds), missing: null, note: null, iguales: same.filter((x) => x !== pick).map((x) => x.r.id) }
      }
      const v = found.find((x) => x.c.kind === 'version')
      if (v) return { artist, title, match: asMatch(v.r, 'version', 'sonido', v.c.sharedSeconds), missing: null, note: T.otraVersion(path.posix.basename(v.r.rel), v.c.sharedSeconds) }
      if (named && fingerprintOf(this.db, named.id)) {
        return { artist, title, match: asMatch(named, 'dudoso', by, null), missing: null, note: T.noSuenaIgual(path.posix.basename(named.rel)) }
      }
      const d = found.find((x) => x.c.kind === 'dudoso')
      if (d && !named) return { artist, title, match: asMatch(d.r, 'dudoso', 'sonido', d.c.sharedSeconds), missing: null, note: T.sePareceUnPoco(path.posix.basename(d.r.rel)) }
    }
    if (named) return { artist, title, match: asMatch(named, 'probable', by, null), missing: null, note: null }
    return { artist, title, match: null, missing: null, note: null }
  }

  private row(id: number): LibRow | undefined {
    return this.db.prepare(
      `SELECT f.id, f.root_id AS rootId, f.rel_path AS rel, f.ext, f.kbps, f.duration, a.grade FROM files f LEFT JOIN analysis a ON a.file_id = f.id
       WHERE f.id = ? AND ${visible('f')} AND f.kind IN ('musica', 'revisar')`,
    ).get(id) as LibRow | undefined
  }

  private find(artist: string, title: string, duration: number | null, sin: number | null, carpetas: Carpeta[]): LibRow | null {
    const rows = this.db.prepare(
      `SELECT f.id, f.root_id AS rootId, f.rel_path AS rel, f.ext, f.kbps, f.duration, f.artist, f.title, a.grade
       FROM files f LEFT JOIN analysis a ON a.file_id = f.id WHERE ${visible('f')} AND f.error IS NULL AND f.kind IN ('musica', 'revisar')`,
    ).all() as unknown as (LibRow & { artist: string | null; title: string | null })[]
    const key = `${normalize(artist)}|${normalize(title)}`
    const hits = rows.filter((r) => r.id !== sin && r.artist && r.title && `${normalize(r.artist)}|${normalize(r.title)}` === key && (duration == null || r.duration == null || sameLength(r.duration, duration)) && this.enSuLugar(carpetas, r)) // ±3 s o 2 %, como Duplicados
    if (!hits.length) return null
    // si hay varias copias, la que más necesita la mejora (peor nota)
    return hits.sort((a, b) => (RANK[b.grade ?? ''] ?? 6) - (RANK[a.grade ?? ''] ?? 6))[0]
  }

  /** La huella acústica de un archivo de afuera (la pasada liviana, ~0,3 s; guardada mientras no cambie), o null. Tira `SinAvance` si dejó de responder. */
  private async printOf(file: string, channels: number | null): Promise<string | null> {
    if (!this.ffmpeg) return null
    const st = fs.statSync(file)
    const key = `${file}|${st.size}|${st.mtimeMs}`
    let cp = this.printCache.get(key)
    if (cp === undefined) {
      try { cp = (await analyzePrints({ ffmpeg: this.ffmpeg, file, channels })).chromaprint } catch (e) { if (e instanceof SinAvance) throw e; anotarFalla('Bandeja: sacar la huella del sonido de un archivo', e); cp = null }
      this.printCache.set(key, cp)
    }
    return cp
  }

  /** Lo medido de los canales de un tema tuyo (core/identidad/mezcla.ts). */
  canales = (id: number) => canalesDeTema(this.db, id)
  /** Una copia tuya, para mostrarla al lado de lo que llegó. */
  copia(id: number): OtraCopia | null {
    const r = this.row(id)
    return r ? { fileId: r.id, rel: r.rel, ext: r.ext, kbps: r.kbps, grade: r.grade } : null
  }

  better(item: InboxItem, m: Pick<InboxMatch, 'grade' | 'ext' | 'kbps'>): boolean {
    const g = RANK[m.grade ?? ''] ?? 6
    if (LOSSLESS.has(item.ext) && !LOSSLESS.has(m.ext)) return true
    if (!LOSSLESS.has(item.ext) && !LOSSLESS.has(m.ext) && (item.kbps ?? 0) >= (m.kbps ?? 0) * 1.4) return true
    if (g >= 4 && LOSSLESS.has(item.ext)) return true
    return false
  }
}
