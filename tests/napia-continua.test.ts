// Tests de la lista continua de NAPIA (core/sockseek/continua.ts) con el sockseek de mentira y pares simulados: lentos, que no
// contestan, truchos. El autor (08/12): "las tandas de a 25 no funcionan", "quedan los truchos esperando a que terminen los 25",
// "no continúa descargando cuando hay uno buscando o descargando"; y su idea: una sola corrida, lo trucho o lento al final y
// vueltas solo con eso, cada una de otra forma. Lo que se prueba: nada espera a una fuente lenta ni a un trucho, un trucho no
// relanza la corrida, cada vuelta pide de otra forma (otros usuarios, otro formato, solo el título) con sus propios vetados, un
// atasco relanza sin esperar el final y cada sockseek recibe solo las búsquedas que quedan.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { LENTITUD, escalar } from '@paila/core/sockseek/lentitud'
import { resumir } from '@paila/core/sockseek/tanda'
import { hacerAudios } from './fixtures/napia-lista'
import { bajarContinua } from './fixtures/napia-continua'
import { A_FONDO } from '@paila/core/sockseek/otra-vuelta'

let dir: string
let a: (n: string) => string
// los tiempos de verdad, 50 veces más cortos: lenta si hace 1,2 s que baja y le faltan más de 3,6 s
const lentitud = escalar(LENTITUD, 0.02)
const atasco = { espera: 1500 }

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-continua-'))
  a = hacerAudios(dir)
}, 120_000)
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

const buenos = (n: string[], u = 'zoe') => Object.fromEntries(n.map((t) => [t, [[u, a('m320.mp3')]] as [string, string][]]))

