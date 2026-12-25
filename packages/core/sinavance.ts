// El único lugar que decide cuándo un programa de afuera (ffmpeg, ffprobe, el tar que abre los ZIP) se colgó. Un archivo o un disco que deja de responder los
// deja esperando para siempre, y con ellos el escaneo, el análisis o la revisión de NAPIA (E211, 23/12). No hay un tope de tiempo
// total: un set de horas o un FLAC enorme con la PC cargada tarda mucho y está bien. Se corta recién cuando pasa un rato largo sin
// ninguna señal de vida. Lo cortado tira `SinAvance`, que no es «dañado»: quien lo recibe no lo anota como un error del archivo y lo
// vuelve a probar después (core/readguard.ts, core/scan.ts, core/inboxflow.ts).
import { spawn, type ChildProcess, type ChildProcessByStdio } from 'node:child_process'
import fs from 'node:fs'
import type { Readable } from 'node:stream'
import { conFreno, motivo } from './freno'
import { textos } from '@paila/shared/idioma'
import { lowPriority } from './lowpriority'

const T = textos({
  sinAvance: { es: 'no se pudo leer a tiempo: el archivo o el disco dejó de responder', en: "couldn't be read in time: the file or the drive stopped responding" },
})

/**
 * Cuánto se espera sin ninguna señal (ms). Holgado a propósito: con el disco y la PC al tope, un trabajo sano estuvo 69 s callado al
 * arrancar (medido el 23/12), y un disco externo dormido suma hasta medio minuto. Son tres veces las dos cosas juntas: cortar algo sano
 * es peor que esperar de más. ffprobe contesta recién al final, así que para él es el tiempo total.
 */
export const SIN_AVANCE_MS = 5 * 60_000
const tope = () => Number(process.env.PAILA_SIN_AVANCE_MS) || SIN_AVANCE_MS // los tests usan menos
/** En cuántas miradas se reparte la espera. */
const MIRADAS = 10
/** Lo que se espera a que un programa cortado termine de cerrarse y suelte sus archivos (con el disco colgado puede no hacerlo nunca). */
const GRACIA_MS = 5000

/** Se cortó porque dejó de avanzar: no dice nada del archivo, se vuelve a probar después. Se reconoce por el tipo, no por el texto. */
export class SinAvance extends Error {
  constructor(message: string = T.sinAvance) { super(message); this.name = 'SinAvance' }
}

/** El error que explica una lectura fallida: si dejó de responder, ese mismo; si no, el de siempre. */
export const siRespondio = (e: unknown, otro: string) => (e instanceof SinAvance ? e : new Error(otro))

export interface Vigia { /** Dio una señal de vida. */ avanzo: () => void; /** Si se lo cortó por no avanzar. */ readonly corte: SinAvance | null }

/**
 * Vigila un programa recién lanzado (llamar antes de escuchar su 'close': así el corte llega antes que «terminó»). Si pasa el tope sin
 * `avanzo()`, lo cierra y avisa por `alCortar`. Se cuentan miradas y no la hora: si la PC se suspende o el proceso de PAILA queda
 * ocupado un rato, eso es una sola mirada y no un programa colgado. Varios programas que se esperan entre sí van juntos: la señal de
 * uno vale para todos. `mirar`: otra señal, algo que cambia mientras trabaja (lo que lleva escrito); se compara con la mirada anterior.
 */
export function vigilarAvance(de: ChildProcess | ChildProcess[], alCortar: (e: SinAvance) => void, mirar?: () => Promise<unknown>): Vigia {
  const ps = [de].flat()
  let quieto = 0, corte: SinAvance | null = null, visto: unknown, mirando = false
  const reloj = setInterval(() => {
    // sin esperarla: en un disco colgado esa mirada tampoco vuelve
    if (mirar && !mirando) { mirando = true; mirar().then((v) => { if (v !== visto) { visto = v; quieto = 0 } }, () => {}).finally(() => { mirando = false }) }
    if (++quieto <= MIRADAS) return
    clearInterval(reloj)
    const e = corte = new SinAvance()
    setTimeout(() => alCortar(e), GRACIA_MS).unref()
    for (const p of ps) p.kill()
  }, tope() / MIRADAS)
  reloj.unref()
  let vivos = ps.length
  const listo = () => { if (--vivos <= 0) clearInterval(reloj) }
  for (const p of ps) {
    p.once('error', listo)
    p.once('close', () => { listo(); if (corte) alCortar(corte) })
  }
  return { avanzo: () => { quieto = 0 }, get corte() { return corte } }
}

/** Lo que lleva escrito un archivo (tamaño y fecha), para `mirar`. */
const escrito = async (f: string) => { const s = await fs.promises.stat(f); return `${s.size}|${s.mtimeMs}` }

