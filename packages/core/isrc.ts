// Códigos ISRC de la biblioteca (el código único de cada grabación) leídos de los tags con ffprobe y guardados en
// `file_isrc` mientras el archivo no cambie (tamaño y fecha). Con ellos una lista de Spotify se empareja seguro.
// La primera vez se leen todos (~1 min cada 4.000 temas); después, solo los nuevos o cambiados. Se leen al traer una lista
// y, en segundo plano, después de cada escaneo (`alDia`, lo engancha apps/paila/electron/tras-escanear.ts). Nunca dos pasadas a la vez.
import { findFfmpeg } from './probe'
import { sondear } from './sonda'
import { visible, type Db } from './db'
import { deEstaVersion } from './fecha-archivo'
import { cleanIsrc } from './listparse'
import { anotarFalla } from './fallas'

interface Todo { id: number; size: number; mtime: number }
export interface Leidos { read: number; found: number }

/** La pasada de fondo: `parar` la corta antes del próximo tema; `leyendo` envuelve cada lectura (la app la cuenta como "leyendo archivos"). */
export interface Fondo {
  parar?: () => boolean
  leyendo?: <T>(fn: () => Promise<T>) => Promise<T>
  parallel?: number
}

/** El ISRC de un archivo (TSRC en MP3, ISRC en FLAC, M4A y los demás), o null. Si no se pudo leer, también null. */
export const readIsrc = (ffprobe: string, file: string): Promise<string | null> => leerIsrc(ffprobe, file).catch(() => null)

/**
 * Los que no se pudieron leer (tema, tamaño y fecha): no se guardan como "sin ISRC" y no se insiste en la misma pasada. Se
 * prueban de nuevo en la próxima pasada de fondo (después del próximo escaneo: un disco que se desconectó un momento) o al abrir PAILA.
 */
const fallaron = new Set<string>()
const marca = (t: Todo) => `${t.id}|${t.size}|${t.mtime}`

/** Cuánto se espera a ffprobe con un archivo: un disco que se colgó no deja la lectura (ni la fila de pasadas) trabada para siempre. */
export const ESPERA_FFPROBE_MS = 30_000

/**
 * Como `readIsrc`, pero si ffprobe falla, no termina en `espera` o contesta algo que no se entiende, tira: "no se pudo leer"
 * no es "no tiene". `bajo`: ffprobe en prioridad baja (la pasada de fondo).
 */
export async function leerIsrc(ffprobe: string, file: string, bajo = false, espera = ESPERA_FFPROBE_MS): Promise<string | null> {
  const j = await sondear(ffprobe, file, ['-v', 'error', '-print_format', 'json', '-show_entries', 'format_tags:stream_tags'], { ffmpeg: findFfmpeg, bajo, espera })
  for (const tags of [j.format?.tags, ...(j.streams ?? []).map((s) => s.tags)]) {
    for (const [k, v] of Object.entries(tags ?? {})) if (/^(?:isrc|tsrc)$/i.test(k) && cleanIsrc(v)) return cleanIsrc(v)
  }
  return null
}

export class IsrcIndex {
  /** `espera`: cuánto se espera a ffprobe con cada archivo (los tests usan menos). */
  constructor(private db: Db, private ffprobe: string, private pathOf: (id: number) => string | null, private espera = ESPERA_FFPROBE_MS) {}

  /** Los temas de Música y Para revisar que no tienen el ISRC leído (o cambiaron desde que se leyó). */
  private todo(): Todo[] {
    return this.db.prepare(
      `SELECT f.id, f.size, f.mtime FROM files f LEFT JOIN file_isrc i ON i.file_id = f.id
       WHERE ${visible('f')} AND f.error IS NULL AND f.kind IN ('musica', 'revisar') AND (i.file_id IS NULL OR NOT ${deEstaVersion('i', 'f')})`,
    ).all().filter((t) => !fallaron.has(marca(t as unknown as Todo))) as unknown as Todo[]
  }

  pending(): number { return this.todo().length }

