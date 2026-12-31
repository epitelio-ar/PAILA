// Espectrogramas y reproductor (protocolo paila://audio/<id>).
import { execFile as spawnFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { conFreno, frenado, motivo } from '@paila/core/freno'
import { tapaDeSuCarpeta } from '@paila/core/tapa-de-carpeta'
import type { Library } from '@paila/core/library'
import type { Db } from '@paila/core/db'
import { dePaso } from '@paila/core/de-paso'
import { spectroPieces } from '@paila/shared/trackinfo'
import { fechaDeStat, firma } from '@paila/core/fecha-archivo'
// con el nombre y la forma del de Node, pero vigilado: uno colgado no se queda con un turno para siempre
import { AVISA_CADA_CUADRO, ejecutarFfmpeg as execFile } from '@paila/core/sinavance'

type TrackFile = NonNullable<ReturnType<Library['trackFile']>>

// Arrancar un ffmpeg frena el proceso principal un rato (Windows y el antivirus miran el programa): el Inicio pedía decenas de tapas
// juntas y la ventana quedaba clavada segundos. De a tres por vez; los demás esperan su turno sin trabar.
const A_LA_VEZ = 3
let corriendo = 0
const turno: (() => void)[] = []
const enTurno = async <R>(hacer: () => Promise<R>): Promise<R> => {
  if (corriendo >= A_LA_VEZ) await new Promise<void>((r) => turno.push(r))
  corriendo++
  try { return await hacer() } finally { corriendo--; turno.shift()?.() }
}
const run = (bin: string, args: string[]) => enTurno(() => new Promise<void>((resolve, reject) => {
  execFile(bin, args, { windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, _o, stderr) => {
    // `cause`: todo lo que dijo ffmpeg (el último renglón solo no alcanza para saber qué pasó)
    if (err) reject(new Error(motivo(String(stderr || err.message)), { cause: String(stderr) }))
    else resolve()
  })
}))

// Lo que se convierte una sola vez, aunque lo pidan dos veces seguidas.
const inFlight = new Map<string, Promise<void>>()
// Todo con fs.promises: con decenas de tapas pedidas juntas, cada existsSync/renameSync parado sumaba (cover:thumb trabó 0,8 s; 14/12).
function once(out: string, make: () => Promise<void>): Promise<void> {
  let p = inFlight.get(out)
  if (!p) {
    const tmp = out + '.tmp' + path.extname(out)
    p = fs.promises.access(out).then(() => undefined, () => make()
      .then(() => fs.promises.rename(tmp, out), async (e) => { await fs.promises.rm(tmp, { force: true }).catch(() => {}); throw e }))
      .finally(() => inFlight.delete(out))
    inFlight.set(out, p)
  }
  return p
}
const key = (id: number, f: TrackFile) => `${id}-${f.size}-${Math.round(f.mtime)}`

/**
 * Deja solo los `keep` archivos más nuevos de una carpeta de caché. Sin trabar: mirar 3.000 tapas una por una tardaba segundos y se
 * hacía con cada tapa que se pedía (el Inicio pide muchas). Ahora, como mucho una vez cada 10 minutos por carpeta y por detrás.
 */
const podada = new Map<string, number>()
function trim(dir: string, keep: number) {
  if (Date.now() - (podada.get(dir) ?? 0) < 10 * 60_000) return
  podada.set(dir, Date.now())
  void (async () => {
    const nombres = await fs.promises.readdir(dir)
    if (nombres.length <= keep) return
    const files = await Promise.all(nombres.map(async (n) => ({ n, t: (await fs.promises.stat(path.join(dir, n)).catch(() => null))?.mtimeMs ?? 0 })))
    files.sort((a, b) => b.t - a.t)
    for (const f of files.slice(keep)) await fs.promises.rm(path.join(dir, f.n), { force: true })
  })().catch(() => { /* la caché se poda la próxima vez */ })
}

/** Espectrograma (tiempo × frecuencia, como Spek) en PNG; de un tema largo, con pedazos repartidos (spectroPieces). Con leyenda (Reemplazar, en userData/spectro/) o sin leyenda (la ficha,
 *  en userData/espectro/: dibuja encima la escala de kHz y la línea donde se corta el sonido; de 0 abajo a la mitad del muestreo arriba, lineal). */
export async function spectrogram(ffmpeg: string, dir: string, id: number, f: TrackFile, leyenda = true, duration?: number | null): Promise<string> {
  fs.mkdirSync(dir, { recursive: true })
  // un tema largo (un set de 1 h): pedazos repartidos a lo largo, no el tema entero (ver spectroPieces)
  const pieces = spectroPieces(duration)
  const out = path.join(dir, key(id, f) + (pieces ? '-pedazos' : '') + '.png')
  const pic = leyenda ? 'showspectrumpic=s=640x320:legend=1:mode=combined:color=intensity:scale=log:fscale=lin'
    : 'showspectrumpic=s=800x300:legend=0:mode=combined:color=intensity:scale=log:fscale=lin'
  const input = pieces ? pieces.flatMap((p) => ['-ss', String(p.start), '-t', String(p.seconds), '-i', f.path]) : ['-i', f.path]
  const graph = pieces ? `${pieces.map((_, i) => `[${i}:a:0]`).join('')}concat=n=${pieces.length}:v=0:a=1,${AVISA_CADA_CUADRO},${pic}` : `[0:a:0]${AVISA_CADA_CUADRO},${pic}`
  await once(out, () => run(ffmpeg, ['-v', 'error', '-y', ...input, '-filter_complex', graph, '-frames:v', '1', out + '.tmp.png']))
  trim(dir, 2000)
  return 'data:image/png;base64,' + (await fs.promises.readFile(out)).toString('base64')
}

/** Forma de onda (la silueta del volumen a lo largo del tema) en PNG blanco sobre transparente, guardada en userData/onda/.
 *  El reproductor la usa como máscara para pintar lo que ya sonó y lo que falta. */
export async function waveform(ffmpeg: string, dir: string, id: number, f: TrackFile): Promise<string> {
  fs.mkdirSync(dir, { recursive: true })
  const out = path.join(dir, key(id, f) + '.png')
  await once(out, () => run(ffmpeg, ['-v', 'error', '-y', '-i', f.path, '-filter_complex',
    `[0:a:0]${AVISA_CADA_CUADRO},aformat=channel_layouts=mono,showwavespic=s=1200x120:colors=white:scale=sqrt`,
    '-frames:v', '1', out + '.tmp.png']))
  trim(dir, 500)
  return 'data:image/png;base64,' + (await fs.promises.readFile(out)).toString('base64')
}

/** Tapas que fallaron desde que se abrió PAILA, por versión del archivo: cuántas veces y hasta cuándo no se prueba. */
const fallaron = new Map<string, { veces: number; hasta: number }>()
/** Espera después de cada falla: 5 minutos, 20, 80; a la cuarta no se insiste más hasta que el archivo cambie o PAILA se abra de nuevo. */
const proximaVez = (veces: number) => (veces >= 4 ? Infinity : Date.now() + 5 * 60_000 * 4 ** (veces - 1))

/** Lo que dice adentro el aviso `.sin`: ffmpeg abrió el archivo y no trae ninguna imagen. */
const SIN_IMAGEN = 'sin imagen'
/**
 * O lo que trae no es una tapa que PAILA abra (core/freno.ts): un video de verdad, o una imagen en otro formato. Tampoco hay nada
 * para mostrar, y probar de nuevo da lo mismo: se anota aparte, por si un día la lista de formatos cambia.
 */
const NO_ES_TAPA = 'no es una tapa que PAILA abra'

const CHICA = ['-frames:v', '1', '-vf', 'scale=240:240:force_original_aspect_ratio=increase,crop=240:240', '-q:v', '4']
/** Tapa chica (JPG de 240 px) sacada del archivo, guardada en userData/tapas/: para mostrar muchas a la vez (Inicio, tabla)
 *  sin pasar la tapa entera de cada tema. null si el archivo no trae tapa (o lo que trae es un video o una imagen que PAILA no abre:
 *  queda anotado y no se prueba de nuevo); undefined si esta vez no se pudo saber (disco dormido, archivo
 *  ocupado, ffmpeg que no arrancó): no se anota nada y se prueba más adelante (ui/src/thumbs.ts). */
export async function coverThumb(ffmpeg: string, dir: string, id: number, f: TrackFile): Promise<string | null | undefined> {
  fs.mkdirSync(dir, { recursive: true })
  const out = path.join(dir, key(id, f) + '.jpg'), none = out + '.sin'
  // el aviso de «no trae tapa» vale solo si lo dice adentro: hasta el 23/12 se dejaba uno vacío con cualquier error (E211), y esos se miran de nuevo
  const anotado = await fs.promises.readFile(none, 'utf8').catch(() => null)
  if (anotado === SIN_IMAGEN || anotado === NO_ES_TAPA) return null
  const antes = fallaron.get(out)
  if (antes && Date.now() < antes.hasta) return undefined
  try {
    await once(out, () => run(ffmpeg, ['-v', 'error', '-y', '-i', f.path, '-an', '-map', '0:v:0',
      ...CHICA, out + '.tmp.jpg']))
  } catch (e) {
    const dijo = String((e as Error).cause)
    const queda = /matches no streams/.test(dijo) ? SIN_IMAGEN : frenado(dijo) ? NO_ES_TAPA : null
    if (!queda) {
      const veces = (antes?.veces ?? 0) + 1
      fallaron.set(out, { veces, hasta: proximaVez(veces) })
      return undefined
    }
    await fs.promises.writeFile(none, queda)
    return null
  }
  fallaron.delete(out)
  if (anotado != null) await fs.promises.rm(none, { force: true })
  trim(dir, 3000)
  return 'data:image/jpeg;base64,' + (await fs.promises.readFile(out)).toString('base64')
}

/** Las imágenes de carpeta que no abren (por nombre, tamaño y fecha): no se prueban de nuevo con cada tema del disco. */
const noAbren = new Set<string>()
/**
 * Lo mismo que `coverThumb` de una imagen suelta, que entra por la entrada de ffmpeg con el freno de las imágenes (core/freno.ts):
 * null si no es una tapa que abra; undefined si esta vez no se pudo (disco dormido, archivo ocupado, ffmpeg que no arrancó).
 */
async function imagenChica(ffmpeg: string, dir: string, img: string): Promise<string | null | undefined> {
  let out = ''
  try {
    const st = await fs.promises.stat(img)
    out = path.join(dir, createHash('sha1').update(`${img}|${firma(st)}`).digest('hex') + '.jpg')
    if (noAbren.has(out)) return null
    await once(out, async () => {
      const bytes = await fs.promises.readFile(img)
      await enTurno(() => new Promise<void>((resolve, reject) => {
        const p = spawnFile(ffmpeg, conFreno(['-v', 'error', '-y', '-i', 'pipe:0', ...CHICA, out + '.tmp.jpg'], true), { windowsHide: true, timeout: 60_000 },
          (e, _o, stderr) => (e ? reject(new Error(e.message, { cause: String(stderr) })) : resolve()))
        p.stdin?.on('error', () => {}) // si ffmpeg no la quiere, lo dice al terminar
        p.stdin?.end(bytes)
      }))
    })
    trim(dir, 3000)
    return 'data:image/jpeg;base64,' + (await fs.promises.readFile(out)).toString('base64')
  } catch (e) {
    const dijo = String((e as Error).cause ?? '')
    if (!frenado(dijo) && !/Invalid data found/.test(dijo)) return undefined
    noAbren.add(out)
    return null
  }
}

/**
 * La tapa chica que se muestra de un tema: la de adentro y, si no trae, la imagen de la carpeta de su disco (core/tapa-de-carpeta.ts).
 * `soloAdentro`: para lo que se afirma del archivo («ponele tapa», el «antes» de una tapa nueva), donde la de la carpeta no cuenta.
 */
export async function miniatura(ffmpeg: string, dir: string, db: Db, id: number, f: TrackFile, soloAdentro = false): Promise<string | null | undefined> {
  const suya = await coverThumb(ffmpeg, dir, id, f)
  if (suya !== null || soloAdentro) return suya
  const img = await tapaDeSuCarpeta(db, id, f.path)
  return img ? imagenChica(ffmpeg, dir, img) : img
}

// Formatos que el reproductor de Chromium no abre: se pasan antes a WAV.
const CONVERT_EXT = ['wma', 'aif', 'aiff', 'ape', 'wv', 'tta']
const MIME: Record<string, string> = {
  mp3: 'audio/mpeg', flac: 'audio/flac', wav: 'audio/wav', m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac',
  ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', webm: 'audio/webm',
}

async function playable(ffmpeg: string, cacheDir: string, id: number, f: TrackFile): Promise<{ file: string; mime: string }> {
  const ext = f.ext.toLowerCase()
  if (!CONVERT_EXT.includes(ext) && f.codec !== 'alac') return { file: f.path, mime: MIME[ext] || 'application/octet-stream' }
  fs.mkdirSync(cacheDir, { recursive: true })
  const out = path.join(cacheDir, key(id, f) + '.wav')
  await once(out, () => run(ffmpeg, ['-v', 'error', '-y', '-i', f.path, '-map', '0:a:0', '-c:a', 'pcm_s16le', out + '.tmp.wav']))
  trim(cacheDir, 30)
  return { file: out, mime: 'audio/wav' }
}

/** Qué versión del archivo es (tamaño y fecha): va en la dirección que usa el reproductor, para saber si PAILA lo cambió mientras suena. */
const versionDe = (st: fs.Stats) => `${st.size}-${fechaDeStat(st)}`
/** Dónde está ahora: ids negativos = archivos de afuera que se eligieron para escuchar; los demás, los de la base (o de paso: core/de-paso.ts). */
const lugarDe = (lib: Pick<Library, 'trackPath'>, id: number, candidates?: Map<number, string>) => (id < 0 ? candidates?.get(id) : dePaso.get(id) ?? lib.trackPath(id)) ?? null
/**
 * La dirección de un tema para cualquier reproductor de la app, con la versión de ahora. Es la única forma de pedir audio: sin versión
 * no se contesta (`audioResponse`), así ninguno puede pegar un pedazo del archivo de antes con uno del nuevo.
 */
export function audioUrl(lib: Pick<Library, 'trackPath'>, id: number, candidates?: Map<number, string>): string {
  const p = lugarDe(lib, id, candidates), st = p ? fs.statSync(p, { throwIfNoEntry: false }) : null
  return `paila://audio/${id}${st ? `?v=${versionDe(st)}` : ''}`
}

const TRAMO = 512 * 1024
/** Cuánto se espera a que un archivo vuelva a estar en su lugar (1 s): otro programa que lo guarda lo saca y lo pone. */
const ESPERAS = 10
const unRato = () => new Promise((r) => setTimeout(r, 100))
/**
 * El archivo de a tramos, abriéndolo y soltándolo en cada uno. Con un solo stream quedaba abierto mientras sonaba, y Windows no deja
 * cambiarle los tags a un archivo abierto: PAILA se clavaba casi 2 s y el cambio fallaba (el autor, 23/12). `donde`: dónde está ahora
 * (si se movió o cambió de nombre, sigue desde su lugar nuevo). Si cambió por dentro, no se mezclan los dos: se corta y avisa.
 */
function deATramos(donde: () => string | null, start: number, end: number, version: string, alCambiar?: () => void): ReadableStream<Uint8Array> {
  let pos = start
  const abrir = async () => {
    // recién movido, el disco y la base se ponen de acuerdo en un instante
    for (let i = 0; ; i++) {
      try { return await fs.promises.open(donde() ?? '', 'r') } catch (e) {
        if (i >= ESPERAS) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') alCambiar?.(); throw e } // ya no está: que el reproductor lo sepa
        await unRato()
      }
    }
  }
  return new ReadableStream<Uint8Array>({
    async pull(c) {
      try {
        const f = await abrir()
        try {
          if (versionDe(await f.stat()) !== version) { alCambiar?.(); throw new Error('cambió mientras sonaba') }
          const { bytesRead, buffer } = await f.read(new Uint8Array(Math.min(TRAMO, end - pos + 1)), 0, undefined, pos)
          if (!bytesRead) throw new Error('se cortó')
          pos += bytesRead
          c.enqueue(buffer.subarray(0, bytesRead))
        } finally { await f.close() }
        if (pos > end) c.close()
      } catch (e) { c.error(e) }
    },
  }, { highWaterMark: 1 })
}

/**
 * Respuesta del protocolo paila://audio/<id>, con soporte de Range para poder adelantar. `alCambiar`: lo que suena ya no es lo que se
 * pidió (PAILA le cambió los tags, o el archivo ya no está): la pantalla lo carga de nuevo donde iba, o lo da por fallado
 * (ui/src/audioCambio.ts). Hay que avisar siempre: con solo un error, Chromium se queda mudo y pide 30 veces por segundo sin fin.
 */
export async function audioResponse(req: Request, lib: Pick<Library, 'trackFile' | 'trackPath'>, ffmpeg: string | null, cacheDir: string, candidates: Map<number, string> = new Map(), alCambiar?: (id: number) => void): Promise<Response> {
  const id = Number(new URL(req.url).pathname.replace(/^\//, ''))
  const pedida = new URL(req.url).searchParams.get('v')
  const mirar = () => { const p = lugarDe(lib, id, candidates), st = p ? fs.statSync(p, { throwIfNoEntry: false }) : undefined; return p && st ? { p, st } : null }
  let hay = mirar()
  // sin versión = no estaba al pedirla (`audioUrl`). Con versión estaba: se lo espera un momento, y si no vuelve se avisa
  for (let i = 0; pedida && !hay && i < ESPERAS; i++) { await unRato(); hay = mirar() }
  if (!hay) { if (pedida) alCambiar?.(id); return new Response('No se encontró el archivo', { status: 404 }) }
  if (pedida !== versionDe(hay.st)) { alCambiar?.(id); return new Response(null, { status: 409 }) }
  if (!hay.st.size) return new Response('El archivo está vacío', { status: 422 })
  // ids negativos: solo los registrados, nunca rutas arbitrarias
  const f = id < 0 ? { path: hay.p, ext: path.extname(hay.p).slice(1).toLowerCase(), codec: null, size: hay.st.size, mtime: hay.st.mtimeMs } : { ...lib.trackFile(id)!, path: hay.p }
  let src: { file: string; mime: string }
  try {
    src = ffmpeg ? await playable(ffmpeg, cacheDir, id, f) : { file: f.path, mime: MIME[f.ext] || 'application/octet-stream' }
  } catch (e) {
    return new Response((e as Error).message, { status: 500 })
  }
  const propio = id > 0 && src.file === f.path, size = propio ? hay.st.size : fs.statSync(src.file).size
  const range = req.headers.get('range')?.match(/bytes=(\d*)-(\d*)/)
  let start = 0, end = size - 1
  if (range) {
    if (range[1]) { start = Number(range[1]); if (range[2]) end = Math.min(end, Number(range[2])) }
    else if (range[2]) start = Math.max(0, size - Number(range[2]))
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
  }
  // lo de afuera de tu Música (la Bandeja, una copia para comparar) y lo convertido van de corrido: PAILA no les escribe mientras suenan
  const body = propio ? deATramos(() => lugarDe(lib, id), start, end, pedida, () => alCambiar?.(id))
    : Readable.toWeb(fs.createReadStream(src.file, { start, end })) as unknown as ReadableStream
  return new Response(body, {
    status: range ? 206 : 200,
    headers: {
      'Content-Type': src.mime, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes',
      ...(range ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}),
    },
  })
}
