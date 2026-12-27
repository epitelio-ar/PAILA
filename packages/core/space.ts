// Espacio: qué ocupa el disco (mapa de rectángulos por carpeta, coloreado por nota), archivos que no son música,
// cuánto se puede ahorrar y conversión WAV/AIFF → FLAC verificada. Nada se borra: lo que se limpia va a la papelera.
import fs from 'node:fs'
import path from 'node:path'
import { correrFfmpeg } from './sinavance'
import { sacarTemporal } from './safefs'
import { visible, type Db } from './db'
import { kindFor, type Rule } from './collections'
import { findDuplicates } from './duplicates'
import { cuentaRepetidos } from './repetidos-cuenta'
import { pendingAnalysis } from './queue'
import { repetidosAlDia } from './repetidos-guardados'
import { recienBuscados } from './repetidos-mirar'
import { dejadosRepetidos } from './identidad/base'
import { isSystemDir } from './files'
import type { Replacer } from './replace'
import { pcmHash } from './audiohash'
import { trashBatch } from './safefs'
import { runMovesAsync, type RunOpts } from './ops/run'
import { EmptyDirs, untouchable } from './emptydirs'
import type { Step } from './ops/types'
import { logMove, type MoveData } from './organizer'
import { inRekordbox } from './rbmoving'
import { MARCAS_FALSO } from '@paila/shared/trackinfo'
import type { AhorroRepetidos, CarpetaPapelera, JunkFile, JunkReport, SavingsReport, SpaceNode } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'

// Lo que se muestra en Espacio. La carpeta de la papelera ("…_limpieza-3_…") y la raíz del mapa no se traducen.
const T = textos({
  video: { es: 'Es un video, no música', en: "It's a video, not music" },
  comprimido: { es: 'Comprimido sin abrir: puede tener música adentro', en: 'Unopened archive: it may have music inside' },
  proyecto: { es: 'Archivo de análisis de otro programa (Ableton, SoundForge…): se regenera solo', en: 'Analysis file from another program (Ableton, SoundForge…): it gets rebuilt on its own' },
  basura: { es: 'Archivo auxiliar o temporal', en: 'Helper or temporary file' },
  lista: { es: 'Playlist vieja: las de PAILA reemplazan a esta', en: "Old playlist: PAILA's playlists replace this one" },
  imagen: { es: 'Imagen suelta (las tapas llamadas cover/folder se dejan)', en: 'Loose image (covers named cover/folder are kept)' },
  tapaSola: {
    es: 'Imagen de una carpeta que ya no tiene ningún tema: puede ser la tapa de un disco que se fue o una imagen que elegiste para la carpeta',
    en: 'Picture in a folder with no tracks left: it may be the cover of an album that moved, or a picture you chose for the folder',
  },
  miniatura: { es: 'Miniatura que arma solo el Reproductor de Windows, en una carpeta sin temas', en: 'Thumbnail made by Windows Media Player on its own, in a folder with no tracks' },
  noPcm: { es: 'No es un WAV o AIFF común: no se convierte', en: "It isn't a regular WAV or AIFF: it isn't converted" },
  noCoincide: { es: 'La verificación del audio no coincide: no se reemplaza', en: "The audio check doesn't match: it isn't replaced" },
  noAhorra: { es: 'El FLAC no ocupa menos: no vale la pena', en: "The FLAC doesn't take up less space: it isn't worth it" },
  sinDisco: { es: 'El disco no está conectado', en: "The disk isn't connected" },
  rutaMala: { es: 'Ruta no válida', en: 'Not a valid path' },
  samples: { es: 'Está en una carpeta de samples o de inéditos: no se toca', en: "It's in a samples or unreleased folder: it isn't touched" },
  noSeMira: { es: 'Está en una carpeta de sets o excluida: no se toca', en: "It's in a sets folder or an excluded one: it isn't touched" },
  esTema: { es: 'Es un tema de la biblioteca', en: "It's a track in the library" },
  ffmpeg: { es: (code: number | null) => `ffmpeg terminó con código ${code}`, en: (code: number | null) => `ffmpeg ended with code ${code}` },
})

