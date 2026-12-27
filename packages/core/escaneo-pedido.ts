// Un escaneo que se debe: se pide, queda guardado en la base y se da por hecho recién cuando un escaneo terminó entero.
// Cuando NAPIA termina una lista adentro de tu música y la Bandeja no vigila esa carpeta, PAILA escanea para que los temas
// aparezcan solos; lo mismo después de «Pasar a tu Música» (con la playlist de lo que pasó, que se arma con los temas ya
// escaneados) y al cambiar una Bandeja que estaba adentro de tu música (ipc/inbox.ts).
// - Si ahora no se puede (un análisis corriendo, archivos moviéndose), se hace al liberarse.
// - No se pierde: antes vivía en la memoria y, al tercer intento fallido o al cerrar PAILA, el pedido se olvidaba con la playlist
//   adentro, y Sonido decía «Ya está en Tu música» porque «no había pedido pendiente» (revisión del 25/12). Ahora el pedido y lo
//   que hay que hacer después quedan en la base hasta que un escaneo entero los cumple: el que arranca solo, el que pide la
//   persona o el de la próxima vez que abre PAILA (`retomar`). Tras tres intentos fallidos sigue probando, cada vez más espaciado
//   (1 min, 2, 4… hasta una hora).
// - «Entero» es de la carpeta de música donde están los archivos de ese pedido: escaneada sin nada que quedara sin leer. Un
//   escaneo que terminó bien pero con ese disco desenchufado, o con archivos que quedaron para después, no lo cumple (armaba la
//   playlist con cero temas y la descartaba). Otra carpeta de música desenchufada no lo frena. Lo pedido de un disco que no está
//   conectado espera a que vuelva sin escanear por reloj, y lo de una carpeta que se sacó de la biblioteca se salda solo.
// - Un escaneo que la persona frenó (el pedido o el suyo) no cumple nada, y PAILA no arranca otro por su cuenta en esa sesión
//   (lo frenó por algo): queda debido, y lo cumple el próximo que termine. Mientras tanto `activo` es false y los avisos no dicen «lo está sumando».
// Lo arma apps/paila/electron/main.ts, que avisa de cada escaneo (`empezo`, `termino`). Tests: tests/escaneo-pedido.test.ts.
import { anotarFalla } from './fallas'

export interface EscaneoPedidoDeps<T> {
  /** Hay un escaneo o un análisis corriendo, o PAILA está cambiando archivos: ahora no se puede. */
  ocupado: () => boolean
  /** Escanea (quien escanea avisa con `empezo` y `termino`). true: entero. 'cortado': lo frenó la persona. false o un error: no llegó a escanear. */
  escanear: () => Promise<boolean | 'cortado'>
  /** Lo que se pidió para después del escaneo (la playlist de lo que pasó de la Bandeja), con su carpeta de música ya escaneada entera. */
  hacer?: (trabajo: T) => void
  /** Dónde queda guardado (un ajuste de la base). Sin esto, dura lo que dura PAILA abierta. */
  leer?: () => string | null
  guardar?: (v: string) => void
  /**
   * Cómo está hoy una carpeta de música (su número): 'esta', 'ausente' (el disco no está conectado) o 'sacada' (ya no es de la
   * biblioteca). Lo pedido de una sacada se salda sin escanear; lo de una ausente espera a que vuelva, sin escanear por reloj.
   */
  raiz?: (id: number) => 'esta' | 'ausente' | 'sacada'
  /** Cada cuánto se mira si ya se liberó (ms), y cada cuánto se prueba cuando viene fallando (y se mira si volvió un disco). */
  cadaMs?: number
  lentoMs?: number
}

/** Cuántas veces seguidas se prueba enseguida con PAILA libre; después, cada vez más espaciado desde `lentoMs`, hasta una hora. */
const INTENTOS = 3

