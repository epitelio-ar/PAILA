// La carpeta entera de un disco, mientras baja (E177, el autor, 22/12: «cuando baja de álbum completo o carpeta completa parece como
// si estuviera frenado»). Con lo que sockseek va contando de cada archivo de la carpeta (progress.ts) se arma, sin tocar nada:
// - `archivosDeCarpeta`: los archivos de audio que ya nombró (una tapa o un .cue no cuentan) y cómo va cada uno. Sockseek los pide
//   todos juntos al empezar y cada uno es un renglón propio, por su ruta (progress-carpeta.ts): si cambia de persona, quedan los de la nueva.
// - `avanceDeDisco`: por qué archivo va y cuánto del disco ENTERO bajó (por bytes si se sabe el peso de todos; si no, por cantidad).
// - `temasVivos`: qué tema de la lista es cada archivo, con el mismo emparejado que se usa al final (disco.ts, `emparejar`), para
//   que cada tema se vea bajando y bajado de a uno. «Bajado» no es «llegó»: falta revisarlo y pasarlo a la lista (disco-correr.ts).
// - `LoQueBaja`: cuánto bajó en total, también de una carpeta que sockseek dejó, y si entre un aviso y otro llegó algo (E203, 23/12).
// Puro. Tests: tests/napia-disco-avance.test.ts y napia-carpeta-apuntes.test.ts.
import { AUDIO_EXT } from '../files'
import { emparejar } from './disco'
import type { IntentoCarpeta, RevisionCalidad, TemaDisco, TrackProgress } from '@paila/shared/napia'

/** Un archivo de la carpeta según sockseek. `cola`: ya se le pidió a quien lo tiene y todavía no llegó ni un byte. */
export interface ArchivoCarpeta { nombre: string; estado: 'cola' | 'bajando' | 'bajado' | 'fallo'; t: TrackProgress }

/**
 * Cómo va un tema de la lista mientras baja la carpeta: se busca su disco, ya se pidió y espera en la cola del otro, está llegando,
 * ya bajó y falta revisarlo, se está revisando ahora, se revisó y era trucho, o
 * (`sinTema`) se vio bajar pero al final ningún archivo de la carpeta se reconoció como ese tema.
 */
export interface TemaVivo { clave: string; estado: 'buscando' | 'cola' | 'bajando' | 'faltaRevisar' | 'revisando' | 'trucho' | 'sinTema'; archivo?: TrackProgress }

/** Cómo se reconoce un tema de la lista entre lo que llegó con la carpeta ("artista|título", en minúscula). */
export const claveTema = (t: { artist: string; title: string }) => `${t.artist}|${t.title}`.toLowerCase()

/**
 * La revisión de un tema que llegó con la carpeta entera sin que se pudiera revisar (null: se revisó, o no hay con qué): se muestra y
 * se cuenta igual que en una lista, «llegó sin revisar» y por qué (E211: hasta el 25/12 figuraba como uno más que llegó).
 */
export function sinRevisarDe(c: Pick<IntentoCarpeta, 'sinRevisar'> | null | undefined, clave: string): RevisionCalidad | null {
  const porque = c?.sinRevisar?.[clave]
  return porque ? { estado: 'sinRevisar', nota: null, es: null, motivo: null, descartadas: 0, intentos: 0, noRevisado: porque } : null
}

// en la compu del otro el nombre viene con "\" (y su carpeta): con "/" se entiende igual en Windows y en Mac
const derecha = (ruta: string) => ruta.replace(/\\/g, '/')
const extension = (ruta: string) => /\.([a-z0-9]{1,5})$/i.exec(ruta)?.[1].toLowerCase() ?? null

const estadoDe = (t: TrackProgress): ArchivoCarpeta['estado'] => {
  if (t.state === 'bajado' || t.state === 'yaEstaba') return 'bajado'
  if (t.state === 'fallo' || t.state === 'noEncontrado' || t.state === 'cancelado') return 'fallo'
  return t.state === 'bajando' && ((t.bytes ?? 0) > 0 || (t.percent ?? 0) > 0) ? 'bajando' : 'cola'
}

/**
 * Los archivos de audio de la carpeta que sockseek ya nombró (download_start trae cómo se llama en la compu del otro). Lo que no es
 * audio (la tapa, un .cue, un .log) no es ningún tema. Si un archivo ya se movió pero vino sin nombre, vale su título (sockseek
 * le pone el del archivo); lo que ni empezó y no tiene nombre todavía no se sabe qué es.
 */
export function archivosDeCarpeta(tracks: TrackProgress[]): ArchivoCarpeta[] {
  const out: ArchivoCarpeta[] = []
  for (const t of tracks) {
    if (!t.archivo && (t.state === 'espera' || t.state === 'buscando' || !t.title)) continue
    const nombre = t.archivo ? derecha(t.archivo) : `${t.title}.${t.format || 'audio'}`
    const ext = t.archivo ? extension(nombre) : null
    if (ext && !AUDIO_EXT.has(ext)) continue
    out.push({ nombre, estado: estadoDe(t), t })
  }
  return out
}

