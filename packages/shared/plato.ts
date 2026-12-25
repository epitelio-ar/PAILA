// El «plato» del scratch (E98): mientras se arrastra la onda de cerca, lee un tramo del tema ya decodificado siguiendo la mano, para
// adelante y para atrás, y con la mano quieta calla. Puro (lugares de la mano + muestras → muestras), sin pantalla ni Electron: lo prueba
// tests/plato.test.ts. En la app lo corre ui/src/plato.worklet.ts y lo maneja ui/src/platoSonido.ts.
//
// Manda el lugar, no la velocidad: lo que suena es lo que está bajo la línea del medio, un rato fijo después (`seguirMs`). Los avisos del
// mouse llegan a escalones: se unen esperando al que sigue y se suavizan con un resorte sin rebote, porque si no la velocidad baila.

/** Los números del juguete que el autor probó y aprobó el 24/12 (PAILA-coordinacion/e98-onda/juguete), en un solo lugar. */
export const PLATO = {
  /** A cuántos ms de la mano va el sonido cuando la mano se mueve pareja (en 9 la velocidad bailaba ±27 % con un mouse de verdad; en 25, ±11 %). */
  seguirMs: 25,
  /** De esos, cuánto se espera como mucho al aviso que sigue del mouse para unir los dos; el resto es el resorte. */
  esperaMs: 10,
  /** Más rápido que esto (veces la velocidad normal) es ruido: baja el volumen y, a una vez y media, calla. */
  tope: 8,
  /** Lo que tardan los fundidos: al empezar a sonar, al callar, al soltar y al cambiar de tramo. */
  fundidoMs: 3,
  /** Mano quieta = silencio de verdad: más lento que `calla` (veces la velocidad normal) no suena; desde `suena`, entero. */
  calla: 0.004,
  suena: 0.02,
}
export type NumerosPlato = typeof PLATO
/** Con qué nombre se anota el plato en el hilo del sonido (ui/src/plato.worklet.ts) y lo busca la pantalla. */
export const NOMBRE_PLATO = 'paila-plato'

/** Un pedazo del tema a la frecuencia de la salida: desde qué segundo, y las muestras en estéreo intercalado (izquierda, derecha, …). */
export interface Tramo { desde: number; datos: Float32Array }

interface Punto { t: number; p: number }
/** Un tramo puesto en el plato: en qué muestra del tema empieza y cuántas trae. */
interface Puesto { ini: number; n: number; d: Float32Array }

/** La muestra `x` (con decimales) del canal `c`, uniendo con una curva las cuatro de alrededor. Fuera del tramo, la del borde: nunca un salto. */
function leer(t: Puesto, x: number, c: number): number {
  const d = t.d, u = t.n - 1
  if (x <= 0) return d[c]
  if (x >= u) return d[2 * u + c]
  const i = Math.floor(x), f = x - i, k = 2 * i + c
  if (i < 1 || i + 2 > u) return d[k] + (d[k + 2] - d[k]) * f
  const y0 = d[k - 2], y1 = d[k], y2 = d[k + 2], y3 = d[k + 4]
  const c1 = 0.5 * (y2 - y0), c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3, c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2)
  return ((c3 * f + c2) * f + c1) * f + y1
}

/**
 * Los tiempos (`t`) son segundos del reloj del sonido (el `currentTime` del AudioContext); los lugares, segundos del tema.
 * Suena solo entre `agarrar` y `soltar`, con un tramo puesto que cubra el lugar y la mano en movimiento.
 */
export class Plato {
  private readonly espera: number
  private readonly ws: number
  private readonly kG: number
  private x = 0 // por dónde va, en muestras del tema
  private v = 0 // muestras del tema por muestra de salida (1 = velocidad normal)
  private g = 0 // el volumen de ahora, de 0 a 1
  private h: Punto[] = [] // los últimos avisos de la mano
  private agarrado = false
  private salto: number | null = null
  private tramo: Puesto | null = null
  private viejo: Puesto | null = null
  private mezcla = 1

  constructor(private readonly hz: number, private readonly n: NumerosPlato = PLATO) {
    const seguir = Math.max(0, n.seguirMs) / 1000
    this.espera = Math.min(n.esperaMs / 1000, 0.4 * seguir)
    this.ws = 1 / (Math.max(0.001, (seguir - this.espera) / 2) * hz)
    this.kG = 1 / (Math.max(0.0001, n.fundidoMs / 1000) * hz)
  }

  /** Por dónde va (segundos del tema), a qué velocidad (1 = normal) y con qué volumen (0 = callado). */
  get lugar() { return this.x / this.hz }
  get velocidad() { return this.v }
  get volumen() { return this.g }

  /** El audio para leer (o ninguno). Si ya sonaba otro tramo, pasa de uno a otro fundiendo: los dos traen lo mismo donde se pisan. */
  ponerTramo(t: Tramo | null) {
    this.viejo = this.tramo
    this.tramo = t && t.datos.length >= 8 ? { ini: Math.round(t.desde * this.hz), n: t.datos.length >> 1, d: t.datos } : null
    this.mezcla = this.viejo ? 0 : 1
  }

  /** Apoyan la mano en `lugar`: desde ahí manda la mano. Quieta, no suena. */
  agarrar(t: number, lugar: number) {
    const p = lugar * this.hz
    this.agarrado = true
    this.h = [{ t, p }]
    if (this.g > 0) this.salto = p // todavía se oye la cola del agarre anterior: primero calla y recién después va al lugar nuevo
    else { this.x = p; this.v = 0; this.salto = null }
  }

