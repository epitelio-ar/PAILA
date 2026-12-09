// El análisis más rápido (velocidad, 08/12/2026) da exactamente lo mismo que antes, número por número: el medidor de la pasada
// principal (core/analysis/medidor.ts) contra una copia textual del bucle que vivía en analyze.ts, y la FFT con los bucles
// reordenados (core/analysis/fft.ts) contra la de antes. Con audio inventado que pasa por todo: silencios, recortes, agudos que
// titilan, pedazos cortados en lugares impares. Si alguna cuenta cambia de orden, la nota, el volumen o el BPM podrían moverse.
import { describe, expect, it } from 'vitest'
import { SpectrumAccumulator, getFft } from '@paila/core/analysis/fft'
import { FlickerMeter } from '@paila/core/analysis/flicker'
import { SilenceMeter } from '@paila/core/analysis/silence'
import { MedidorPrincipal } from '@paila/core/analysis/medidor'

const SR = 44100, N = 4096

/** Números al azar repetibles (mulberry32). */
function azar(seed: number) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

/** Audio estéreo de prueba (f32 intercalado): tonos, ruido con agudos que se prenden y apagan, un silencio y un tramo recortado. */
function audio(seg: number, seed: number): Buffer {
  const rnd = azar(seed), n = Math.floor(seg * SR), f = new Float32Array(n * 2)
  for (let i = 0; i < n; i++) {
    const t = i / SR
    const silencio = t > seg * 0.1 && t < seg * 0.1 + 1.5
    const agudos = Math.floor(i / 512) % 3 === 0 ? (rnd() - 0.5) * 0.05 : 0
    let l = silencio ? 0 : 0.4 * Math.sin(2 * Math.PI * 220 * t) + 0.2 * Math.sin(2 * Math.PI * 3000 * t) + (rnd() - 0.5) * 0.02 + agudos
    let r = silencio ? 0 : 0.3 * Math.sin(2 * Math.PI * 330 * t + 1) + (rnd() - 0.5) * 0.02 - agudos
    if (t > seg * 0.6 && t < seg * 0.6 + 0.5) { l = Math.max(-1, Math.min(1, l * 4)); r = Math.max(-1, Math.min(1, r * 4)) } // recortado
    f[2 * i] = l; f[2 * i + 1] = r
  }
  return Buffer.from(f.buffer)
}

/** Cortado como llega por un pipe: pedazos de 64 KB, algunos de largo impar (con restos para el pedazo siguiente). */
function pedazos(b: Buffer, seed: number): Buffer[] {
  const rnd = azar(seed), out: Buffer[] = []
  for (let i = 0; i < b.length;) { const len = rnd() < 0.3 ? 1 + Math.floor(rnd() * 65535) : 65536; out.push(Buffer.from(b.subarray(i, i + len))); i += len }
  return out
}

/** El bucle de la pasada principal tal como estaba en analyze.ts antes del 08/12/2026 (copia textual). */
function bucleViejo(chunks: Buffer[], winStart: number, winLen: number) {
  const acc = new SpectrumAccumulator(N)
  const flicker = new FlickerMeter(SR)
  const silence = new SilenceMeter()
  const frame = new Float32Array(N)
  let fpos = 0
  let leftover: Buffer = Buffer.alloc(0)
  let sLL = 0, sRR = 0, sLR = 0, sSide = 0, sMid = 0
  let peak = 0, clipRun = 0, clipEvents = 0, n = 0, frameCount = 0
  const mono = new Float32Array(winLen)
  let monoLen = 0
  for (const chunk of chunks) {
    const buf = leftover.length ? Buffer.concat([leftover, chunk]) : chunk
    const usable = buf.length - (buf.length % 8)
    const f = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + usable))
    for (let o = 0; o < f.length; o += 2) {
      const l = f[o], r = f[o + 1]
      sLL += l * l; sRR += r * r; sLR += l * r
      const m = (l + r) * 0.5, s = (l - r) * 0.5
      sMid += m * m; sSide += s * s
      const a = Math.max(Math.abs(l), Math.abs(r))
      if (a > peak) peak = a
      if (a >= 0.9999) { if (++clipRun === 3) clipEvents++ } else clipRun = 0
      if (n >= winStart && monoLen < winLen) mono[monoLen++] = m
      frame[fpos++] = m
      flicker.push(m)
      silence.push(l, r)
      if (fpos === N) {
        if ((frameCount++ & 1) === 0) acc.add(frame)
        fpos = 0
      }
      n++
    }
    leftover = buf.subarray(usable)
  }
  return { sLL, sRR, sLR, sSide, sMid, peak, clipEvents, n, power: acc.power, logPower: acc.logPower, frames: acc.frames, flicker: [flicker.jitter(16000), flicker.jitter(null)], silence: silence.result(), bloques: silence.blocks(), mono: mono.subarray(0, monoLen) }
}