/** Por dónde va la carpeta. `de` y `porcentaje` son null si no se sabe cuántos archivos tiene (no se inventa un total). */
export interface AvanceDisco {
  /** Cuántos archivos de audio pidió sockseek (los nombró todos al empezar). */
  pedidos: number
  /** El número del archivo que está llegando (o el que sigue). */
  va: number
  de: number | null
  /** Del disco entero, 0 a 100. Llega a 100 recién cuando bajaron todos. */
  porcentaje: number | null
  /** Cuántos archivos están llegando a la vez. */
  aLaVez: number
  /** Ya llegó algo (un archivo entero o algún byte): de acá en más no se vuelve a «conectando…». */
  empezo: boolean
}

const parte = (a: ArchivoCarpeta) => {
  const total = a.t.total ?? 0
  return Math.max(0, Math.min(1, total > 0 ? (a.t.bytes ?? 0) / total : (a.t.percent ?? 0) / 100))
}

/**
 * `total`: cuántos archivos de audio tiene la carpeta, si se sabe (un disco pedido entero se pide con la cantidad exacta); null si
 * solo se sabe un mínimo (los discos de una lista común: «5 o más»).
 */
export function avanceDeDisco(archivos: ArchivoCarpeta[], total: number | null): AvanceDisco {
  const hechos = archivos.filter((a) => a.estado === 'bajado').length
  const bajan = archivos.filter((a) => a.estado === 'bajando')
  const empezo = hechos > 0 || bajan.length > 0
  const pedidos = archivos.length
  if (total == null || total <= 0) return { pedidos, va: hechos + 1, de: null, porcentaje: null, aLaVez: bajan.length, empezo }
  const de = Math.max(total, archivos.length)
  let p: number
  if (archivos.length >= de && archivos.every((a) => (a.t.total ?? 0) > 0)) {
    // se sabe el peso de todos: por bytes
    const peso = archivos.reduce((s, a) => s + a.t.total!, 0)
    p = archivos.reduce((s, a) => s + (a.estado === 'bajado' ? a.t.total! : a.estado === 'bajando' ? parte(a) * a.t.total! : 0), 0) / peso
  } else p = (hechos + bajan.reduce((s, a) => s + parte(a), 0)) / de // por cantidad: los enteros más la parte del que está llegando
  const todos = hechos >= de
  return { pedidos, va: todos ? de : hechos + 1, de, porcentaje: todos ? 100 : Math.min(99, Math.floor(p * 100)), aLaVez: bajan.length, empezo }
}

/** El archivo de cada tema (por su número en la lista), por el nombre que tiene en la compu del otro. */
export function paresVivos(temas: TemaDisco[], archivos: ArchivoCarpeta[], artista: string, disco?: string): Map<number, ArchivoCarpeta> {
  const por = new Map(archivos.map((a) => [a.nombre, a]))
  const out = new Map<number, ArchivoCarpeta>()
  for (const [n, nombre] of emparejar(temas, [...por.keys()], artista, disco)) out.set(n, por.get(nombre)!)
  return out
}

/**
 * Qué tema de la lista es cada archivo que espera en la cola, está llegando o ya bajó. Se empareja con TODOS los archivos nombrados (también los que
 * esperan), igual que al final con los archivos de verdad: así un «Tema (Mono)» no se queda con el lugar de «Tema». Los archivos que
 * no son ningún tema de la lista (un bonus) quedan afuera, sin romper nada. `sin`: los que ya estaban de antes (no se cuentan de nuevo).
 */
export function temasVivos(temas: TemaDisco[], archivos: ArchivoCarpeta[], artista: string, disco?: string, sin?: Set<number>): TemaVivo[] {
  const pares = paresVivos(temas, archivos, artista, disco)
  const out: TemaVivo[] = []
  for (const tema of temas) {
    const a = sin?.has(tema.n) ? undefined : pares.get(tema.n)
    if (a?.estado === 'bajando' || a?.estado === 'cola') out.push({ clave: claveTema(tema), estado: a.estado, archivo: a.t })
    else if (a?.estado === 'bajado') out.push({ clave: claveTema(tema), estado: 'faltaRevisar', archivo: a.t })
  }
  return out
}

/** Lo que bajó de verdad en una corrida, con todos sus archivos (también la tapa) y todas las carpetas que probó. */
export class LoQueBaja {
  private readonly vistos = new WeakMap<TrackProgress, { bytes: number; percent: number; listo: boolean }>()
  bytes = 0
  /** Mira cómo van los archivos; devuelve si llegó algo desde la vez anterior (pedir otra carpeta no es que llegue algo). */
  mirar(tracks: TrackProgress[]): boolean {
    let llego = false
    for (const t of tracks) {
      const antes = this.vistos.get(t) ?? { bytes: 0, percent: 0, listo: false }
      const listo = t.state === 'bajado', bytes = listo ? Math.max(t.total ?? 0, t.bytes ?? 0) : t.bytes ?? 0, percent = t.percent ?? 0
      if (bytes > antes.bytes) this.bytes += bytes - antes.bytes
      if (bytes > antes.bytes || percent > antes.percent || (listo && !antes.listo)) llego = true
      this.vistos.set(t, { bytes, percent, listo })
    }
    return llego
  }
}
