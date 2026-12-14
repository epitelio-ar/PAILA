// Pedidos a los servicios de música de internet con buenos modales: un ritmo tranquilo por servicio (cada uno tiene su
// límite; la fila de cada servicio es una sola para todo el programa: online/ritmo.ts), tiempo límite, corte con Cancelar,
// reintentos cuando el servicio pide ir más despacio (429/503) y la caché `online_cache` para no repetir pedidos.
import type { Db } from '../db'
import { textos } from '@paila/shared/idioma'
import { Cancelado, Ritmo, TIEMPO_LIMITE_MS, Tardo, conLimite, gapDe, ritmoDe } from './ritmo'
import { agenteActual } from './agente'
import { AREAS_QUE_VENCEN, vencida } from './vence'

export interface HttpRes { ok: boolean; status: number; json(): Promise<unknown>; arrayBuffer?(): Promise<ArrayBuffer>; headers?: { get(name: string): string | null } }
/** `signal`: el corte del pedido (tiempo límite o Cancelar). */
export type FetchFn = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string | FormData; signal?: AbortSignal }) => Promise<HttpRes>
export const realFetch: FetchFn = (u, i) => fetch(u, i) as unknown as Promise<HttpRes>

export type Source = 'musicbrainz' | 'deezer' | 'discogs' | 'acoustid' | 'audd'
export const SOURCE_LABEL: Record<Source, string> = { musicbrainz: 'MusicBrainz', deezer: 'Deezer', discogs: 'Discogs', acoustid: 'AcoustID', audd: 'AudD' }
/** Lo que se guarda en la misma caché para la pantalla Discos (listas de temas y tapas): no cuenta como nombres oficiales. */
export type CacheArea = Source | 'discos' | 'tapas'

/** Error de clave (401/403 o "invalid API key"): no tiene sentido seguir pidiendo. */
export class KeyError extends Error {}

/**
 * ¿El pedido ni salió (sin wifi, el servidor no se encuentra o cortó)? Eso no dice nada del tema: no se anota en la caché como
 * "ya preguntado" y la próxima búsqueda lo vuelve a pedir sola (prueba de usabilidad del 27/10: se cortaba internet en el medio
 * y esos temas quedaban sin buscar para siempre, salvo con "Reintentar").
 */
export function sinConexion(e: unknown): boolean {
  if (e instanceof Cancelado) return true // cortado con Cancelar: tampoco dice nada del tema
  const err = e as { message?: string; code?: string; cause?: { code?: string; message?: string } } | null
  const t = `${err?.code ?? ''} ${err?.cause?.code ?? ''} ${err?.message ?? ''} ${err?.cause?.message ?? ''}`
  return /fetch failed|ENOTFOUND|EAI_AGAIN|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|UND_ERR_|network|socket hang up/i.test(t)
}

/** Los errores de los servicios que se ven en la pantalla (por qué se cortó una fuente), en castellano y en inglés. */
export const ERR = textos({
  respondio: { es: (name: string, status: number) => `${name} respondió ${status}`, en: (name: string, status: number) => `${name} answered ${status}` },
  /** Sin el nombre adelante ("AcoustID: respondió 500"). */
  soloRespondio: { es: (status: number) => `respondió ${status}`, en: (status: number) => `answered ${status}` },
  despacio: { es: (name: string) => `${name} pide ir más despacio: reintentá en un rato`, en: (name: string) => `${name} is asking to slow down: try again in a while` },
  clave: { es: (name: string) => `${name} no aceptó la clave`, en: (name: string) => `${name} did not accept the key` },
  claveRespondio: { es: (name: string, status: number) => `${name} no aceptó la clave (respondió ${status})`, en: (name: string, status: number) => `${name} did not accept the key (it answered ${status})` },
  claveApp: { es: (name: string) => `${name} no aceptó la clave de aplicación`, en: (name: string) => `${name} did not accept the application key` },
  seCorto: { es: (msg: string) => `Se cortó: ${msg}`, en: (msg: string) => `Stopped: ${msg}` },
  sinInternet: { es: 'Se cortó internet: lo que falta se busca solo la próxima vez', en: 'The internet connection dropped: what is left is looked up again next time' },
})

/**
 * Cuánto pide esperar un servicio que contestó "más despacio" (429/503), en ms: lo que dice su cabecera `Retry-After` (en
 * segundos). null si no lo dice, o si pide más de `RETRY_MAX_MS` (ahí no tiene sentido quedarse esperando: se avisa).
 */
export function retryAfterMs(res: HttpRes): number | null {
  const v = res.headers?.get('retry-after')?.trim()
  if (!v || !/^\d+(\.\d+)?$/.test(v)) return null
  const ms = Math.round(Number(v) * 1000)
  return ms <= RETRY_MAX_MS ? ms : null
}
const RETRY_MAX_MS = 30_000
/** Reintentos cuando el servicio dice cuándo volver (cada uno cuesta lo que pidió esperar) y cuando no lo dice (4, 8 y 12 s). */
export const RETRIES_TOLD = 8, RETRIES_BLIND = 3

