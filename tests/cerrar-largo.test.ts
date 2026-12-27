// PAILA en la bandeja (el autor, 14/12; core/cerrar-largo.ts): qué cuenta como trabajo largo al cerrar la ventana, qué dice el
// ícono junto al reloj y cuándo PAILA se cierra sola al terminar.
import { describe, expect, it } from 'vitest'
import { alTerminar, renglonesMenu, textoIcono, trabajosLargos } from '@paila/core/cerrar-largo'
import type { JobState } from '@paila/core/jobs'

const quieta = { running: false, solo: false, phase: '', probed: 0, toProbe: 0, found: 0, job: null }
const job = (kind: string, label: string, o: Partial<JobState> = {}): JobState => ({
  kind, label, running: true, done: 0, total: 0, current: '', found: 0, errors: 0, startedAt: 0, finishedAt: null, summary: null,
  cancelling: false, failed: false, problems: [], waiting: null, ...o,
})

describe('qué es un trabajo largo', () => {
  it('nada corriendo: se cierra sin preguntar', () => {
    expect(trabajosLargos(quieta, [job('apply', 'Aplicar cambios', { running: false })])).toEqual([])
  })
  it('el análisis que pediste cuenta; el que arrancó solo no (sigue al volver a abrir)', () => {
    const analizando = { running: true, solo: false, phase: 'Analizando calidad, BPM y tono…', probed: 120, toProbe: 400, found: 900, job: 'analysis' as const }
    expect(trabajosLargos(analizando, [])).toEqual([{ clave: 'analysis', nombre: 'Analizando calidad, BPM y tono', hechos: 120, total: 400, enFila: false, hallados: 900 }])
    expect(trabajosLargos({ ...analizando, solo: true }, [])).toEqual([])
  })
  it('los procesos de la lista cuentan, también los que esperan en fila', () => {
    const ts = trabajosLargos(quieta, [job('apply', 'Aplicar cambios', { done: 30, total: 120 }), job('mb', 'Nombres oficiales', { waiting: { job: 'Discos', service: 'MusicBrainz' } })])
    expect(ts.map((t) => [t.clave, t.enFila])).toEqual([['apply', false], ['mb', true]])
  })
})

describe('lo que dice el ícono', () => {
  it('el que trabaja de verdad primero, con cuánto va, y cuántos más hay', () => {
    const ts = trabajosLargos(quieta, [job('mb', 'Nombres oficiales', { waiting: { job: 'x', service: 'MusicBrainz' } }), job('apply', 'Aplicar cambios', { done: 30, total: 120 })])
    expect(textoIcono(ts)).toBe('PAILA: Aplicar cambios · 25 % y 1 más')
    expect(renglonesMenu(ts)).toEqual(['Nombres oficiales (en fila)', 'Aplicar cambios · 25 %'])
  })
  it('sin total no inventa un porcentaje, y nunca dice 100 % antes de terminar', () => {
    expect(textoIcono(trabajosLargos(quieta, [job('dups', 'Duplicados')]))).toBe('PAILA: Duplicados')
    expect(textoIcono(trabajosLargos(quieta, [job('apply', 'Aplicar cambios', { done: 120, total: 120 })]))).toBe('PAILA: Aplicar cambios · 99 %')
  })
})

describe('el escaneo buscando archivos (todavía sin total)', () => {
  it('dice cuántos lleva encontrados en vez de un porcentaje (probado en su PC el 15/12: no decía cuánto iba)', () => {
    const buscando = { running: true, solo: false, phase: 'Buscando archivos…', probed: 0, toProbe: 0, found: 12345, job: 'scan' as const }
    expect(textoIcono(trabajosLargos(buscando, []))).toBe('PAILA: Buscando archivos · 12.345 encontrados')
    expect(textoIcono(trabajosLargos({ ...buscando, found: 0 }, []))).toBe('PAILA: Buscando archivos')
  })
})

describe('al terminar', () => {
  it('sin problemas: avisa y se cierra sola', () => {
    expect(alTerminar(['Aplicar cambios'], [job('apply', 'Aplicar cambios', { running: false })])).toEqual({ titulo: 'PAILA terminó: Aplicar cambios', cuerpo: 'Se cerró sola. Lo que hizo está en el Historial.', cerrar: true })
  })
  it('con problemas no se cierra: la lista de problemas está en la ventana y se perdería', () => {
    const r = alTerminar(['Aplicar cambios'], [job('apply', 'Aplicar cambios', { running: false, problems: [{ name: 'a.mp3', error: 'x' }, { name: 'b.mp3', error: 'y' }] })])
    expect(r).toMatchObject({ cerrar: false, cuerpo: `Hubo 2 problemas: abrí PAILA para verlos (${process.platform === 'darwin' ? 'sigue en la barra de menú' : 'sigue junto al reloj'}).` })
    expect(alTerminar(['Convertir'], [job('djconvert', 'Convertir', { running: false, failed: true })]).cerrar).toBe(false)
  })
})
