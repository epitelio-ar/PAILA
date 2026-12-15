// Separar voz de a tramos (revisión del código del 13/12, m11): un set largo ya no va entero a la memoria con sus partes (el
// proceso se cerraba con un set de una hora en «Separar en 4»). Se separa de a tramos que se pisan unos segundos y se funden sin
// costura; el FLAC se va escribiendo a medida que sale (stems/flac-en-vivo.ts). Con un modelo de mentira que dice «todo es voz»,
// la acapella tiene que ser el tema mismo, de punta a punta y del mismo largo, también donde se juntan los tramos.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { RoformerModel } from '@paila/core/stems/roformer'
import type { ScnetModel } from '@paila/core/stems/scnet'
import { decodeStereo, fundir, separarArchivo, SOLAPE_S } from '@paila/core/stems/correr'
import { sdr, STEMS_RATE, type Stereo } from '@paila/core/analysis/stems'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
let dir: string, tema: string
const roformerFalso: RoformerModel = async (spec) => Float32Array.from(spec)
const scnetFalso: ScnetModel = async (spec) => { const o = new Float32Array(4 * spec.length); for (let p = 0; p < 4; p++) o.set(spec.map((v) => v * 0.25), p * spec.length); return o }
const corte = (x: Stereo, a: number, b: number): Stereo => [x[0].subarray(a, b), x[1].subarray(a, b)]

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-tramos-'))
  tema = path.join(dir, 'set largo.flac')
  // 23 s de un barrido de tonos con algo de ruido, para que una costura se note
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'aevalsrc=0.4*sin(2*PI*(200+40*t)*t)|0.3*sin(2*PI*(300+20*t)*t):s=44100:d=23', '-f', 'lavfi', '-i', 'anoisesrc=d=23:a=0.02:r=44100', '-filter_complex', '[0][1]amix=inputs=2:normalize=0', '-ac', '2', tema])
})
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('Separar de a tramos', () => {
  it('fundir: empieza con la cola y termina con el tramo nuevo, de a poco', () => {
    const x = new Float32Array(4).fill(1), cola = new Float32Array(4).fill(0)
    fundir(x, cola)
    expect([...x].map((v) => Math.round(v * 1000) / 1000)).toEqual([0.125, 0.375, 0.625, 0.875])
    const y = new Float32Array([0.5, 0.5, 0.5]); fundir(y, new Float32Array([0.5, 0.5, 0.5, 0.5]))
    expect([...y]).toEqual([0.5, 0.5, 0.5]) // lo mismo de los dos lados: no cambia nada
  })

  it('un tema más largo que un tramo sale entero y sin costura (todo es voz: la acapella es el tema)', async () => {
    const salidas = { acapella: path.join(dir, 'v.flac'), instrumental: path.join(dir, 'i.flac') }
    const avance: number[] = []
    const r = await separarArchivo({ file: tema, modo: 'vozmax', salidas, dir: '', ffmpeg, threads: 1, tramoS: 6, segundos: 23 }, roformerFalso,
      { onChunk: (d, t) => avance.push(d / t) })
    const [orig, voz] = await Promise.all([decodeStereo(ffmpeg, tema), decodeStereo(ffmpeg, salidas.acapella)])
    expect(Math.abs(voz[0].length - orig[0].length)).toBeLessThan(STEMS_RATE / 100) // mismo largo (menos de 10 ms)
    expect(r.seconds).toBeCloseTo(23, 0)
    const n = Math.min(orig[0].length, voz[0].length)
    expect(sdr(corte(orig, 0, n), corte(voz, 0, n))).toBeGreaterThan(25)
    // alrededor de cada unión (6, 12 y 18 s), igual de bien
    for (const s of [6, 12, 18]) {
      const a = (s - 1) * STEMS_RATE, b = (s + SOLAPE_S + 1) * STEMS_RATE
      expect(sdr(corte(orig, a, b), corte(voz, a, b))).toBeGreaterThan(25)
    }
    // el avance nunca vuelve para atrás y llega al final
    expect(avance.every((v, i) => i === 0 || v >= avance[i - 1] - 1e-9)).toBe(true)
    expect(avance.at(-1)).toBeGreaterThan(0.95)
  }, 60_000)

  it('en 4 partes de a tramos: las cuatro salen del largo del tema y juntas lo dan', async () => {
    const salidas = { acapella: path.join(dir, '4v.flac'), bateria: path.join(dir, '4b.flac'), bajo: path.join(dir, '4j.flac'), resto: path.join(dir, '4r.flac') }
    await separarArchivo({ file: tema, modo: 'cuatro', salidas, dir: '', ffmpeg, threads: 1, tramoS: 8, limpiarBajo: false }, scnetFalso)
    const orig = await decodeStereo(ffmpeg, tema)
    const partes = await Promise.all(Object.values(salidas).map((f) => decodeStereo(ffmpeg, f)))
    const n = Math.min(orig[0].length, ...partes.map((p) => p[0].length))
    expect(n).toBeGreaterThan(orig[0].length - STEMS_RATE / 100)
    const suma = [0, 1].map((c) => { const s = new Float32Array(n); for (const p of partes) for (let i = 0; i < n; i++) s[i] += p[c][i]; return s }) as Stereo
    expect(sdr(corte(orig, 0, n), suma)).toBeGreaterThan(25)
  }, 60_000)

  it('un tema que entra en un tramo se separa entero, como siempre', async () => {
    const salidas = { acapella: path.join(dir, 'c.flac'), instrumental: path.join(dir, 'ci.flac') }
    const r = await separarArchivo({ file: tema, modo: 'vozmax', salidas, dir: '', ffmpeg, threads: 1 }, roformerFalso)
    expect(r.seconds).toBeCloseTo(23, 0)
  }, 60_000)
})