/**
 * Un servicio con su ritmo. Sin `gapMs`, el del servicio (online/ritmo.ts, `SERVICIOS`), en la fila que comparte todo el
 * programa: dos búsquedas a la vez sobre MusicBrainz salen, entre las dos, a un pedido por segundo. Con `gapMs` (los tests y
 * "probar la clave"), una fila propia. Si responde 429 o 503 espera y reintenta: lo que el servicio pide esperar
 * (`Retry-After`) o, si no lo dice, 4, 8 y 12 s.
 * MusicBrainz rechaza con 503 y "volvé en 1 segundo" cuando llega a su tope global (lo que le pide todo el mundo a la vez),
 * aunque uno vaya a un pedido por segundo: medido el 11/12, 68 de 204 pedidos. Antes cada rechazo esperaba 4, 8 o 12 s y además
 * frenaba a los demás pedidos de la fila: una búsqueda de 170 pedidos tardó 17 minutos, 14 de ellos esperando de más.
 * Ningún pedido espera para siempre: a los `limiteMs` sin respuesta se corta (`Tardo`), y con `corte` (Cancelar) se corta ya.
 */
export class Polite {
  /** El corte de la búsqueda que lo usa (Cancelar): corta la espera del turno y el pedido en camino. */
  corte?: AbortSignal
  private ritmo: Ritmo
  /** `ciegos` y `dichos`: cuántas veces reintenta cuando el servicio pide ir más despacio sin decir cuánto, o diciéndolo (lo que espera alguien mirando: 0). */
  constructor(readonly name: string, private gapMs?: number, private fetchFn: FetchFn = realFetch, private ua = agenteActual(), private opts: { limiteMs?: number; ciegos?: number; dichos?: number } = {}) {
    this.ritmo = gapMs == null ? ritmoDe(name) : new Ritmo()
  }

  /** Un pedido, con su tiempo límite y su corte. El reloj sigue después de la respuesta: también corta un cuerpo que no termina de llegar. */
  private pedir(url: string, init: Parameters<FetchFn>[1]): Promise<HttpRes> {
    const limite = this.opts.limiteMs ?? TIEMPO_LIMITE_MS, corte = this.corte, c = new AbortController()
    const alCortar = () => c.abort(new Cancelado())
    corte?.addEventListener('abort', alCortar, { once: true })
    const t = setTimeout(() => { corte?.removeEventListener('abort', alCortar); c.abort(new Tardo(this.name, limite)) }, limite)
    ;(t as { unref?: () => void }).unref?.()
    return conLimite(this.fetchFn(url, { ...init, signal: c.signal }), this.name, limite, corte)
  }

  /** Pide respetando el ritmo del servicio; si pide ir más despacio (429/503), espera lo que pide y reintenta. */
  async get(url: string, headers: Record<string, string> = {}, init: { method?: string; body?: string | FormData } = {}): Promise<HttpRes> {
    const gap = this.gapMs ?? gapDe(this.name), ciegos = this.opts.ciegos ?? RETRIES_BLIND, dichos = this.opts.dichos ?? RETRIES_TOLD
    let blind = 0, told = 0, wait: number | null = null
    for (;;) {
      // `extra`: un reintento a ciegas, tanto después del próximo turno libre; `notBefore`: con la espera que pidió el servicio
      if (wait != null) await this.ritmo.turno(gap, 0, gap ? wait : 0, this.corte)
      else await this.ritmo.turno(gap, blind && gap ? 4000 * blind : 0, 0, this.corte)
      const res = await this.pedir(url, { ...init, headers: { 'User-Agent': this.ua, Accept: 'application/json', ...headers } })
      if (res.status !== 429 && res.status !== 503) return res
      wait = retryAfterMs(res)
      if (wait != null ? ++told > dichos : ++blind > ciegos) return res
    }
  }

  /** Pide y devuelve el JSON; los errores salen en el idioma de la persona. */
  async json<T>(url: string, headers?: Record<string, string>, init?: { method?: string; body?: string }): Promise<T> {
    const res = await this.get(url, headers, init)
    if (res.status === 401 || res.status === 403) throw new KeyError(ERR.claveRespondio(this.name, res.status))
    if (!res.ok) throw new Error(res.status === 429 || res.status === 503 ? ERR.despacio(this.name) : ERR.respondio(this.name, res.status))
    return (await res.json()) as T
  }
}

