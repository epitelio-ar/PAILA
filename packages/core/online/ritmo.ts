// El ritmo de cada servicio de internet, uno solo para todo el programa: cada servicio tiene su límite (MusicBrainz, un pedido
// por segundo en total) y no importa qué búsqueda pregunte. Antes cada búsqueda llevaba su propia cuenta, y dos a la vez sobre
// el mismo servicio salían al doble de lo permitido. Acá está también el único lugar donde se escribe cada ritmo, y el tiempo
// límite y el corte (Cancelar) de las esperas.
import { textos } from '@paila/shared/idioma'

/** Cada servicio: cada cuánto puede salir un pedido (ms) y en qué direcciones atiende. */
export const SERVICIOS = {
  // 1 pedido por segundo para todo el programa (lo pide MusicBrainz; con un poco de aire)
  MusicBrainz: { gapMs: 1100, hosts: ['musicbrainz.org'] },
  'Cover Art Archive': { gapMs: 500, hosts: ['coverartarchive.org', 'archive.org'] },
  // su límite es 50 pedidos cada 5 s: PAILA hace menos de 3 por segundo
  Deezer: { gapMs: 400, hosts: ['api.deezer.com', 'dzcdn.net'] },
  // 60 pedidos por minuto con clave
  Discogs: { gapMs: 1100, hosts: ['api.discogs.com'] },
  // máximo 3 pedidos por segundo
  AcoustID: { gapMs: 400, hosts: ['api.acoustid.org'] },
  AudD: { gapMs: 1000, hosts: ['api.audd.io'] },
  // las tapas y fotos que muestra la caja de búsqueda (online/imagenes.ts): archivos sueltos de sus servidores, no pedidos a su
  // catálogo (el límite de arriba es del catálogo). De a una y separadas; las ya vistas salen de la carpeta, sin internet.
  'Imágenes de Deezer': { gapMs: 100, hosts: ['cdn-images.dzcdn.net'] },
} as const
export type Servicio = keyof typeof SERVICIOS

/** De qué servicio es esa dirección (null: de ninguno conocido). */
export function servicioDe(url: string): Servicio | null {
  let host: string
  try { host = new URL(url).hostname } catch { return null }
  for (const s of Object.keys(SERVICIOS) as Servicio[]) if (SERVICIOS[s].hosts.some((h) => host === h || host.endsWith(`.${h}`))) return s
  return null
}

/** Cuánto se espera una respuesta antes de darla por perdida (un pedido colgado trababa su fila para siempre). */
export const TIEMPO_LIMITE_MS = 20_000

const T = textos({
  tardo: { es: (name: string, seg: number) => `${name} no contestó en ${seg} segundos`, en: (name: string, seg: number) => `${name} did not answer in ${seg} seconds` },
  cancelado: { es: 'Cancelado', en: 'Canceled' },
})

/** Se apretó Cancelar con el pedido en camino: no dice nada del tema ni del servicio (no se guarda ni cuenta como falla). */
export class Cancelado extends Error { constructor() { super(T.cancelado) } }
/** El servicio no contestó a tiempo. Se trata como un corte de internet (`sinConexion`): no se guarda, y se pregunta de nuevo. */
export class Tardo extends Error {
  readonly code = 'ETIMEDOUT'
  constructor(name: string, ms: number) { super(T.tardo(name, Math.round(ms / 1000))) }
}

/** Espera `ms`; si llega el corte antes, falla con `Cancelado`. */
export function dormir(ms: number, corte?: AbortSignal): Promise<void> {
  if (corte?.aborted) return Promise.reject(new Cancelado())
  if (ms <= 0) return Promise.resolve()
  return new Promise((res, rej) => {
    const alCortar = () => { clearTimeout(t); rej(new Cancelado()) }
    const t = setTimeout(() => { corte?.removeEventListener('abort', alCortar); res() }, ms)
    corte?.addEventListener('abort', alCortar, { once: true })
  })
}

/**
 * Espera `p` como mucho `limiteMs` y hasta que llegue el corte: lo que pase primero. Sirve también para lo que no sabe de
 * señales (un `fetch` simulado, un paso que no es un pedido): quien espera queda libre aunque lo de atrás siga colgado.
 */
export function conLimite<T>(p: Promise<T>, name: string, limiteMs: number, corte?: AbortSignal): Promise<T> {
  if (corte?.aborted) { p.catch(() => {}); return Promise.reject(new Cancelado()) }
  return new Promise<T>((res, rej) => {
    const fin = () => { if (t) clearTimeout(t); corte?.removeEventListener('abort', alCortar) }
    const alCortar = () => { fin(); rej(new Cancelado()) }
    const t = limiteMs > 0 && Number.isFinite(limiteMs) ? setTimeout(() => { fin(); rej(new Tardo(name, limiteMs)) }, limiteMs) : null
    corte?.addEventListener('abort', alCortar, { once: true })
    p.then((v) => { fin(); res(v) }, (e) => { fin(); rej(e) })
  })
}

/** La fila de un servicio: los pedidos salen separados, pregunte quien pregunte. */
export class Ritmo {
  /** Cuándo puede salir el próximo pedido (se reserva el turno antes de esperar). */
  private next = 0
  /**
   * Espera su turno: los pedidos salen separados por `gapMs` (aunque la respuesta anterior todavía no haya llegado).
   * `extra`: un reintento a ciegas, tanto después del próximo turno libre. `notBefore`: un reintento con la espera que pidió el
   * servicio, en el primer turno libre desde ahí (no corre a los demás: cada pedido sigue saliendo a su ritmo).
   */
  async turno(gapMs: number, extra = 0, notBefore = 0, corte?: AbortSignal): Promise<void> {
    const at = Math.max(Date.now() + notBefore, this.next) + extra
    this.next = at + gapMs
    await dormir(at - Date.now(), corte)
  }
}

const ritmos = new Map<string, Ritmo>()
const ajustes = new Map<string, number>()
/** La fila de ese servicio, la misma para todo el programa. */
export function ritmoDe(servicio: string): Ritmo {
  let r = ritmos.get(servicio)
  if (!r) ritmos.set(servicio, r = new Ritmo())
  return r
}
/** Cada cuánto puede salir un pedido a ese servicio (0: uno que no está en la lista, sin ritmo). */
export function gapDe(servicio: string): number {
  return ajustes.get(servicio) ?? (SERVICIOS as Record<string, { gapMs: number } | undefined>)[servicio]?.gapMs ?? 0
}
/** Para los tests: todas las filas de cero y, si se pide, otro ritmo para algunos servicios. Devuelve cómo volver a lo de siempre. */
export function ajustarRitmos(gaps: Partial<Record<Servicio, number>> = {}): () => void {
  ritmos.clear()
  for (const [s, g] of Object.entries(gaps)) ajustes.set(s, g)
  return () => { ritmos.clear(); for (const s of Object.keys(gaps)) ajustes.delete(s) }
}

/**
 * La señal de corte de una búsqueda: se dispara cuando `cancelado()` empieza a decir que sí (los procesos avisan Cancelar con
 * una pregunta, no con un evento; se mira 10 veces por segundo). `soltar()` al terminar, siempre.
 */
export function vigia(cancelado: () => boolean): { signal: AbortSignal; soltar: () => void } {
  const c = new AbortController()
  const mirar = () => { if (!c.signal.aborted && cancelado()) { c.abort(new Cancelado()); clearInterval(t) } }
  const t = setInterval(mirar, 100)
  ;(t as { unref?: () => void }).unref?.()
  mirar()
  return { signal: c.signal, soltar: () => clearInterval(t) }
}
