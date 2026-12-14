// El motor común de las búsquedas en internet: una lista de pedidos (a qué fuente, con qué clave se guarda, qué preguntar) y
// una sola manera de correrla. `Fila` es la fila de una fuente: hasta 2 pedidos en camino (el ritmo de salida lo cuida `Polite`,
// con la fila del servicio que comparte todo el programa: online/ritmo.ts), cada respuesta a la caché `online_cache`, la cuenta
// para el panel y cuándo se corta. `Seguidas` es la única regla de "5 fallas seguidas y se corta": la usan también las
// búsquedas que van disco por disco o tema por tema (Discos, tapas, Completar desde internet), que no son una lista de pedidos.
// Qué cuenta como falla: lo que el servicio contestó mal, un pedido que no salió o que no contestó a tiempo. Un servicio que
// pide ir más despacio (429/503) no cuenta: `Polite` espera y reintenta, y recién falla si no afloja. Cancelar tampoco.
import { ERR, KeyError, sinConexion, type CacheArea, type OnlineCache } from './http'
import { Cancelado, vigia } from './ritmo'
export { Cancelado }

/** Un pedido: dónde se guarda la respuesta (`area` + `key`), qué se ve mientras se pregunta y cómo se pregunta. */
export interface Pedido {
  area: CacheArea; key: string; label: string; ask: () => Promise<unknown>
  /** El tema al que pertenece (para contar temas encontrados, no búsquedas: un tema se busca en varias fuentes). */
  item?: string
}
/** La cuenta de una fuente, como va al panel (online/avance.ts). */
export interface Carril { done: number; total: number; stopped?: string; /** Se cortó porque el servicio no aceptó la clave. */ clave?: boolean; sobran?: number }
/** La cuenta de toda la búsqueda. */
export interface Tablero { done: number; total: number; current: string }

/** Cuántas fallas seguidas cortan una fuente (sin internet, o el servicio no anda). */
export const SEGUIDAS = 5
/** Por qué se cortó, como se le dice a la persona. */
export const motivoDeCorte = (e: unknown): string => (sinConexion(e) ? ERR.sinInternet : ERR.seCorto((e as Error).message))

/** La regla de las fallas seguidas: `falla` dice true cuando hay que cortar. Una que salió bien vuelve la cuenta a cero. */
export class Seguidas {
  private n = 0
  ok() { this.n = 0 }
  falla(e: unknown): boolean { return !(e instanceof Cancelado) && ++this.n >= SEGUIDAS }
}

export interface FilaOpts {
  cache: OnlineCache; tablero: Tablero
  /** Manda la cuenta a la pantalla. */
  avisar: () => void
  /** ¿Sigue la búsqueda? (no se apretó Cancelar). */
  vivo?: () => boolean
  /** Un tema con algo encontrado. */
  hallado?: (item: string) => void
  /** Después de cada pedido contado (salió bien o mal). */
  hecho?: (p: Pedido) => void
}

export class Fila {
  readonly seguidas = new Seguidas()
  constructor(readonly carril: Carril, private o: FilaOpts) {}

  get viva(): boolean { return !this.carril.stopped && (this.o.vivo?.() ?? true) }

  /** Corta la fuente: lo que le faltaba sale de la cuenta de toda la búsqueda. */
  cortar(msg: string) {
    const c = this.carril
    if (c.stopped) return
    c.stopped = msg
    this.o.tablero.total -= c.total - c.done
    this.o.avisar()
  }
  /** Un pedido que no pasa por `intentar` (el de a varios temas de MusicBrainz) salió bien / falló. */
  ok() { this.seguidas.ok() }
  falla(e: unknown) { if (this.seguidas.falla(e)) this.cortar(motivoDeCorte(e)) }

  /** Hace un pedido y guarda la respuesta. false: la fuente no sigue (la clave o Cancelar). */
  async intentar(p: Pedido): Promise<boolean> {
    const { cache, tablero } = this.o, c = this.carril
    tablero.current = p.label
    let fallo: unknown
    try {
      const r = await p.ask()
      cache.put(p.area, p.key, 'ok', r)
      if (p.item && (Array.isArray(r) ? r.length : r != null)) this.o.hallado?.(p.item)
      this.seguidas.ok()
    } catch (e) {
      if (e instanceof Cancelado) return false
      if (e instanceof KeyError) { c.clave = true; this.cortar(e.message); return false }
      // sin internet (o no contestó a tiempo) no dice nada del tema: no se guarda, y la próxima búsqueda lo pregunta sola
      if (!sinConexion(e)) cache.put(p.area, p.key, 'error', { error: (e as Error).message })
      fallo = e
    }
    // el otro pedido en camino volvió con la fuente ya cortada: se cuenta, y vuelve a la cuenta de toda la búsqueda
    if (c.stopped) tablero.total++
    c.done++; tablero.done++
    // primero se cuenta y después se corta: si no, la búsqueda quedaba con uno hecho de más ("5 de 4")
    if (fallo !== undefined) this.falla(fallo)
    this.o.hecho?.(p)
    this.o.avisar()
    return true
  }

  /** Pregunta la lista con `aLaVez` pedidos en camino, hasta terminarla o hasta que la fuente se corte. `cadaUno`: después de cada pedido. */
  async correr(pedidos: Pedido[], cadaUno?: () => void, aLaVez = 2): Promise<void> {
    let i = 0
    await Promise.all(Array.from({ length: aLaVez }, async () => {
      while (i < pedidos.length && this.viva) { if (!(await this.intentar(pedidos[i++]))) return; cadaUno?.() }
    }))
  }
}

/**
 * Corre una búsqueda con la señal de Cancelar puesta en sus clientes (`Polite`, o lo que tenga `corte`): Cancelar corta el
 * pedido que está en camino y las esperas, no solo lo que viene después. Al terminar se la saca.
 */
export async function conCorte<T>(cancelado: () => boolean, clientes: ({ corte?: AbortSignal } | null | undefined)[], fn: (corte: AbortSignal) => Promise<T>): Promise<T> {
  const v = vigia(cancelado)
  for (const c of clientes) if (c) c.corte = v.signal
  try { return await fn(v.signal) } finally { v.soltar(); for (const c of clientes) if (c) c.corte = undefined }
}