  /** La mano está en `lugar` (aviso del mouse de la hora `t`). */
  mano(t: number, lugar: number) {
    if (!this.agarrado) return
    const h = this.h, u = h[h.length - 1], p = lugar * this.hz
    if (t <= u.t) t = u.t + 1e-4
    // la mano estuvo quieta: no es una rampa lenta desde el aviso anterior
    if (t - u.t > Math.max(2.5 * this.espera, 0.02)) h.push({ t: t - Math.max(this.espera, 0.004), p: u.p })
    h.push({ t, p })
    if (h.length > 256) h.splice(0, h.length - 256)
  }

  /** Sueltan: calla con un fundido corto y no vuelve a sonar hasta el próximo `agarrar`. */
  soltar() { this.agarrado = false }

  /** Dónde tiene que estar el plato en el momento `t`: donde estaba la mano un rato antes (`espera`), uniendo sus avisos. */
  private objetivo(t: number): number {
    const h = this.h, tt = t - this.espera
    if (!h.length) return this.x
    if (tt >= h[h.length - 1].t) return h[h.length - 1].p
    for (let i = h.length - 2; i >= 0; i--) if (tt >= h[i].t) { const a = h[i], b = h[i + 1]; return a.p + ((b.p - a.p) * (tt - a.t)) / (b.t - a.t) }
    return h[0].p
  }

  /** Llena un bloque de salida que empieza en el momento `t`. `der` puede faltar (salida mono). */
  procesar(izq: Float32Array, der: Float32Array | null, t: number) {
    const N = izq.length
    if (!this.agarrado && this.g === 0 && this.mezcla >= 1) { izq.fill(0); der?.fill(0); return }
    const { ws, kG } = this, ws2 = ws * ws, { tope, calla, suena } = this.n
    let tp = this.objetivo(t)
    const dtp = (this.objetivo(t + N / this.hz) - tp) / N
    let { x, v, g, mezcla } = this
    for (let i = 0; i < N; i++) {
      const tr = this.tramo
      let gt = 0
      if (this.salto != null) { // callando la cola del agarre anterior
        x += v
        if (g === 0) { x = this.salto; v = 0; this.salto = null }
      } else {
        v += ws2 * (tp - x) - 2 * ws * v
        x += v
        const q = v < 0 ? -v : v
        if (q < 1e-5 && Math.abs(tp - x) < 1e-3 && dtp === 0) { v = 0; x = tp }
        if (this.agarrado && tr && x - tr.ini >= 1 && x - tr.ini <= tr.n - 3) { // con audio debajo de la mano
          gt = q >= suena ? 1 : q <= calla ? 0 : (q - calla) / (suena - calla)
          if (q > tope) gt *= q >= 1.5 * tope ? 0 : (1.5 * tope - q) / (0.5 * tope)
        }
      }
      tp += dtp
      g += (gt - g) * kG
      if (gt === 0 && g < 1e-6) g = 0
      let y0 = 0, y1 = 0
      if (g !== 0) {
        if (tr) { y0 = leer(tr, x - tr.ini, 0); y1 = leer(tr, x - tr.ini, 1) }
        if (mezcla < 1) {
          const o = this.viejo
          y0 = y0 * mezcla + (o ? leer(o, x - o.ini, 0) : 0) * (1 - mezcla)
          y1 = y1 * mezcla + (o ? leer(o, x - o.ini, 1) : 0) * (1 - mezcla)
        }
        y0 *= g; y1 *= g
      }
      if (mezcla < 1 && (mezcla += kG) >= 1) { mezcla = 1; this.viejo = null }
      izq[i] = y0
      if (der) der[i] = y1
    }
    this.x = x; this.v = v; this.g = g; this.mezcla = mezcla
  }
}

/**
 * Qué hora de la PC corresponde a cada momento del sonido, para ubicar los avisos del mouse (que traen la hora de la PC) en el reloj del
 * sonido. Los bloques se piden de a varios juntos: vale el que menos espera tuvo, mirando los últimos (unos segundos).
 *
 * Cuando la salida duerme, el reloj del sonido se queda parado y el de la PC no: al despertar, la diferencia vieja ya no sirve, y como
 * es más chica seguía ganando uno o dos segundos (medido el 25/12: 599 bloques), con los avisos de la mano cayendo todos en «ahora». Por
 * eso un bloque que llega `SALTO_RELOJ` más tarde que lo que se venía viendo hace olvidar lo anterior.
 */
const SALTO_RELOJ = 50 // ms: lo mismo que `deAviso` tolera de un aviso «del futuro»; un atraso común entre tandas de bloques no llega
export class RelojSonido {
  private a = Infinity
  private b = Infinity
  private cuenta = 0

  /** Se está por llenar el bloque del momento `t` (segundos del sonido) y la PC marca `horaPc` (ms). */
  bloque(horaPc: number, t: number) {
    const d = horaPc - t * 1000
    if (d - Math.min(this.a, this.b) > SALTO_RELOJ) { this.a = d; this.b = Infinity; this.cuenta = 0 }
    else if (d < this.a) this.a = d
    if (++this.cuenta >= 400) { this.b = this.a; this.a = Infinity; this.cuenta = 0 }
  }

  /** El momento del sonido de un aviso de la hora `horaPc`. Si no se sabe, o da un disparate (el reloj de la PC cambió), el de ahora. */
  deAviso(horaPc: number | null | undefined, ahora: number): number {
    const d = Math.min(this.a, this.b)
    if (horaPc == null || !Number.isFinite(d)) return ahora
    const t = (horaPc - d) / 1000
    return t < ahora + 0.05 && t > ahora - 0.25 ? t : ahora
  }
}