const node = (n: string): SpaceNode => ({ n, b: 0, c: 0, g: {}, f: {}, ch: [] })

/** Árbol de carpetas con tamaños, para el mapa de rectángulos. */
export function spaceTree(db: Db): SpaceNode {
  const rows = db.prepare(
    `SELECT f.id, f.rel_path AS rel, f.size, f.ext, a.grade FROM files f LEFT JOIN analysis a ON a.file_id = f.id WHERE ${visible('f')}`,
  ).all() as unknown as { id: number; rel: string; size: number; ext: string; grade: string | null }[]
  const root = node('Biblioteca')
  for (const r of rows) {
    const parts = r.rel.split('/')
    let cur = root
    const chain = [root]
    for (const dir of parts.slice(0, -1)) {
      let next = cur.ch!.find((x) => x.n === dir && x.ch)
      if (!next) { next = node(dir); cur.ch!.push(next) }
      cur = next; chain.push(cur)
    }
    const leaf: SpaceNode = { n: parts[parts.length - 1], b: r.size, c: 1, g: { [r.grade ?? '-']: r.size }, f: { [r.ext]: r.size }, id: r.id }
    cur.ch!.push(leaf)
    for (const nd of chain) {
      nd.b += r.size; nd.c++
      nd.g[r.grade ?? '-'] = (nd.g[r.grade ?? '-'] ?? 0) + r.size
      nd.f[r.ext] = (nd.f[r.ext] ?? 0) + r.size
    }
  }
  const sort = (nd: SpaceNode) => { nd.ch?.sort((a, b) => b.b - a.b); nd.ch?.forEach(sort) }
  sort(root)
  return root
}

// ---------- archivos que no son música ----------

const VIDEO = new Set(['mp4', 'mkv', 'avi', 'mov', 'wmv', 'flv', 'm4v', 'webm_video'])
const ARCH = new Set(['zip', 'rar', '7z', 'tar', 'gz'])
const TRASH = new Set(['tmp', 'temp', 'nfo', 'db', 'ini', 'url', 'bak', 'crdownload', 'part', 'ds_store'])
const IMG = new Set(['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp'])
/** Las tapas de un disco: cover.jpg, Folder.jpg, front.jpg y las miniaturas del Reproductor de Windows (AlbumArt…). */
const TAPA = /^(cover|folder|front|album ?art\w*|albumart_\{[0-9a-f-]+\}_(small|large))\./i
/** Las que arma solo el Reproductor de Windows («AlbumArtSmall.jpg», «AlbumArt_{…}_Large.jpg»): las vuelve a hacer donde haga falta. */
const MINIATURA = /^albumart(small|_\{[0-9a-f-]+\}_(small|large))\./i
const LISTS = new Set(['m3u', 'm3u8', 'pls'])
const PROJ = new Set(['asd', 'sfk', 'es1', 'reapeaks', 'pkf'])

/** Los WAV y AIFF de la Música y cuánto menos ocuparían en FLAC: el mismo número en Espacio y en el Inicio (core/estado.ts). */
export function ahorroWav(db: Db): { count: number; bytes: number; saving: number } {
  const w = db.prepare(`SELECT COUNT(*) AS c, SUM(size) AS b FROM files WHERE ${visible()} AND kind IN ('musica','revisar') AND ext IN ('wav','aif','aiff') AND COALESCE(codec,'') LIKE 'pcm_%' AND COALESCE(codec,'') NOT LIKE 'pcm_f%'`).get() as { c: number; b: number | null }
  return { count: w.c, bytes: w.b ?? 0, saving: Math.round((w.b ?? 0) * 0.45) }
}

