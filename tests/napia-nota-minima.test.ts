// La nota mínima en NAPIA (B, A o A+; pedido del autor, 09/12: "exigir de buscar solo A o A+", y también B): lo que se le pide a sockseek
// antes de bajar (args.ts), la nota que se exige al llegar (calidad.ts, con la misma nota de PAILA: core/analysis/grade.ts) y lo que
// ya tenés (yatenes.ts). Con archivos de audio de verdad, hechos con ffmpeg: un CD real, un hi-res real y un «hi-res» que es un CD.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CALIDAD_ARGS, argsDeCalidad, buildArgs, otroFormato } from '@paila/core/sockseek/args'
import { juzgar, notaExigida, revisarArchivo } from '@paila/core/sockseek/calidad'
import { buenaCalidad, notaParaTener } from '@paila/core/sockseek/yatenes'
import type { Calidad } from '@paila/shared/napia'
import { OPCIONES, deps } from './fixtures/napia-lista'

describe('lo que se le pide a sockseek', () => {
  it('A: solo sin pérdida (un MP3, aunque sea de 320, es B como mucho); A+: además más de 48 kHz y primero 24 bits; B con «la que haya»: como «Buena calidad»', () => {
    expect(argsDeCalidad('buena', 'A')).toEqual(['--format', 'flac,wav,aiff,aif', '--pref-format', 'flac'])
    expect(argsDeCalidad('cualquiera', 'A')).toEqual(argsDeCalidad('sinperdida'))
    const amas = argsDeCalidad('buena', 'A+')
    expect(amas.slice(0, 2)).toEqual(['--format', 'flac,wav,aiff,aif'])
    expect(amas[amas.indexOf('--min-samplerate') + 1]).toBe('48001')
    // sockseek trae «preferido hasta 48 kHz»: sin darlo vuelta, castigaría a todos los hi-res
    expect(amas).toContain('--pref-max-samplerate')
    expect(amas[amas.indexOf('--pref-min-bitdepth') + 1]).toBe('24')
    expect(argsDeCalidad('cualquiera', 'B')).toEqual(CALIDAD_ARGS.buena)
    expect(argsDeCalidad('sinperdida', 'B')).toEqual(CALIDAD_ARGS.sinperdida)
    // sin nota mínima, como siempre
    for (const c of ['cualquiera', 'buena', 'sinperdida'] as Calidad[]) expect(argsDeCalidad(c, null)).toEqual(CALIDAD_ARGS[c])
    expect(buildArgs({ csvPath: 'l.csv', outputDir: null, options: { ...OPCIONES('buena'), notaMinima: 'A+' } })).toEqual(expect.arrayContaining(['--min-samplerate', '48001']))
    // la vuelta «otro formato» sigue siendo sin pérdida con A o A+
    expect(otroFormato('buena', 'A')).toBe('format=wav,aiff,aif')
    expect(otroFormato('buena', null)).toBe('format=mp3')
  })
})