/** `skip`: no hizo falta preguntar (MusicBrainz, de un tema que Deezer tiene escrito igual: core/official-run.ts); guarda con qué se decidió. */
export type CacheStatus = 'ok' | 'error' | 'skip'
/** La caché de lo que respondió cada fuente: clave = fuente + búsqueda (ya normalizada). */
export class OnlineCache {
  /** `ahora`: el reloj (para los tests). Lo de Deezer y Discogs vence (online/vence.ts): lo vencido es como si no estuviera. */
  constructor(private db: Db, private ahora: () => number = Date.now) {}
  /** Las claves guardadas de las fuentes pedidas con `known` (para no preguntar a la base por las que no están). */
  private only = new Map<CacheArea, Set<string>>()
  /**
   * Las búsquedas guardadas de una fuente (solo las claves). Desde ahí, `get` de esa fuente contesta "no hay" sin ir a la
   * base cuando la clave no está: para recorridos de solo lectura sobre toda la biblioteca (con 100.000 temas eran cientos
   * de miles de consultas que casi nunca encontraban nada).
   */
  known(source: CacheArea): Set<string> {
    let s = this.only.get(source)
    if (!s) {
      const ahora = this.ahora()
      const filas = AREAS_QUE_VENCEN.has(source)
        ? (this.db.prepare('SELECT c.query, c.looked_at AS at, v.vence FROM online_cache c LEFT JOIN online_cache_vence v ON v.source = c.source AND v.query = c.query WHERE c.source = ?').all(source) as { query: string; at: string; vence: string | null }[])
          .filter((r) => !vencida(source, r.query, r.at, r.vence, ahora))
        : this.db.prepare('SELECT query FROM online_cache WHERE source = ?').all(source) as { query: string }[]
      s = new Set(filas.map((r) => r.query)); this.only.set(source, s)
    }
    return s
  }
  /** Lee de nuevo qué claves hay guardadas de esas fuentes (`known`): al empezar una búsqueda, por lo que otra pudo haber guardado mientras. */
  releer(...sources: CacheArea[]) { for (const s of sources) { this.only.delete(s); this.known(s) } }
  /** Solo cómo salió la búsqueda guardada (sin leer la respuesta): para saber si ya se preguntó, que con miles de temas leer todo tarda. */
  estado(source: CacheArea, query: string): CacheStatus | null {
    if (this.only.get(source)?.has(query) === false) return null
    if (AREAS_QUE_VENCEN.has(source)) return this.get(source, query)?.status ?? null
    return (this.db.prepare('SELECT status FROM online_cache WHERE source = ? AND query = ?').get(source, query) as { status: CacheStatus } | undefined)?.status ?? null
  }
  /** ¿Hay algo guardado? Con las claves leídas (`known`, `releer`) no pregunta a la base: lo de la lectura más lo guardado desde acá. */
  hay(source: CacheArea, query: string): boolean { return this.only.get(source)?.has(query) ?? this.estado(source, query) != null }
  get<T>(source: CacheArea, query: string): { status: CacheStatus; data: T | null } | null {
    if (this.only.get(source)?.has(query) === false) return null
    const r = this.db.prepare('SELECT c.status, c.data, c.looked_at AS at, v.vence FROM online_cache c LEFT JOIN online_cache_vence v ON v.source = c.source AND v.query = c.query WHERE c.source = ? AND c.query = ?')
      .get(source, query) as { status: CacheStatus; data: string | null; at: string; vence: string | null } | undefined
    if (!r) return null
    if (AREAS_QUE_VENCEN.has(source) && vencida(source, query, r.at, r.vence, this.ahora())) return null // se borra al abrir PAILA (limpiarVencidas): acá la base puede ser de solo lectura
    return { status: r.status, data: r.data ? JSON.parse(r.data) as T : null }
  }
  /** La lista guardada, solo si la búsqueda salió bien: una con error (un 503 de MusicBrainz) guarda {error}, no una lista (punto 1 real, 24/10). */
  lista<T>(source: CacheArea, query: string): T[] {
    const r = this.get<T[]>(source, query)
    return r?.status === 'ok' && Array.isArray(r.data) ? r.data : []
  }
  /** Lo de las áreas que vencen vale lo que dice la regla de su área (online/vence.ts). */
  put(source: CacheArea, query: string, status: CacheStatus, data: unknown) {
    const ahora = this.ahora()
    this.db.prepare(
      'INSERT INTO online_cache (source, query, status, data, looked_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (source, query) DO UPDATE SET status = excluded.status, data = excluded.data, looked_at = excluded.looked_at',
    ).run(source, query, status, data == null ? null : JSON.stringify(data), new Date(ahora).toISOString())
    if (AREAS_QUE_VENCEN.has(source)) this.db.prepare('DELETE FROM online_cache_vence WHERE source = ? AND query = ?').run(source, query)
    this.only.get(source)?.add(query)
  }
  /** Cuántas búsquedas hay guardadas por fuente (para la pantalla). */
  counts(): Partial<Record<Source, { ok: number; error: number }>> {
    const out: Partial<Record<Source, { ok: number; error: number }>> = {}
    for (const r of this.db.prepare("SELECT source, status, COUNT(*) AS n FROM online_cache WHERE source NOT IN ('discos', 'tapas') GROUP BY source, status").all() as { source: Source; status: CacheStatus; n: number }[]) {
      const e = out[r.source] ?? (out[r.source] = { ok: 0, error: 0 })
      if (r.status !== 'skip') e[r.status] = r.n // lo que no hizo falta preguntar no es una búsqueda
    }
    return out
  }
  /** Olvida los errores (para reintentarlos). */
  forgetErrors() { this.only.clear(); this.db.prepare("DELETE FROM online_cache WHERE status = 'error' AND source NOT IN ('discos', 'tapas')").run() }
}
