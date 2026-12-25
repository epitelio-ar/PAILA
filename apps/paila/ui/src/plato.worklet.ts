// El plato del scratch dentro del hilo del sonido (un AudioWorklet): recibe de la pantalla el tramo de audio y los avisos de la mano, y
// llena cada bloque de salida con el motor de shared/plato.ts. Acá no hay nada que decidir: solo pasa mensajes. Lo carga y lo maneja
// platoSonido.ts; se arma como un archivo aparte (`?worker&url`).
import { NOMBRE_PLATO, Plato, RelojSonido, type Tramo } from '@paila/shared/plato'

// lo que el navegador pone a mano dentro del hilo del sonido
declare const sampleRate: number
declare const currentTime: number
declare class AudioWorkletProcessor { readonly port: MessagePort }
declare function registerProcessor(nombre: string, clase: new () => AudioWorkletProcessor): void

/** Lo que la pantalla le manda al plato. `hora`: la del aviso del mouse, en ms de la PC (null = ahora). */
export type AlPlato =
  | { tipo: 'tramo'; tramo: Tramo | null }
  | { tipo: 'agarrar'; lugar: number }
  | { tipo: 'mano'; lugar: number; hora: number | null }
  | { tipo: 'soltar' }
  | { tipo: 'medir'; si: boolean }
/**
 * Lo que el plato cuenta cuando se lo pide con `medir` (las pruebas en la app), desde el aviso anterior: por dónde va, lo más fuerte que
 * sacó (`pico`), el escalón más grande entre dos muestras seguidas (`salto`: un corte se ve ahí), cuántos avisos de la mano le llegaron
 * y con cuánto atraso el más viejo (`edadMs`), cuántos de esos no se pudieron ubicar por su hora y cayeron en «ahora» (`sinHora`: si
 * el reloj del plato anda, ninguno), y en qué momento del reloj del sonido salió la última muestra que se oye (`sono`: más de una milésima del máximo, −60 dB).
 */
export interface Medida { tipo: 'medida'; t: number; lugar: number; velocidad: number; volumen: number; pico: number; salto: number; avisos: number; edadMs: number; sinHora: number; sono: number }

/** Cada cuántos bloques (de 128 muestras) cuenta cómo va. */
const CADA = 4

class PlatoEnHilo extends AudioWorkletProcessor {
  private plato = new Plato(sampleRate)
  private reloj = new RelojSonido()
  private medir = false
  private bloques = 0
  private pico = 0
  private salto = 0
  private ultima = 0
  private sono = -1
  private avisos = 0
  private edad = 0
  private sinHora = 0

  constructor() {
    super()
    this.port.onmessage = (e: MessageEvent<AlPlato>) => this.recibe(e.data)
  }

  private recibe(m: AlPlato) {
    if (m.tipo === 'tramo') this.plato.ponerTramo(m.tramo)
    else if (m.tipo === 'agarrar') this.plato.agarrar(currentTime, m.lugar)
    else if (m.tipo === 'mano') {
      const t = this.reloj.deAviso(m.hora, currentTime)
      this.plato.mano(t, m.lugar)
      this.avisos++
      if (t === currentTime) this.sinHora++
      this.edad = Math.max(this.edad, (currentTime - t) * 1000)
    } else if (m.tipo === 'soltar') this.plato.soltar()
    else if (m.tipo === 'medir') this.medir = m.si
  }

  process(_entradas: Float32Array[][], salidas: Float32Array[][]): boolean {
    const [izq, der] = salidas[0]
    this.reloj.bloque(Date.now(), currentTime)
    this.plato.procesar(izq, der ?? null, currentTime)
    if (this.medir) {
      for (let i = 0; i < izq.length; i++) {
        const x = izq[i], a = x < 0 ? -x : x, d = x > this.ultima ? x - this.ultima : this.ultima - x
        if (a > this.pico) this.pico = a
        if (d > this.salto) this.salto = d
        if (a > 0.001) this.sono = currentTime + (i + 1) / sampleRate
        this.ultima = x
      }
      if (++this.bloques >= CADA) {
        const m: Medida = { tipo: 'medida', t: currentTime, lugar: this.plato.lugar, velocidad: this.plato.velocidad, volumen: this.plato.volumen, pico: this.pico, salto: this.salto, avisos: this.avisos, edadMs: this.edad, sinHora: this.sinHora, sono: this.sono }
        this.port.postMessage(m)
        this.bloques = 0; this.pico = 0; this.salto = 0; this.avisos = 0; this.edad = 0; this.sinHora = 0
      }
    }
    return true
  }
}

registerProcessor(NOMBRE_PLATO, PlatoEnHilo)
