// La medición de a qué hora rinde Soulseek (scripts/napia-hora.ts): a qué búsqueda va cada tanda de resultados y los tiempos de las bajadas.
import { describe, expect, it } from 'vitest'
import { bajadasDe, deQuien } from '../scripts/napia-hora'

const B: [string, string, string][] = [['cumbia', 'Los Palmeras', 'Bombón Asesino'], ['rock', 'Soda Stereo', 'Persiana Americana'], ['raro', 'Moondog', "Bird's Lament"]]

describe('napia-hora', () => {
  it('cada tanda de resultados va a la búsqueda que más se le parece, aunque lleguen desordenadas o sin tildes', () => {
    const soda = [{ User: { Username: 'a' }, Files: [{ Filename: 'Music\\Soda Stereo\\Signos\\02 - Persiana americana.mp3' }] }]
    const palmeras = [{ User: { Username: 'b' }, Files: [{ Filename: 'CUMBIA\\LOS PALMERAS - EL BOMBON ASESINO.mp3' }] }]
    expect(deQuien(soda, B)).toBe(1)
    expect(deQuien(palmeras, B)).toBe(0)
    // con temas (CSV), un renglón por archivo
    expect(deQuien([{ User: { Username: 'd' }, File: { Filename: "x\\Moondog\\02 Moondog - Bird's Lament.mp3" } }], B)).toBe(2)
    expect(deQuien([{ User: { Username: 'c' }, Files: [{ Filename: 'otra cosa\\nada que ver.mp3' }] }], B)).toBe(-1)
  })

  it('de los eventos: segundos hasta la primera copia, hasta tenerlo, intentos y velocidad del intento que anduvo', () => {
    const ev = (type: string, data: object) => JSON.stringify({ type, data })
    const r = bajadasDe([
      [1, ev('search_start', { artist: 'Los Palmeras', title: 'Bombón Asesino' })],
      [9, ev('download_start', { title: 'LOS PALMERAS - EL BOMBÓN ASESINO - 3A', size: 8_000_000 })],
      [39, ev('track_state', { title: 'LOS PALMERAS - EL BOMBÓN ASESINO - 3A', terminalOutcome: 'Failed' })],
      [40, ev('download_start', { title: 'El Bombón Asesino', size: 8_192_000 })],
      [49, ev('search_start', { artist: 'Los Palmeras', title: 'Bombón Asesino' })], // sockseek a veces vuelve a buscar al terminar: cuenta la primera
      [50, ev('track_state', { title: 'El Bombón Asesino', terminalOutcome: 'Succeeded' })],
    ])
    expect(r).toEqual([{ tema: 'bombon asesino', ok: true, intentos: 2, primeraCopia: 8, hastaTenerlo: 49, kBs: 800 }])
  })

  it('llegar al 100 % cuenta como bajado aunque sockseek diga «Sequence contains no elements»', () => {
    const ev = (type: string, data: object) => JSON.stringify({ type, data })
    const r = bajadasDe([
      [0, ev('search_start', { artist: 'Ramones', title: 'Blitzkrieg Bop' })],
      [2, ev('download_start', { title: 'Blitzkrieg Bop', size: 4_096_000 })],
      [6, ev('download_progress', { totalBytes: 4_096_000, bytesTransferred: 4_096_000, percent: 100 })],
      [7, ev('track_state', { title: 'Blitzkrieg Bop', terminalOutcome: 'Failed' })],
    ])
    expect(r).toEqual([{ tema: 'blitzkrieg bop', ok: true, intentos: 1, primeraCopia: 2, hastaTenerlo: 6, kBs: 1000 }])
  })
})