export class Space {
  /** Sacar las carpetas vacías que encuentra junk() (con Historial y deshacer). */
  readonly empty: EmptyDirs
  constructor(private db: Db, private roots: () => { id: number; path: string; available: boolean; rules: { rel: string; kind: string }[] }[]) { this.empty = new EmptyDirs(db, roots) }

  /** Recorre las carpetas de Música y "Para revisar" buscando lo que no es audio. Los sample packs, proyectos y sets no se miran. */
  junk(): JunkReport {
    const rep: JunkReport = { files: [], emptyDirs: [], byKind: {} }
    const add = (f: JunkFile) => { rep.files.push(f); const k = (rep.byKind[f.kind] ??= { count: 0, bytes: 0 }); k.count++; k.bytes += f.size }
    const audio = new Set(['mp3', 'flac', 'wav', 'aif', 'aiff', 'm4a', 'aac', 'alac', 'ogg', 'oga', 'opus', 'webm', 'wma', 'ape', 'wv', 'mka', 'tta', 'dsf', 'dff'])
    for (const root of this.roots()) {
      if (!root.available) continue
      // Cada carpeta dice si tiene algo (si no, es vacía) y si tiene música en algún lado de adentro. Las tapas (cover, folder,
      // front, las miniaturas del Reproductor de Windows) se dejan donde hay música, pero en una carpeta sin ningún tema son de un
      // disco que ya se fue: antes contaban como «algo» y la carpeta no salía ni vacía ni con restos (repaso del 15/12: en la Música de
      // El autor, unas 40 carpetas viejas con solo su Folder.jpg después de Organizar, que parecían «mucha música afuera»).
      const walk = (rel: string): { contenido: boolean; musica: boolean } => {
        const abs = rel ? path.join(root.path, ...rel.split('/')) : root.path
        let entries: fs.Dirent[]
        try { entries = fs.readdirSync(abs, { withFileTypes: true }) } catch { return { contenido: true, musica: true } } // no se pudo leer: no es lo mismo que vacía
        // el export de Rekordbox y un proyecto de Ableton (sus carpetas vacías son parte del proyecto): cuentan como llenos
        if (rel && untouchable(path.posix.basename(rel), entries.map((e) => e.name))) return { contenido: true, musica: true }
        let hasContent = false, musica = false
        const tapas: JunkFile[] = []
        for (const e of entries) {
          const childRel = rel ? `${rel}/${e.name}` : e.name
          if (e.isDirectory()) {
            if (isSystemDir(e.name)) { hasContent = true; musica = true; continue }
            const kind = kindFor(childRel, root.rules as never)
            if (kind === 'excluir' || kind === 'produccion' || kind === 'proyectos' || kind === 'sets') { hasContent = true; musica = true; continue }
            const dentro = walk(childRel)
            if (dentro.contenido) hasContent = true
            else rep.emptyDirs.push({ rootId: root.id, rel: childRel })
            if (dentro.musica) musica = true
          } else if (e.isFile()) {
            hasContent = true
            const ext = path.extname(e.name).slice(1).toLowerCase()
            // un comprimido puede tener un disco adentro: cuenta como música para la carpeta
            if (audio.has(ext) || ARCH.has(ext)) musica = true
            if (audio.has(ext) || e.name.startsWith('._')) continue
            let size = 0
            try { size = fs.statSync(path.join(abs, e.name)).size } catch { continue }
            const lower = e.name.toLowerCase()
            // las miniaturas que arma solo el Reproductor de Windows son auxiliares (van tildadas); Folder.jpg, cover.jpg o front.jpg pueden
            // ser imágenes que elegiste para ver la carpeta en el Explorador: se muestran, sin tildar (el autor, 15/12: «¿pensaste bien?»)
            if (IMG.has(ext) && TAPA.test(lower)) { tapas.push(MINIATURA.test(lower) ? { rel: childRel, rootId: root.id, size, kind: 'basura', why: T.miniatura } : { rel: childRel, rootId: root.id, size, kind: 'tapaSola', why: T.tapaSola }); continue }
            if (VIDEO.has(ext)) add({ rel: childRel, rootId: root.id, size, kind: 'video', why: T.video })
            else if (ARCH.has(ext)) add({ rel: childRel, rootId: root.id, size, kind: 'comprimido', why: T.comprimido })
            else if (PROJ.has(ext)) add({ rel: childRel, rootId: root.id, size, kind: 'proyecto', why: T.proyecto })
            else if (TRASH.has(ext) || lower === 'thumbs.db' || lower === 'desktop.ini' || lower === '.ds_store') add({ rel: childRel, rootId: root.id, size, kind: 'basura', why: T.basura })
            else if (LISTS.has(ext)) add({ rel: childRel, rootId: root.id, size, kind: 'lista', why: T.lista })
            else if (IMG.has(ext)) add({ rel: childRel, rootId: root.id, size, kind: 'imagen', why: T.imagen })
          } else { hasContent = true; musica = true } // un enlace a otra carpeta: es algo, y adentro puede haber música
        }
        // sin un solo tema en toda la carpeta (ni en las de adentro), sus tapas también son restos; nunca en la carpeta de música misma
        if (!musica && rel) for (const t of tapas) add(t)
        return { contenido: hasContent, musica }
      }
      walk('')
    }
    return rep
  }