function bucleNuevo(chunks: Buffer[], winStart: number, winLen: number) {
  const m = new MedidorPrincipal(SR, N, winStart, winLen)
  for (const c of chunks) m.push(c)
  const { acc, flicker, silence } = m
  return { sLL: m.sLL, sRR: m.sRR, sLR: m.sLR, sSide: m.sSide, sMid: m.sMid, peak: m.peak, clipEvents: m.clipEvents, n: m.n, power: acc.power, logPower: acc.logPower, frames: acc.frames, flicker: [flicker.jitter(16000), flicker.jitter(null)], silence: silence.result(), bloques: silence.blocks(), mono: m.mono() }
}

/** Iguales bit a bit (Object.is: distingue hasta el signo de un cero). */
function bitABit(a: ArrayLike<number>, b: ArrayLike<number>): string | null {
  if (a.length !== b.length) return `largo ${a.length} ≠ ${b.length}`
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return `[${i}] ${a[i]} ≠ ${b[i]}`
  return null
}

describe('el análisis rápido da lo mismo que antes', () => {
  for (const [seg, seed, ventana] of [[40, 1, true], [130, 7, true], [25, 3, false]] as const) {
    it(`medidor de la pasada principal: ${seg} s de audio${ventana ? ' con la ventana del BPM' : ''}`, () => {
      const chunks = pedazos(audio(seg, seed), seed + 100)
      const total = Math.floor(seg * SR)
      const winStart = ventana ? Math.max(0, Math.floor(total / 2 - 45 * SR)) : 0
      const winLen = ventana ? Math.min(90 * SR, total - winStart) : 0
      const viejo = bucleViejo(chunks, winStart, winLen), nuevo = bucleNuevo(chunks, winStart, winLen)
      for (const k of ['sLL', 'sRR', 'sLR', 'sSide', 'sMid', 'peak', 'clipEvents', 'n', 'frames'] as const) expect(Object.is(nuevo[k], viejo[k]), k).toBe(true)
      expect(viejo.clipEvents).toBeGreaterThan(0) // el tramo recortado se contó
      for (const k of ['power', 'logPower', 'mono', 'bloques'] as const) expect(bitABit(nuevo[k], viejo[k]), k).toBeNull()
      expect(nuevo.flicker).toEqual(viejo.flicker)
      expect(nuevo.silence).toEqual(viejo.silence)
    })
  }

  it('la FFT con los bucles reordenados da lo mismo, bit a bit, en todos los tamaños que usa el análisis', () => {
    // la FFT de antes, copia textual
    const vieja = (n: number) => {
      const levels = Math.log2(n), rev = new Uint32Array(n)
      for (let i = 0; i < n; i++) { let x = i, y = 0; for (let j = 0; j < levels; j++) { y = (y << 1) | (x & 1); x >>= 1 } rev[i] = y }
      const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2)
      for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = Math.sin((2 * Math.PI * i) / n) }
      return (re: Float64Array, im: Float64Array) => {
        for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t } }
        for (let size = 2; size <= n; size <<= 1) {
          const half = size >> 1, step = n / size
          for (let i = 0; i < n; i += size) {
            for (let j = i, k = 0; j < i + half; j++, k += step) {
              const a = j + half
              const tre = re[a] * cos[k] + im[a] * sin[k]
              const tim = im[a] * cos[k] - re[a] * sin[k]
              re[a] = re[j] - tre; im[a] = im[j] - tim
              re[j] += tre; im[j] += tim
            }
          }
        }
      }
    }
    const rnd = azar(42)
    for (const n of [512, 4096, 8192, 16384]) {
      const run = vieja(n)
      for (let rep = 0; rep < 5; rep++) {
        const src = Float64Array.from({ length: n }, (_, i) => (rep === 0 && i % 9 === 0 ? -0 : (rnd() - 0.5) * (rep + 1)))
        const re1 = Float64Array.from(src), im1 = new Float64Array(n), re2 = Float64Array.from(src), im2 = new Float64Array(n)
        run(re1, im1)
        getFft(n).run(re2, im2)
        expect(bitABit(re2, re1), `re ${n}`).toBeNull()
        expect(bitABit(im2, im1), `im ${n}`).toBeNull()
      }
    }
  })
})