/**
 * Cómo terminó un escaneo. `enteras`: las carpetas de música (su número) que se escanearon sin que nada quedara sin leer;
 * `todas`: todas las carpetas de música, sin que faltara ninguna (con un disco desenchufado es false). 'cortado': lo frenó la persona. null: terminó con error.
 */
export type FinEscaneo = { enteras: number[]; todas: boolean } | 'cortado' | null

interface Deuda<T> { serie: number; raiz: number | null; t?: T }
interface Guardado<T> { deudas: { raiz: number | null; t?: T }[]; entero: number }

export class EscaneoPedido<T = never> {
  /** Lo pedido que ningún escaneo cumplió todavía, con el número del pedido (0: venía guardado de antes) y su carpeta de música (null: no se sabe cuál). */
  private deudas: Deuda<T>[] = []
  /** Cuándo empezó el último escaneo que terminó con todas las carpetas enteras (ms). */
  private entero = 0
  private serie = 0
  private corriendo = false
  private avisado = false
  private fallidos = 0
  private cortado = false
  private timer: ReturnType<typeof setTimeout> | null = null
  private leido = false
  constructor(private d: EscaneoPedidoDeps<T>) {}

  /** Lo guardado se lee la primera vez que hace falta (quien arma esto puede no tener la base abierta todavía). */
  private leer() {
    if (this.leido) return
    this.leido = true
    try {
      const g = JSON.parse(this.d.leer?.() ?? 'null') as Partial<Guardado<T>> | null
      if (g && typeof g === 'object') { this.deudas = (Array.isArray(g.deudas) ? g.deudas : []).map((x) => ({ serie: 0, raiz: typeof x?.raiz === 'number' ? x.raiz : null, ...(x?.t !== undefined ? { t: x.t } : {}) })); this.entero = Number(g.entero) || 0 }
    } catch (e) { anotarFalla('leer el escaneo que quedó pedido', e) }
  }

  private guardar() {
    try { this.d.guardar?.(JSON.stringify({ deudas: this.deudas.map(({ raiz, t }) => ({ raiz, ...(t !== undefined ? { t } : {}) })), entero: this.entero } satisfies Guardado<T>)) } catch (e) { anotarFalla('guardar el escaneo pedido', e) }
  }

  /** Hay un escaneo pedido que todavía no terminó entero. */
  get pendiente() { this.leer(); return this.deudas.length > 0 }
  /** Está pedido y PAILA lo va a hacer sola enseguida (o lo está haciendo): no viene fallando ni lo frenó la persona. */
  get activo() { return this.pendiente && !this.cortado && this.fallidos < INTENTOS && this.alcanzable() }

  /**
   * Saca lo pedido de carpetas de música que ya no son de la biblioteca (ningún escaneo lo iba a cumplir: reintentaba cada hora
   * para siempre, también entre aperturas) y dice si queda algo que un escaneo de ahora pueda cumplir: lo de un disco que no está
   * conectado espera a que vuelva.
   */
  private alcanzable(): boolean {
    const como = (x: Deuda<T>) => (x.raiz == null ? 'esta' : this.d.raiz?.(x.raiz) ?? 'esta')
    const quedan = this.deudas.filter((x) => como(x) !== 'sacada')
    if (quedan.length !== this.deudas.length) { this.deudas = quedan; this.guardar() }
    return quedan.some((x) => como(x) === 'esta')
  }
  /** ¿Terminó con todo entero algún escaneo que empezó después de `hora` (ms)? */
  enteroDesde(hora: number) { this.leer(); return this.entero >= hora }

  /**
   * Pide un escaneo: ya, o apenas se libere. Varios pedidos juntos son un solo escaneo. `trabajo`: se hace cuando terminó entero.
   * `raiz`: la carpeta de música donde están los archivos de este pedido (hace falta esa entera; sin decirla, todas, sin que falte ninguna).
   */
  pedir(trabajo?: T, raiz: number | null = null) {
    this.leer()
    this.deudas.push({ serie: ++this.serie, raiz, ...(trabajo !== undefined ? { t: trabajo } : {}) })
    this.fallidos = 0; this.cortado = false
    this.guardar()
    void this.probar()
  }