  /**
   * Una imagen de la Música como dirección data: (para ver la tapa que quedó en una carpeta sin música antes de sacarla). Solo
   * imágenes de hasta 3 MB, dentro de una carpeta de música conectada; si no, null. Solo lee.
   */
  imagen(rootId: number, rel: string): string | null {
    const abs = this.dentro(rootId, rel), ext = path.extname(rel).slice(1).toLowerCase()
    if (!abs || !IMG.has(ext)) return null
    try {
      if (fs.statSync(abs).size > 3 * 1024 * 1024) return null
      return `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${fs.readFileSync(abs).toString('base64')}`
    } catch { return null }
  }

  /** La ruta completa de `rel` si está dentro de esa carpeta de música (conectada) y no se escapa con «..»; si no, null. */
  dentro(rootId: number, rel: string): string | null {
    const root = this.roots().find((r) => r.id === rootId && r.available)
    if (!root || typeof rel !== 'string' || !rel || path.isAbsolute(rel) || rel.split(/[\\/]/).includes('..')) return null
    return path.join(root.path, ...rel.split('/'))
  }

  // ---------- calculadora de ahorro ----------

  savings(): SavingsReport {
    // las mismas marcas que cuenta el Inicio (MARCAS_FALSO); lo que se liberaría, solo de los seguros: una sospecha se ve, no se propone
    const marca = (m: string) => `(',' || COALESCE(a.flags, '') || ',') LIKE '%,${m},%'`
    const seguro = marca(MARCAS_FALSO[0])
    const fl = this.db.prepare(
      `SELECT COUNT(*) AS c, SUM(f.size) AS b, SUM(${seguro}) AS s, SUM(CASE WHEN ${seguro} THEN MAX(0, f.size - COALESCE(f.duration, 0) * 40000) ELSE 0 END) AS d
       FROM files f JOIN analysis a ON a.file_id = f.id WHERE ${visible('f')} AND (${MARCAS_FALSO.map(marca).join(' OR ')})`,
    ).get() as { c: number; b: number | null; s: number | null; d: number | null }
    return {
      // pasar a FLAC cambia la extensión: Rekordbox los pierde hasta volver a importar (choques del 27/10, C8)
      wavAiff: { ...ahorroWav(this.db), inRekordbox: inRekordbox(this.db, this.convertibles().map((x) => x.id)) },
      fakeLossless: { count: fl.c, bytes: fl.b ?? 0, seguros: fl.s ?? 0, saving: Math.round(fl.d ?? 0), porEscuchar: pendingAnalysis(this.db) },
    }
  }