describe('la nota que se exige al llegar', () => {
  it('la más alta entre la de la calidad y la elegida; con A o A+, un MP3 nunca sirve aunque saque B', () => {
    expect(notaExigida('buena')).toBe('C')
    expect(notaExigida({ calidad: 'buena', notaMinima: 'B' })).toBe('B')
    expect(notaExigida({ calidad: 'sinperdida', notaMinima: 'B' })).toBe('B')
    expect(notaExigida({ calidad: 'cualquiera', notaMinima: null })).toBeNull()
    expect(notaExigida({ calidad: 'cualquiera', notaMinima: 'A+' })).toBe('A+')
    const v = (grade: 'A+' | 'A' | 'B' | 'C', flags: string[] = []) => ({ grade, flags }) as Parameters<typeof juzgar>[1]
    const A = { calidad: 'buena', notaMinima: 'A' } as const, AMAS = { calidad: 'buena', notaMinima: 'A+' } as const, B = { calidad: 'cualquiera', notaMinima: 'B' } as const
    expect(juzgar(B, v('B'), false)).toBeNull() // un MP3 de 320 real
    expect(juzgar(B, v('C'), false)).toBe('peorQuePedido')
    expect(juzgar(A, v('A'), true)).toBeNull()
    expect(juzgar(A, v('A+'), true)).toBeNull()
    expect(juzgar(A, v('B', ['as_recorded']), true)).toBe('peorQuePedido') // un vinilo o un master con corte suave: B
    expect(juzgar(A, v('B', ['cut20']), true)).toBe('peorQuePedido')
    expect(juzgar(A, v('B'), false)).toBe('peorQuePedido')
    expect(juzgar(AMAS, v('A+'), true)).toBeNull()
    expect(juzgar(AMAS, v('A', ['fake_hires']), true)).toBe('peorQuePedido') // un CD pasado a 96 kHz
    expect(juzgar(AMAS, v('A'), true)).toBe('peorQuePedido')
  })

  it('lo que ya tenés sirve desde la nota pedida: con nota mínima A, una B tuya se baja igual para reemplazarla', () => {
    const tema = (grade: string) => ({ grade, flags: null }) as unknown as Parameters<typeof buenaCalidad>[0]
    expect(notaParaTener(null)).toBe('B')
    expect(notaParaTener('B')).toBe('B')
    expect(notaParaTener('A')).toBe('A')
    expect(notaParaTener('A+')).toBe('A+')
    expect(buenaCalidad(tema('B'))).toBe(true)
    expect(buenaCalidad(tema('B'), 'A')).toBe(false)
    expect(buenaCalidad(tema('A'), 'A')).toBe(true)
    expect(buenaCalidad(tema('A'), 'A+')).toBe(false)
    expect(buenaCalidad(tema('A+'), 'A+')).toBe(true)
  })
})

describe('con archivos de verdad', () => {
  let dir: string
  const a = (n: string) => path.join(dir, n)
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-nota-'))
    const ff = (...args: string[]) => execFileSync(deps.ffmpeg, ['-v', 'error', '-y', ...args])
    // ruido rosa: sonido parejo hasta arriba. A 96 kHz llega a 48 kHz (hi-res de verdad); a 44,1, hasta 22 kHz (un CD)
    ff('-f', 'lavfi', '-i', 'anoisesrc=d=30:c=pink:r=96000:a=0.3', '-ac', '2', '-sample_fmt', 's32', '-c:a', 'flac', a('hires.flac'))
    ff('-f', 'lavfi', '-i', 'anoisesrc=d=30:c=pink:r=44100:a=0.3', '-ac', '2', '-sample_fmt', 's16', '-c:a', 'flac', a('cd.flac'))
    ff('-i', a('cd.flac'), '-ar', '96000', '-sample_fmt', 's32', '-c:a', 'flac', a('cd-a-96.flac')) // el «hi-res» que es un CD
  }, 120_000)
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('el CD real es A: sirve para «Solo nota A», no para «A+»; el hi-res real es A+; el CD pasado a 96 kHz, A', async () => {
    const r = async (f: string, notaMinima: 'A' | 'A+') => revisarArchivo(a(f), { calidad: 'buena', notaMinima }, deps)
    expect(await r('cd.flac', 'A')).toMatchObject({ nota: 'A', motivo: null })
    expect(await r('cd.flac', 'A+')).toMatchObject({ nota: 'A', motivo: 'peorQuePedido' })
    expect(await r('hires.flac', 'A+')).toMatchObject({ nota: 'A+', motivo: null })
    expect(await r('cd-a-96.flac', 'A+')).toMatchObject({ nota: 'A', motivo: 'peorQuePedido' })
    expect(await r('cd-a-96.flac', 'A')).toMatchObject({ nota: 'A', motivo: null })
  }, 120_000)
})
