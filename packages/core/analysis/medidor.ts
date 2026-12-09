// Lo que mide la pasada principal del análisis (core/analysis/analyze.ts) a medida que llega el audio de ffmpeg: energía de
// cada canal y del centro y el lado, pico, recortes, el espectro promedio (calidad), los "huecos" de los agudos (flicker), los
// silencios y la ventana de 90 s para el BPM y el tono. Las mismas cuentas, en el mismo orden, que antes vivían adentro de
// analyze.ts (tests/analisis-igual.test.ts lo compara con esa versión, número por número); solo que más rápido: lo que cambia
// muestra a muestra vive en variables locales mientras se recorre cada pedazo (velocidad, 08/12/2026).
import { SpectrumAccumulator } from './fft'
import { FlickerMeter } from './flicker'
import { SilenceMeter } from './silence'

export class MedidorPrincipal {
  readonly acc: SpectrumAccumulator
  readonly flicker: FlickerMeter
  readonly silence: SilenceMeter
  sLL = 0; sRR = 0; sLR = 0; sSide = 0; sMid = 0
  peak = 0; clipRun = 0; clipEvents = 0
  /** Cuántas muestras (por canal) llegaron. */
  n = 0
  private frame: Float32Array
  private fpos = 0
  private frameCount = 0
  private leftover: Buffer = Buffer.alloc(0)
  private monoBuf: Float32Array
  private monoLen = 0

  /** `n`: tamaño de los cuadros del espectro; `winStart`/`winLen`: la ventana para el BPM y el tono, en muestras. */
  constructor(sampleRate: number, private size: number, private winStart: number, private winLen: number) {
    this.acc = new SpectrumAccumulator(size)
    this.flicker = new FlickerMeter(sampleRate)
    this.silence = new SilenceMeter()
    this.frame = new Float32Array(size)
    this.monoBuf = new Float32Array(winLen)
  }

  /** La ventana para el BPM y el tono (lo que se llegó a juntar). */
  mono(): Float32Array { return this.monoBuf.subarray(0, this.monoLen) }

  /** Un pedazo de audio de ffmpeg: muestras de 32 bits en coma flotante, estéreo intercalado. */
  push(chunk: Buffer) {
    const buf = this.leftover.length ? Buffer.concat([this.leftover, chunk]) : chunk
    const usable = buf.length - (buf.length % 8)
    // copia alineada: el Buffer puede empezar en una posición que no es múltiplo de 4
    const f = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + usable))
    const { acc, flicker, silence, frame, monoBuf, winStart, winLen, size } = this
    let { sLL, sRR, sLR, sSide, sMid, peak, clipRun, clipEvents, n, fpos, frameCount, monoLen } = this
    for (let o = 0; o < f.length; o += 2) {
      const l = f[o], r = f[o + 1]
      sLL += l * l; sRR += r * r; sLR += l * r
      const m = (l + r) * 0.5, s = (l - r) * 0.5
      sMid += m * m; sSide += s * s
      const a = Math.max(Math.abs(l), Math.abs(r))
      if (a > peak) peak = a
      if (a >= 0.9999) { if (++clipRun === 3) clipEvents++ } else clipRun = 0
      if (n >= winStart && monoLen < winLen) monoBuf[monoLen++] = m
      frame[fpos++] = m
      flicker.push(m)
      silence.push(l, r)
      if (fpos === size) {
        // Para ahorrar CPU se analiza un cuadro de cada dos: alcanza para el promedio.
        if ((frameCount++ & 1) === 0) acc.add(frame)
        fpos = 0
      }
      n++
    }
    Object.assign(this, { sLL, sRR, sLR, sSide, sMid, peak, clipRun, clipEvents, n, fpos, frameCount, monoLen })
    this.leftover = buf.subarray(usable)
  }
}