  /** Las copias de más, de los grupos que ya muestran el Inicio y Duplicados; si nunca se buscaron, se buscan ahora. */
  async duplicateSavings(pathOf: (id: number) => string | null): Promise<AhorroRepetidos> {
    const r = cuentaRepetidos(repetidosAlDia(this.db)?.grupos ?? recienBuscados(await findDuplicates(this.db, pathOf), dejadosRepetidos(this.db)), dejadosRepetidos(this.db))
    return { copias: r.copias.length, bytes: r.copias.reduce((a, c) => a + c.item.size, 0), aDecidir: r.aDecidir }
  }

  // ---------- WAV/AIFF → FLAC verificado ----------

  /** Temas que se pueden pasar a FLAC sin perder nada: WAV/AIFF PCM entero de la Música. */
  convertibles(): { id: number; rel: string; size: number }[] {
    return this.db.prepare(
      `SELECT id, rel_path AS rel, size FROM files WHERE ${visible()} AND error IS NULL AND kind IN ('musica','revisar') AND ext IN ('wav','aif','aiff') AND COALESCE(codec,'') LIKE 'pcm_%' AND COALESCE(codec,'') NOT LIKE 'pcm_f%' ORDER BY size DESC`,
    ).all() as unknown as { id: number; rel: string; size: number }[]
  }

  /**
   * Pasa a FLAC verificando bit a bit. El original NO se borra: va a la papelera (Reemplazos), así que el espacio
   * (savedBytes = lo que ocupaba el original menos el FLAC) recién se libera cuando el usuario vacía la papelera.
   */
  async wavToFlac(
    ids: number[], pathOf: (id: number) => string | null, replacer: Replacer, ffmpeg: string, workDir: string,
    onProgress: (p: { done: number; total: number; current: string }) => void = () => {}, isCancelled: () => boolean = () => false,
  ): Promise<{ converted: number; savedBytes: number; failed: { rel: string; error: string }[] }> {
    const res = { converted: 0, savedBytes: 0, failed: [] as { rel: string; error: string }[] }
    fs.mkdirSync(workDir, { recursive: true })
    let i = 0
    for (const id of ids) {
      if (isCancelled()) break
      const src = pathOf(id)
      const row = this.db.prepare('SELECT rel_path AS rel, size, ext, codec FROM files WHERE id = ?').get(id) as { rel: string; size: number; ext: string; codec: string | null } | undefined
      onProgress({ done: i, total: ids.length, current: row?.rel ?? '' })
      i++
      if (!src || !row) continue
      const tmp = path.join(workDir, `shrink-${id}.flac`)
      try {
        // Regla: solo se pasa a FLAC lo que ya es sin pérdida (PCM entero). Nunca de con pérdida a sin pérdida.
        if (!/^pcm_/.test(row.codec ?? '') || /^pcm_f/.test(row.codec ?? '')) throw new Error(T.noPcm)
        await correrFfmpeg(ffmpeg, ['-v', 'error', '-nostdin', '-y', '-threads', '1', '-i', src, '-map', '0:a:0', '-map', '0:v?', '-c:v', 'copy', '-disposition:v', 'attached_pic', '-fflags', '+bitexact', '-c:a', 'flac', '-compression_level', '8', tmp], T.ffmpeg)
        const [a, b] = await Promise.all([pcmHash(ffmpeg, src), pcmHash(ffmpeg, tmp)])
        if (a !== b) throw new Error(T.noCoincide)
        const newSize = fs.statSync(tmp).size
        if (newSize >= row.size) throw new Error(T.noAhorra)
        await replacer.replace(id, tmp, { keepTags: true, keepCover: true, sameName: true, keepDj: true })
        res.converted++; res.savedBytes += row.size - newSize
      } catch (e) {
        res.failed.push({ rel: row.rel, error: (e as Error).message })
      } finally {
        // un ffmpeg colgado puede tener tomado su archivo a medias: queda en la carpeta de trabajo, que se vacía al abrir (core/recovery.ts)
        sacarTemporal(tmp, 'pasar a FLAC')
      }
    }
    onProgress({ done: i, total: ids.length, current: '' })
    return res
  }