/** Espera a que un programa que se mandó a cerrar suelte sus archivos; si no se cierra, no más que la gracia. */
export const esperarSalida = (p: ChildProcess) => new Promise<void>((r) => {
  if (p.exitCode != null || p.signalCode != null) { r(); return }
  p.once('exit', () => r())
  setTimeout(r, GRACIA_MS).unref()
})

/**
 * Va adelante de un filtro que no entrega nada por un rato largo (`atrim` cuando descarta el principio; los que leen el tema entero para
 * hacer un solo dibujo): hasta la primera entrega ffmpeg no informa ningún avance y en un tema largo parecería colgado. Avisa cuadro a
 * cuadro por el canal del avance y no toca el sonido. Solo con `correrFfmpeg` (que usa el canal 3).
 */
export const AVISA_CADA_CUADRO = 'ametadata=add:key=paila:value=1,ametadata=print:file=pipe\\\\:3:direct=1'

export interface OpcionesFfmpeg {
  /** Salidas de más, después de la común y la de errores (`pipe:3`, `pipe:4`…). */
  salidas?: number
  /** El archivo que escribe: que crezca o cambie también es avanzar (al cerrar un M4A lo reescribe entero sin informar nada). */
  archivo?: string
  /** Con la prioridad de siempre: hay una persona esperando para ver u oír esto. */
  apuro?: boolean
}

/**
 * Lanza ffmpeg con prioridad baja y vigilado. `alCortar`: el `reject` de quien espera. Las señales de vida son todas las que hay: lo que
 * sale por sus salidas, cuánto audio lleva hecho (`-progress`) y lo que escribe. Con una sola no alcanza: una huella sale recién al final.
 */
export function lanzarFfmpeg(ffmpeg: string, args: string[], alCortar: (e: SinAvance) => void, o: OpcionesFfmpeg = {}): ChildProcessByStdio<null, Readable, Readable> {
  const salidas = o.salidas ?? 0, canal = 3 + salidas
  const p = spawn(ffmpeg, conFreno(['-progress', `pipe:${canal}`, ...args]),
    { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe', ...Array<'pipe'>(salidas + 1).fill('pipe')] }) as ChildProcessByStdio<null, Readable, Readable>
  if (!o.apuro) lowPriority(p.pid)
  const archivo = o.archivo
  const v = vigilarAvance(p, alCortar, archivo ? () => escrito(archivo) : undefined)
  for (const s of p.stdio.slice(1, canal)) (s as Readable | null)?.on('data', v.avanzo)
  // el mismo aviso repetido no es avanzar: cuenta que cambie el tiempo de audio o lo escrito
  let antes = ''
  ;(p.stdio[canal] as Readable | null)?.setEncoding('utf8').on('data', (d: string) => {
    const va = (d.match(/^(?:(?:out_time_us|total_size)=|frame:).*$/gm) ?? []).join()
    if (va && va !== antes) { antes = va; v.avanzo() }
  })
  return p
}

/**
 * Corre ffmpeg hasta el final y devuelve lo que dijo por su salida común. Si falla, tira la última línea de su error o, si no dijo nada,
 * `siFalla` con el código (en `cause`, todo lo que dijo). Si se colgó, `SinAvance`: lo que estaba escribiendo quedó a medias y lo borra
 * quien lo pidió. Lo último de `args` es siempre a dónde escribe.
 */
export function correrFfmpeg(ffmpeg: string, args: string[], siFalla: (code: number | null) => string, o: Pick<OpcionesFfmpeg, 'apuro'> = {}): Promise<string> {
  const a = args[args.length - 1]
  return new Promise((resolve, reject) => {
    const p = lanzarFfmpeg(ffmpeg, args, reject, { ...o, archivo: a === '-' || a.startsWith('pipe:') ? undefined : a })
    let out = '', err = ''
    p.stdout.setEncoding('utf8').on('data', (d: string) => { out += d })
    p.stderr.setEncoding('utf8').on('data', (d: string) => { err = (err + d).slice(-20_000) })
    p.on('error', reject)
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(motivo(err, siFalla(code)), { cause: err }))))
  })
}

/** Como `execFile` de Node, pero vigilado y con la prioridad de siempre: lo que la persona está esperando (tapas, ondas, el reproductor). */
export function ejecutarFfmpeg(ffmpeg: string, args: string[], _o: object, listo: (err: Error | null, out: string, stderr: string) => void) {
  correrFfmpeg(ffmpeg, args, (code) => `ffmpeg ${code}`, { apuro: true }).then((out) => listo(null, out, ''), (e: Error) => listo(e, '', String(e.cause ?? '')))
}