  /** Al abrir PAILA: lo que quedó debido de la vez anterior se prueba de nuevo. */
  retomar() { if (this.pendiente) { this.fallidos = 0; this.cortado = false; void this.probar() } }

  /** Empieza un escaneo (cualquiera: el pedido acá o el que pidió la persona). Lo que devuelve va a `termino`. */
  empezo(): { serie: number; hora: number } { return { serie: this.serie, hora: Date.now() } }

  /** Terminó ese escaneo. Cumple lo pedido hasta que empezó, y solo lo de las carpetas que escaneó enteras. */
  termino(turno: { serie: number; hora: number }, fin: FinEscaneo) {
    this.leer()
    this.avisado = true
    if (fin === 'cortado') { this.cortado = true; return } // frenar vale también para lo pedido: en esta sesión no se arranca otro solo
    if (!fin) return
    this.saldar(turno, fin.todas, (raiz) => (raiz == null ? fin.todas : fin.enteras.includes(raiz))) // con un disco desenchufado `todas` es false: lo suyo, y lo que no se sabe de qué carpeta es, sigue debido
  }

  private saldar(turno: { serie: number; hora: number }, todas: boolean, entera: (raiz: number | null) => boolean) {
    if (todas) this.entero = turno.hora
    const cumple = (x: Deuda<T>) => x.serie <= turno.serie && entera(x.raiz)
    const listos = this.deudas.filter(cumple)
    if (!listos.length && !todas) return
    this.deudas = this.deudas.filter((x) => !cumple(x)) // lo pedido mientras escaneaba pudo llegar tarde: necesita otro
    this.guardar() // primero queda anotado: si lo de abajo falla no se repite en cada escaneo
    for (const x of listos) if (x.t !== undefined) try { this.d.hacer?.(x.t) } catch (e) { anotarFalla('terminar lo que se pidió para después del escaneo', e) }
  }

  private async probar() {
    if (!this.pendiente || this.corriendo || this.cortado) return
    if (!this.alcanzable()) { this.volver(); return }
    if (this.d.ocupado()) { this.esperar(this.d.cadaMs ?? 5000); return }
    this.corriendo = true; this.avisado = false
    let r: boolean | 'cortado' = false
    const turno = this.empezo()
    try { r = await this.d.escanear() } catch { /* el estado de PAILA ya muestra el error */ } finally { this.corriendo = false }
    // quien escanea no avisó cómo terminó (en la app avisa antes: apenas escaneó, sin esperar al análisis): vale lo que devolvió
    if (!this.avisado) { if (r === true) this.saldar(turno, true, () => true); else this.termino(turno, r === 'cortado' ? r : null) }
    if (!this.pendiente) { this.fallidos = 0; return }
    if (this.cortado) return
    if (r === true && !this.deudas.some((x) => x.serie <= turno.serie)) { void this.probar(); return } // escaneó y cumplió; queda lo que se pidió en el medio
    // no llegó a escanear, o escaneó sin poder cumplir (quedaron archivos sin leer; si es que el disco no está, la próxima vuelta lo ve y espera): más tarde
    const n = ++this.fallidos - INTENTOS
    this.esperar(n < 0 ? this.d.cadaMs ?? 5000 : Math.min((this.d.lentoMs ?? 60_000) * 2 ** n, 3_600_000))
  }

  /** Lo que queda es de discos que no están: no se escanea; cada tanto se mira (sin tocar el disco) si alguno volvió. */
  private volver() { this.fallidos = 0; if (this.pendiente) this.esperar(this.d.lentoMs ?? 60_000) }

  private esperar(ms: number) { this.timer ??= setTimeout(() => { this.timer = null; void this.probar() }, ms) }

  /** Al cerrar PAILA: deja de probar. Lo debido queda guardado para la próxima. */
  dejar() { if (this.timer) clearTimeout(this.timer); this.timer = null }
}