  /** Las pasadas van en fila: la que llega espera a la anterior y después lee solo lo que sigue faltando. */
  private fila: Promise<unknown> = Promise.resolve()
  /** La pasada de fondo que está esperando su turno (todavía no miró qué falta): otro pedido se suma a esa. */
  private enEspera: Promise<Leidos> | null = null
  /** Cuántos «Traer una lista» esperan su turno: la pasada de fondo les deja el lugar apenas suelta el tema que lee. */
  private listas = 0

  private enTurno<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.fila.then(fn)
    this.fila = p.catch(() => {})
    return p
  }

  /**
   * Lee lo que falta, de a varios a la vez. Lo que está en un disco desconectado queda para la próxima, y lo que no se
   * pudo leer también: la falla se anota y se prueba de nuevo más tarde. Si corre la pasada de fondo, esta la corta y sigue con
   * lo que falta (con su avance); Cancelar funciona también mientras espera el turno.
   */
  refresh(onProgress?: (done: number, total: number) => void, isCancelled: () => boolean = () => false, parallel = 6): Promise<Leidos> {
    this.listas++
    let esperando = true
    const turno = () => { if (esperando) { esperando = false; this.listas-- } }
    const leida = this.enTurno(() => { turno(); return this.leer({ parar: isCancelled, parallel }, onProgress) })
    const cancelada = new Promise<Leidos>((resolve) => {
      const mira = setInterval(() => {
        if (!esperando) clearInterval(mira)
        else if (isCancelled()) { clearInterval(mira); turno(); resolve({ read: 0, found: 0 }) } // su turno, cuando llegue, no lee nada
      }, 100)
      mira.unref?.()
    })
    return Promise.race([leida, cancelada])
  }

  /**
   * En segundo plano, después de un escaneo: lee lo nuevo o cambiado, de a pocos y con ffprobe en prioridad baja. Si ya hay una
   * esperando su turno, no arma otra. Si ya está todo leído, solo compara tamaño y fecha. Vuelve a probar lo que falló antes
   * (una vez por pasada) y deja el lugar a un «Traer una lista» que llega.
   */
  alDia(o: Fondo = {}): Promise<Leidos> {
    if (this.enEspera) return this.enEspera
    const p = this.enTurno(() => {
      this.enEspera = null
      fallaron.clear()
      return this.leer({ parallel: 2, ...o, parar: () => this.listas > 0 || !!o.parar?.(), bajo: true })
    })
    this.enEspera = p
    return p
  }

  private async leer(o: Fondo & { bajo?: boolean }, onProgress?: (done: number, total: number) => void): Promise<Leidos> {
    // PAILA se cerró (la base ya no está abierta): ninguna pasada sigue, y lo que se estaba leyendo no se guarda
    const parar = () => !this.db.isOpen || !!o.parar?.()
    if (parar()) return { read: 0, found: 0 }
    const leyendo: NonNullable<Fondo['leyendo']> = o.leyendo ?? ((fn) => fn())
    const parallel = o.parallel ?? 6
    const todo = this.todo()
    const save = this.db.prepare('INSERT INTO file_isrc (file_id, size, mtime, isrc) VALUES (?, ?, ?, ?) ON CONFLICT (file_id) DO UPDATE SET size = excluded.size, mtime = excluded.mtime, isrc = excluded.isrc')
    let i = 0, read = 0, found = 0
    await Promise.all(Array.from({ length: parallel }, async () => {
      while (i < todo.length && !parar()) {
        const t = todo[i++]
        const file = this.pathOf(t.id)
        if (file) {
          try {
            const isrc = await leyendo(() => leerIsrc(this.ffprobe, file, o.bajo, this.espera))
            if (!this.db.isOpen) return // se lee de nuevo la próxima vez
            save.run(t.id, t.size, t.mtime, isrc)
            if (isrc) found++
          } catch (e) { fallaron.add(marca(t)); anotarFalla('leer el ISRC del archivo', e) }
        }
        read++
        onProgress?.(read, todo.length)
      }
    }))
    return { read, found }
  }

  /** id del tema → ISRC (solo los que tienen). */
  map(): Map<number, string> {
    return new Map((this.db.prepare('SELECT file_id AS id, isrc FROM file_isrc WHERE isrc IS NOT NULL').all() as { id: number; isrc: string }[]).map((r) => [r.id, r.isrc]))
  }
}