describe('la lista continua con pares simulados', () => {
  it('una fuente lenta y una que no contesta no frenan a nadie: van al final y bajan de otro usuario', async () => {
    const r = await bajarContinua(path.join(dir, 'lenta'), 'buena', {
      Uno: [['ana', a('m320.mp3'), 'lenta'], ['beto', a('m320.mp3')]],
      Dos: [['caro', a('m320.mp3'), 'muda'], ['dani', a('m320.mp3')]],
      ...buenos(['Tres', 'Cuatro', 'Cinco', 'Seis', 'Siete', 'Ocho', 'Nueve'])
    }, { jobs: 5, pausa: 150, lentitud, atasco })
    expect(r.tracks.map((t) => t.state)).toEqual(Array(9).fill('bajado'))
    // cuando no quedó nada más que las dos malas, nada avanzaba: un solo corte, con las dos juntas
    expect(r.relevos).toHaveLength(1)
    expect(r.relevos[0]).toMatchObject({ motivo: 'atasco', siguen: [] })
    expect(r.relevos[0].malas.sort()).toEqual(['Dos', 'Uno'])
    for (const t of ['Tres', 'Cuatro', 'Cinco', 'Seis', 'Siete', 'Ocho', 'Nueve']) expect(r.llego.get(t)!).toBeLessThan(r.relevos[0].at)
    // y en la vuelta llegaron de otro usuario, sin el que iba lento o mudo
    expect(r.porTitulo('Uno').fuente).toBe('beto')
    expect(r.porTitulo('Dos').fuente).toBe('dani')
    expect(r.entradas[1]).toMatch(/banned-users=(ana|caro)/)
    expect(r.corridas).toHaveLength(2)
  }, 120_000)

  it('un trucho no relanza la corrida: queda para el final y vuelve solo con sus vetados', async () => {
    const r = await bajarContinua(path.join(dir, 'trucho'), 'buena', {
      Uno: [['ana', a('inflado.mp3')], ['beto', a('m320.mp3')]], // trucho, y otra fuente buena
      ...buenos(['Dos', 'Tres', 'Cuatro', 'Cinco', 'Seis', 'Siete', 'Ocho', 'Nueve', 'Diez', 'Once']),
      Doce: [['ana', a('m320.mp3')]], // ana tiene un trucho de Uno, pero este está bien: no se la veta para todo
    }, { jobs: 2, pausa: 300, lentitud, atasco, limite: { busquedas: 30, ventana: 60_000, minimo: 3 } })
    expect(resumir(r.tracks)).toMatchObject({ total: 12, bajados: 12, descartados: 1, reemplazados: 1, sinTerminar: 0 })
    const uno = r.porTitulo('Uno')
    expect(uno.calidad?.estado).toBe('reemplazado')
    expect(uno.fuente).toBe('beto')
    expect(path.dirname(uno.path!)).toBe(r.carpeta)
    expect(fs.readdirSync(path.join(r.carpeta, 'descartados'))).toHaveLength(1)
    // ningún corte: la lista entera en una corrida y, al final, la vuelta con Uno solo
    expect(r.relevos).toHaveLength(0)
    expect(r.corridas).toHaveLength(2)
    expect(r.inicios[1]).toBeGreaterThan(Math.max(...[...r.llego.entries()].filter(([t]) => t !== 'Uno').map(([, x]) => x)))
    expect(r.entradas[1]).toMatch(/^"[^"]*reintento 1\.csv"\s+"banned-users=ana" \| [^|]*A,Uno/)
    expect(r.entradas[1]).not.toMatch(/Lista\.csv"/)
    expect(r.porTitulo('Doce').fuente).toBe('ana')
    // la vuelta recibió solo las búsquedas que quedaban en la ventana
    const busq = r.corridas.map((c) => Number(c[c.indexOf('--searches-per-time') + 1]))
    expect(busq[0]).toBe(30)
    expect(busq[1]).toBeLessThan(30)
    expect(busq[1]).toBeGreaterThanOrEqual(3)
    expect(r.corridas[0]).toEqual(expect.arrayContaining(['--input-type', 'list', '--concurrent-jobs', '2']))
  }, 120_000)

  it('si nada avanza, relanza sin esperar el final: lo que esperaba lugar sigue y lo malo va a la vuelta', async () => {
    const r = await bajarContinua(path.join(dir, 'atasco'), 'buena', {
      Uno: [['ana', a('m320.mp3'), 'muda'], ['beto', a('m320.mp3')]],
      Dos: [['caro', a('m320.mp3'), 'muda'], ['dani', a('m320.mp3')]],
      ...buenos(['Tres', 'Cuatro', 'Cinco', 'Seis'])
    }, { jobs: 2, pausa: 50, lentitud, atasco })
    expect(r.tracks.every((t) => t.state === 'bajado')).toBe(true)
    const [primero] = r.relevos
    expect(primero.motivo).toBe('atasco')
    expect(primero.malas.sort()).toEqual(['Dos', 'Uno'])
    expect(primero.siguen.length).toBeGreaterThanOrEqual(3)
    for (const t of primero.siguen) expect(r.llego.get(t)!).toBeGreaterThan(primero.at)
    expect(r.porTitulo('Uno').fuente).toBe('beto')
  }, 120_000)

  it('cada vuelta pide de otra forma: el otro formato (el MP3 primero) recién en la última', async () => {
    // cinco usuarios con el mismo FLAC falso; el MP3 bueno solo sale primero si se lo prefiere
    const r = await bajarContinua(path.join(dir, 'formato'), 'buena', {
      Raro: [['t1', a('falso.flac')], ['t2', a('falso.flac')], ['t3', a('falso.flac')], ['t4', a('falso.flac')], ['t5', a('falso.flac')], ['bueno', a('m320.mp3')]],
      ...buenos(['Dos']),
    }, { jobs: 2, pausa: 50, lentitud, atasco })
    expect(r.porTitulo('Raro')).toMatchObject({ fuente: 'bueno', calidad: { estado: 'reemplazado' } })
    // las vueltas 1 a 3 siguen con FLAC de otros usuarios (sin preferir el MP3)
    for (const i of [1, 2, 3]) expect(r.entradas[i]).not.toMatch(/format=/)
    expect(r.entradas[4]).toMatch(/"banned-users=t1,t2,t3,t4"\s+"format=mp3"/)
  }, 120_000)

  it('la segunda vuelta busca solo el título: aparece lo que con el artista no estaba', async () => {
    const r = await bajarContinua(path.join(dir, 'titulo'), 'buena', {
      Escondido: [['tramposo', a('inflado.mp3')], ['otro', a('m320.mp3'), 'titulo']],
    }, { jobs: 2, pausa: 50, lentitud, atasco })
    expect(r.porTitulo('Escondido')).toMatchObject({ fuente: 'otro', calidad: { estado: 'reemplazado' } })
    expect(r.corridas).toHaveLength(3)
    expect(r.entradas[2]).toMatch(/\n,Escondido/)
    // sigue siendo el mismo tema (sockseek lo nombra sin artista): no aparece otro en la lista
    expect(r.tracks).toHaveLength(1)
  }, 120_000)

  it('un trucho al final de la lista también se reemplaza, y si nadie más lo tiene queda como "solo calidad falsa"', async () => {
    const r = await bajarContinua(path.join(dir, 'final'), 'buena', {
      ...buenos(['Uno', 'Dos']),
      Tres: [['ana', a('inflado.mp3')], ['beto', a('m320.mp3')]],
      Cuatro: [['caro', a('falso.flac')]],
    }, { jobs: 2, pausa: 50, lentitud, atasco })
    expect(r.porTitulo('Tres').calidad?.estado).toBe('reemplazado')
    expect(r.porTitulo('Cuatro').calidad?.estado).toBe('soloFalsa')
    expect(resumir(r.tracks)).toMatchObject({ bajados: 3, soloFalsa: 1, sinTerminar: 0 })
    // Cuatro pasó por las cuatro vueltas: la tercera, con la búsqueda a fondo de NAPIA; la última, el otro formato
    expect(r.corridas).toHaveLength(5)
    expect(r.corridas[3]).toEqual(expect.arrayContaining(A_FONDO))
    expect(r.corridas[4]).not.toEqual(expect.arrayContaining(A_FONDO))
    expect(r.entradas[4]).toMatch(/format=mp3/)
  }, 120_000)

  it('frenar no deja empezar ninguna corrida: lo que no arrancó queda cancelado', async () => {
    const r = await bajarContinua(path.join(dir, 'frenar'), 'buena', buenos(['Uno', 'Dos']), { lentitud, atasco, frenar: () => true })
    expect(r.corridas).toHaveLength(0)
    expect(r.tracks.map((t) => t.state)).toEqual(['cancelado', 'cancelado'])
  }, 120_000)
})
