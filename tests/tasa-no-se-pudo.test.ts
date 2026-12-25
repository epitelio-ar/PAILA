// Cuando hay que contar el sonido para saber los kbps y no se puede (core/probe.ts): si es por algo del momento (falta ffmpeg, se
// cerró solo, Windows no dejó abrir el archivo, dejó de responder), la lectura falla con `NoAhora` o `SinAvance` y nadie guarda un
// número dudoso como bueno; si es el archivo el que no se deja contar, queda el mejor dato que hay. Sin ffmpeg ni ffprobe: lo que
// contestan se arma acá, y el M4A partido es uno de unos bytes (tests/mp4-cajas.ts).
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Sonda } from '@paila/core/sonda'
import { textoSegunSistema } from '@paila/shared/teclas'

const falso = vi.hoisted(() => ({ contesta: null as unknown, contar: null as null | (() => Promise<{ bytes: number; segundos: number | null }>), sinFfmpeg: false, contadas: 0 }))
vi.mock('node:fs', async (importar) => {
  const fs = await importar<typeof import('node:fs')>()
  const existsSync = ((p: import('node:fs').PathLike) => (falso.sinFfmpeg && /ffmpeg(\.exe)?$/i.test(String(p)) ? false : fs.existsSync(p))) as typeof fs.existsSync
  return { ...fs, existsSync, default: { ...fs, existsSync } }
})
vi.mock('../packages/core/sonda', async (importar) => {
  const sonda = await importar<typeof import('@paila/core/sonda')>()
  return { ...sonda, sondear: async () => falso.contesta as Sonda, contarSonido: async () => { falso.contadas++; return falso.contar!() } }
})
const fs = (await import('node:fs')).default
const { probe } = await import('@paila/core/probe')
const { NoAhora } = await import('@paila/core/sonda')
const { SinAvance } = await import('@paila/core/sinavance')
const { ponerIdioma } = await import('@paila/shared/idioma')
const { comun, partido } = await import('./mp4-cajas')

let dir: string
beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-contar-')); fs.writeFileSync(path.join(dir, 'partido.m4a'), partido()); fs.writeFileSync(path.join(dir, 'comun.m4a'), comun()) })
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

/** Lo que ffprobe 6.1 dice de un M4A de 200 s y 3,25 MB: 75 kbps (el primer pedazo sobre la duración entera), cuando son 128. */
const M4A: Sonda = { format: { format_name: 'mov,mp4,m4a,3gp,3g2,mj2', size: '3250000', duration: '200' }, streams: [{ codec_type: 'audio', codec_name: 'aac', bit_rate: '75000', duration: '200', sample_rate: '44100', channels: 2 }] }
const leer = (archivo = 'partido.m4a') => probe('ffprobe-que-no-se-usa', path.join(dir, archivo))
const con = (contar: typeof falso.contar, contesta: Sonda = M4A) => { falso.contesta = contesta; falso.contar = contar; falso.contadas = 0; falso.sinFfmpeg = false }
const falla = (p: Promise<unknown>) => p.then(() => null, (e: Error) => e)

describe('contar el sonido, cuando no se puede', () => {
  it('lo de siempre: el partido se cuenta y vale lo contado; el común con el mismo dato ni se cuenta', async () => {
    con(async () => ({ bytes: 3_200_000, segundos: 200 }))
    expect((await leer()).kbps).toBe(128)
    expect(falso.contadas).toBe(1)
    expect((await leer('comun.m4a')).kbps).toBe(75)
    expect(falso.contadas).toBe(1)
  })
  it('si deja de responder, `SinAvance`: no se devuelve nada', async () => {
    con(async () => { throw new SinAvance() })
    const e = await falla(leer())
    expect(e).toBeInstanceOf(SinAvance)
    expect(e).not.toBeInstanceOf(NoAhora)
  })
  it('si ffmpeg se cerró solo, `NoAhora`, con su motivo en los dos idiomas', async () => {
    con(async () => { throw new NoAhora('la lectura se cortó antes de terminar') })
    const e = await falla(leer())
    expect(e).toBeInstanceOf(NoAhora)
    expect(e!.message).toBe('no se pudo leer ahora: la lectura se cortó antes de terminar')
  })
  it('si falta el ffmpeg de PAILA, `NoAhora`: ni se intenta contar', async () => {
    con(async () => ({ bytes: 3_200_000, segundos: 200 }))
    falso.sinFfmpeg = true
    const es = await falla(leer())
    ponerIdioma('en')
    const en = await falla(leer()).finally(() => { ponerIdioma('es'); falso.sinFfmpeg = false })
    expect(es).toBeInstanceOf(NoAhora)
    expect(es!.message).toBe('no se pudo leer ahora: a PAILA le falta una pieza de su instalación')
    expect(en!.message).toBe("couldn't be read right now: a piece of PAILA's installation is missing")
    expect(falso.contadas).toBe(0)
  })
  it('si Windows no deja abrir el archivo justo ahora (o ya no está), `NoAhora`: no es que el archivo esté mal', async () => {
    con(async () => { throw new Error('partido.m4a: Permission denied') })
    const e = await falla(leer())
    expect(e).toBeInstanceOf(NoAhora)
    expect(e!.message).toBe(textoSegunSistema('no se pudo leer ahora: Windows no dejó abrirlo (está en uso o sin permiso)'))
    con(async () => ({ bytes: 1, segundos: 1 }))
    // y si no se puede ni mirar si está partido
    const ido = await falla(leer('no-esta.m4a'))
    expect(ido).toBeInstanceOf(NoAhora)
    expect(ido!.message).toBe('no se pudo leer ahora: el archivo ya no está en su lugar')
    expect(falso.contadas).toBe(0)
  })
  it('si es el archivo el que no se deja contar: no falla, y el dato que no vale no se usa (queda lo que pesa el archivo)', async () => {
    con(async () => { throw new Error('partido.m4a: Invalid data found when processing input') })
    const m = await leer()
    expect(m.kbps).toBe(130)
    expect(m.duration).toBe(200)
  })
  it('lo contado alarga la duración si hay más sonido del que el archivo dice, y nunca la acorta', async () => {
    con(async () => ({ bytes: 3_200_000, segundos: 400 }))
    expect((await leer()).duration).toBe(400)
    con(async () => ({ bytes: 1_600_000, segundos: 100 }))
    expect(await leer()).toMatchObject({ kbps: 128, duration: 200 })
  })
})
