// Tests de cuándo NAPIA cambia el sockseek de una lista por otro con los reintentos primero (core/sockseek/relevo.ts), de la
// entrada de cada corrida (core/sockseek/entrada.ts: una lista con un CSV por reintento y sus vetados) y de sacar del índice lo
// que se vuelve a pedir. La lista entera, con el sockseek de mentira: napia-continua.test.ts.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { ATASCO, FORMAS, sinAvance } from '@paila/core/sockseek/relevo'
import { escribirEntrada, lineaLista, olvidarEnIndice } from '@paila/core/sockseek/entrada'
import { ESPERAS, Reanudar, esDeConexion } from '@paila/core/sockseek/reanudar'
import type { TrackProgress, TrackState } from '@paila/shared/napia'

const tema = (title: string, state: TrackState, extra: Partial<TrackProgress> = {}): TrackProgress => ({ artist: 'A', title, state, percent: null, detail: null, path: null, format: null, ...extra })

describe('cuándo se relanza: solo si nada avanza', () => {
  const a = tema('a', 'bajando'), b = tema('b', 'bajando'), c = tema('c', 'espera'), d = tema('d', 'buscando')

  it('de fábrica: 2 minutos sin avance; las vueltas, en orden', () => {
    expect(ATASCO.espera).toBe(120_000)
    // «otro formato» (el MP3 primero) va última: en las vueltas, los MP3 fueron truchos la mitad de las veces (13/12)
    expect(FORMAS).toEqual(['otrosUsuarios', 'soloTitulo', 'aFondo', 'otroFormato'])
  })

  it('si todo lo que queda es malo o espera lugar, nada avanza', () => {
    expect(sinAvance([a, b], [a, b])).toBe(true)
    expect(sinAvance([a, c], [a])).toBe(true)
    expect(sinAvance([c], [])).toBe(true)
  })

  it('con uno solo bajando bien o buscando, avanza: un trucho o una lenta no relanzan nada', () => {
    expect(sinAvance([a, b], [a])).toBe(false)
    expect(sinAvance([a, d], [a])).toBe(false)
    // sin nada en marcha no es atasco: la corrida termina sola
    expect(sinAvance([], [])).toBe(false)
  })
})

describe('la entrada de cada corrida', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-entrada-'))
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('un renglón por CSV; los reintentos primero, cada uno con sus vetados', () => {
    const lista = escribirEntrada(dir, 'Mi lista', [{ artist: 'Callejeros', title: 'Rebelde, agitador y revolucionario' }], [{ fila: { artist: 'Dillom', title: 'Piso 13', album: 'Post Mortem', duration: 200 }, vetados: ['ana', 'beto'] }])
    const lineas = fs.readFileSync(lista, 'utf8').trim().split(/\r?\n/)
    expect(lineas).toHaveLength(2)
    expect(lineas[0]).toMatch(/^".*\/Mi lista - reintento 1\.csv"\s+"banned-users=ana,beto"$/)
    expect(lineas[1]).toMatch(/^".*\/Mi lista\.csv"$/)
    // la coma del título no rompe nada: va en un CSV
    expect(fs.readFileSync(path.join(dir, 'Mi lista.csv'), 'utf8')).toContain('"Rebelde, agitador y revolucionario"')
    expect(fs.readFileSync(path.join(dir, 'Mi lista - reintento 1.csv'), 'utf8')).toContain('Dillom,Piso 13,Post Mortem,200')
    // la corrida siguiente sin reintentos no arrastra los viejos
    escribirEntrada(dir, 'Mi lista', [{ artist: 'X', title: 'Y' }], [])
    expect(fs.existsSync(path.join(dir, 'Mi lista - reintento 1.csv'))).toBe(false)
  })

  it('las vueltas: otro formato como condición preferida del renglón, y solo el título con el CSV sin artista', () => {
    const lista = escribirEntrada(dir, 'Otra', [], [
      { fila: { artist: 'Ana', title: 'Uno' }, vetados: [], pref: 'format=mp3' },
      { fila: { artist: 'Beto', title: 'Dos' }, vetados: ['caro'], soloTitulo: true },
    ])
    const lineas = fs.readFileSync(lista, 'utf8').trim().split(/\r?\n/)
    expect(lineas[0]).toMatch(/reintento 1\.csv"\s+""\s+"format=mp3"$/)
    expect(lineas[1]).toMatch(/reintento 2\.csv"\s+"banned-users=caro"$/)
    expect(fs.readFileSync(path.join(dir, 'Otra - reintento 2.csv'), 'utf8')).toMatch(/\n,Dos/)
  })

  it('un usuario con coma, punto y coma o comillas no se puede vetar en una condición: queda afuera', () => {
    expect(lineaLista('C:\\x\\a.csv', ['ana', 'mal,nombre', 'otro;mas', 'con"comillas'])).toBe('"C:/x/a.csv"    "banned-users=ana"')
    expect(lineaLista('a.csv', ['a,b'])).toBe('"a.csv"')
  })

  it('lo que se vuelve a pedir sale del índice (sockseek saltea lo "bajado" aunque el archivo ya no esté)', () => {
    const f = path.join(dir, 'indice.csv')
    fs.writeFileSync(f, 'filepath,artist,album,title,length,tracktype,state,failurereason\nC:/x.mp3,A,,Uno,-1,0,1,0\nC:/y.mp3,A,,Dos,-1,0,1,0\n')
    expect(olvidarEnIndice(f, [{ artist: 'a', title: 'uno' }])).toBe(1)
    expect(fs.readFileSync(f, 'utf8')).not.toContain('Uno')
    expect(fs.readFileSync(f, 'utf8')).toContain('Dos')
    expect(olvidarEnIndice(path.join(dir, 'no-existe.csv'), [{ artist: 'A', title: 'Uno' }])).toBe(0)
  })
})

describe('una cola frenada por la conexión sigue sola', () => {
  it('a los 1, 2, 5, 10 minutos y después cada 30; lo que no es de conexión no se reintenta', async () => {
    expect(ESPERAS).toEqual([60_000, 120_000, 300_000, 600_000, 1_800_000])
    expect(['caido', 'login', 'noConecta', 'routerTrabado'].every((k) => esDeConexion(k as never))).toBe(true)
    // "te echaron": la misma cuenta está abierta en otro lado; probar sola echaría al otro programa
    expect(esDeConexion('echado')).toBe(false)
    expect(esDeConexion('claveMal')).toBe(false)
    const r = new Reanudar([10, 20, 30])
    let veces = 0
    expect(r.tras('caido', () => veces++)).toBe(10)
    await new Promise((ok) => setTimeout(ok, 40))
    expect(veces).toBe(1)
    expect(r.tras('login', () => veces++)).toBe(20)
    expect(r.tras('login', () => veces++)).toBe(30) // reprograma (no dos esperas a la vez)
    expect(r.tras('login', () => veces++)).toBe(30)
    r.cancelar()
    expect(r.esperando).toBe(false)
    await new Promise((ok) => setTimeout(ok, 60))
    expect(veces).toBe(1)
    // una lista que terminó bien vuelve a cero
    expect(r.tras(null, () => {})).toBeNull()
    expect(r.tras('caido', () => {})).toBe(10)
    r.cancelar()
  })
})
