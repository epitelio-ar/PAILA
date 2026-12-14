// Tests de los modelos de Separar voz (core/stems/modelo.ts, scnet.ts y roformer.ts; elegidos por el autor escuchando el 13/12,
// docs/pruebas/2026-12-13-separar-opciones.md): qué modelo usa cada opción y de dónde se baja, los modelos de antes que se
// ofrecen borrar, y cómo se parte el tema en pedazos y se vuelve a juntar. Con modelos de mentira.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { SCNET_PARTES, scnetChunks, scnetSeparate, type ScnetModel } from '@paila/core/stems/scnet'
import { ROFORMER_N, roformerChunks, roformerSeparate, type RoformerModel } from '@paila/core/stems/roformer'
import { ARCHIVOS, MODELO_DE, ROFORMER, SCNET, VIEJOS, quitarModelo, quitarViejos, viejos } from '@paila/core/stems/modelo'
import { LIMPIAR_BAJO } from '@paila/core/stems/limpieza'
import { COMENTARIO, MODELO_ID, esEnCuatro } from '@paila/core/stems/separar'
import type { Stereo } from '@paila/core/analysis/stems'

/** SCNet de mentira: la STFT de entrada [1, 4, F, T] va a las partes de `reparto` (batería, bajo, resto, voz), multiplicada por su peso. */
const scnetFalso = (reparto: number[]): ScnetModel => async (spec) => {
  const o = new Float32Array(4 * spec.length)
  reparto.forEach((w, p) => { for (let i = 0; i < spec.length; i++) o[p * spec.length + i] = spec[i] * w })
  return o
}
/** BS-RoFormer de mentira: devuelve la STFT de entrada como la voz (todo es voz). */
const roformerFalso: RoformerModel = async (spec) => Float32Array.from(spec)