  /** Manda a la papelera archivos que no son música (con registro para deshacer, en moves_log), cediendo el control mientras mueve. */
  /**
   * ¿Se puede mandar esta ruta a la papelera? null si sí; si no, el motivo. La lista viene de la interfaz: se controla al sumarla a lo
   * que vas a aplicar (core/propuestas-rutas.ts) y otra vez al aplicar. Nada fuera de la carpeta, nada de PAILA, nunca samples ni
   * proyectos, nunca un tema de la biblioteca.
   */
  controlar(it: { rootId: number; rel: string }, all = this.roots()): string | null {
    const root = all.find((r) => r.id === it.rootId)
    if (!root?.path) return T.sinDisco
    if (!it.rel || it.rel.split('/').some((p) => p === '..' || p === '') || /^_paila(\/|$)/i.test(it.rel)) return T.rutaMala
    const k = kindFor(it.rel, root.rules as Rule[])
    if (k === 'produccion' || k === 'proyectos') return T.samples
    if (k === 'sets' || k === 'excluir') return T.noSeMira // Espacio no mira ahí (junk): tampoco se manda nada de ahí
    if (this.db.prepare('SELECT 1 FROM files WHERE root_id = ? AND rel_path = ?').get(it.rootId, it.rel)) return T.esTema
    return null
  }

  async trashFiles(items: { rootId: number; rel: string }[], correr: RunOpts<MoveData> = {}): Promise<{ batchId: number | null; moved: number; hechos: { rootId: number; rel: string }[]; failed: { rootId: number; rel: string; error: string }[]; carpetas?: CarpetaPapelera[] }> {
    const all = this.roots()
    const roots = new Map(all.map((r) => [r.id, r.path]))
    const res = { batchId: null as number | null, moved: 0, hechos: [] as { rootId: number; rel: string }[], failed: [] as { rootId: number; rel: string; error: string }[], carpetas: undefined as CarpetaPapelera[] | undefined }
    const batchId = (this.db.prepare('SELECT COALESCE(MAX(batch_id), 0) + 1 AS n FROM moves_log').get() as { n: number }).n
    const folder = trashBatch(`limpieza-${batchId}`)
    const steps: Step<MoveData>[] = []
    for (const it of items) {
      const malo = this.controlar(it, all)
      if (malo) { res.failed.push({ rootId: it.rootId, rel: it.rel, error: malo }); continue }
      const to = `_PAILA/papelera/${folder}/${it.rel}`
      steps.push({ kind: 'mover', op: 'limpieza', rootId: it.rootId, fileId: null, src: it.rel, dst: to, data: { batchId, rootId: it.rootId, fileId: null, from: it.rel, to } })
    }
    const r = await runMovesAsync(this.db, steps, { rootPath: (id) => roots.get(id) ?? null, annotate: (st) => logMove(this.db, st.data) }, correr)
    res.moved = r.done.length; res.hechos = r.done.map((s) => ({ rootId: s.rootId!, rel: s.src }))
    // la carpeta exacta que se creó, por disco: «Borrar definitivo» borra solo esa (core/purge.ts, purgeCarpetas)
    if (res.moved) { res.batchId = batchId; res.carpetas = [...new Set(r.done.map((s) => s.rootId!))].map((rootId) => ({ rootId, carpeta: folder })) }
    res.failed.push(...r.failed.map((x) => ({ rootId: x.step.rootId!, rel: x.step.src!, error: x.error })))
    return res
  }
}