describe('cada opción usa su modelo (elegidos por el autor escuchando, 13/12)', () => {
  it('Separar voz y Separar en 4: SCNet; la opción lenta: el BS-RoFormer de anvuew; en 4, con la limpieza del bajo prendida', () => {
    expect(MODELO_DE).toEqual({ voz: SCNET.file, vozmax: ROFORMER.file, cuatro: SCNET.file })
    expect(ARCHIVOS.voz[0]).toBe(SCNET)
    expect(ARCHIVOS.vozmax[0]).toBe(ROFORMER)
    expect(ARCHIVOS.cuatro[0]).toBe(SCNET)
    expect(LIMPIAR_BAJO).toBe(true)
    // nada de HT-Demucs ni de MDX-Net en lo que se baja
    for (const fs_ of Object.values(ARCHIVOS)) for (const f of fs_) expect(f.file + f.url).not.toMatch(/demucs|Inst_HQ|htdemucs/i)
    expect(MODELO_ID).toEqual({ voz: 'scnet', vozmax: 'bs-roformer-anvuew', cuatro: 'scnet-4' })
    expect(COMENTARIO.vozmax).toMatch(/BS-RoFormer.*GPL-3\.0/)
    expect(COMENTARIO.cuatro).toMatch(/SCNet.*MIT/)
  })
  it('cada descarga viene de una versión fija, con su huella, su tamaño y su licencia', () => {
    for (const f of Object.values(ARCHIVOS).flat()) {
      expect(f.sha256).toMatch(/^[0-9a-f]{64}$/)
      expect(f.bytes).toBeGreaterThan(10_000)
      expect(f.licencia).toMatch(/^(MIT|GPL-3\.0)$/)
      expect(f.autor).toBeTruthy()
      expect(f.url).toMatch(/^https:\/\//)
      expect(f.url).not.toMatch(/\/(main|master)\//) // una versión fija, no "lo último"
    }
  })
  it('lo separado antes queda con su modelo: en el Historial, lo de HT-Demucs sigue siendo «en 4» y lo de MDX-Net, «voz»', () => {
    expect(['htdemucs', 'htdemucs-ft', 'scnet-4'].map(esEnCuatro)).toEqual([true, true, true])
    expect(['mdx-inst-hq3', 'scnet', 'bs-roformer-anvuew', null].map(esEnCuatro)).toEqual([false, false, false, false])
  })
})

describe('los modelos de antes (HT-Demucs, Inst_HQ_3)', () => {
  it('se ven y se borran solo de la carpeta de modelos; los de ahora y el resto de la carpeta quedan', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-viejos-'))
    try {
      expect(viejos(d)).toEqual({ files: [], bytes: 0 })
      fs.writeFileSync(path.join(d, VIEJOS[1]), Buffer.alloc(100)); fs.writeFileSync(path.join(d, VIEJOS[0]), Buffer.alloc(50))
      fs.writeFileSync(path.join(d, SCNET.file), 'scnet'); fs.writeFileSync(path.join(d, ROFORMER.file), 'roformer')
      expect(viejos(d)).toEqual({ files: [VIEJOS[0], VIEJOS[1]], bytes: 150 })
      quitarViejos(d)
      expect(fs.readdirSync(d).sort()).toEqual([ROFORMER.file, SCNET.file].sort())
      // quitar el de la opción lenta deja SCNet (Separar voz y en 4); quitar el de en 4 no saca nada (es el mismo de voz)
      quitarModelo(d, 'cuatro')
      expect(fs.existsSync(path.join(d, SCNET.file))).toBe(true)
      quitarModelo(d, 'vozmax')
      expect(fs.readdirSync(d)).toEqual([SCNET.file])
    } finally { fs.rmSync(d, { recursive: true, force: true }) }
  })
})

describe('los pedazos (SCNet: 11 s cada 2,75 s; BS-RoFormer: ~11 s cada la mitad)', () => {
  const senal = (n: number) => { const L = new Float32Array(n), R = new Float32Array(n); for (let i = 0; i < n; i++) { L[i] = 0.5 * Math.sin(i / 30); R[i] = 0.4 * Math.cos(i / 50) } return [L, R] as Stereo }
  it('SCNet: se pisan y se juntan sin costuras; un tema de 40 s pasa entero, también el principio y el final', async () => {
    const n = 44100 * 40, [L, R] = senal(n)
    let pedidos = 0
    const avance: number[] = []
    const r = await scnetSeparate(async (spec, dims) => { pedidos++; return scnetFalso([0, 0, 0, 1])(spec, dims) }, L, R, { onChunk: (d, t) => avance.push(d / t) })
    expect(pedidos).toBe(scnetChunks(n))
    expect(avance.at(-1)).toBe(1)
    let maxErr = 0
    for (let i = 0; i < n; i++) maxErr = Math.max(maxErr, Math.abs(r.voz[0][i] - L[i]), Math.abs(r.voz[1][i] - R[i]))
    expect(maxErr).toBeLessThan(1e-3) // la voz es el tema (el modelo de mentira lo pone ahí), sin fundidos de más
    expect(SCNET_PARTES).toEqual(['bateria', 'bajo', 'resto', 'voz'])
  })
  it('BS-RoFormer: igual, y el instrumental es lo que queda', async () => {
    const n = 44100 * 30, [L, R] = senal(n)
    let pedidos = 0
    const r = await roformerSeparate(async (spec, dims) => { pedidos++; return roformerFalso(spec, dims) }, L, R)
    expect(pedidos).toBe(roformerChunks(n))
    let maxErr = 0
    for (let i = 0; i < n; i++) maxErr = Math.max(maxErr, Math.abs(r.voz[0][i] - L[i]), Math.abs(r.instrumental[1][i]))
    expect(maxErr).toBeLessThan(1e-3)
  })
  it('un tema corto va en un solo pedazo', () => {
    expect([scnetChunks(44100 * 5), roformerChunks(44100 * 5), roformerChunks(ROFORMER_N)]).toEqual([1, 1, 2])
  })
})
