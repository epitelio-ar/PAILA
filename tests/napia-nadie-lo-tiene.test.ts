// «Nadie lo tiene» solo si la búsqueda llegó entera (14/12/2026). El autor vio «Nadie lo tiene compartido» en 5 temas y
// desconfió. Repetidas las búsquedas (docs/pruebas/napia-nadie-lo-tiene-2026-12-14.md), esos 5 de verdad no estaban; pero
// apareció la clase de error: un tema quedaba en «nadie lo tiene» aunque la búsqueda no hubiera servido. Cada causa, sin red:
// - sockseek 3.1.0-napia.10 dice SearchIncomplete (volvió vacía mientras se perdían respuestas o sin conexión) → «No se pudo
//   buscar ahora», y la lista lo vuelve a buscar (continua.ts, rebuscar);
// - lo tienen en otra calidad (NoMatchingResults, antes llegaba como NoSearchResults) → «lo tienen, pero no en esa calidad»;
// - se cortó la conexión con Soulseek, Soulseek pidió esperar o el router está trabado mientras buscaba → lo mismo;
// - lo que no se pudo buscar no va a la búsqueda a fondo ni a la marca «No está en Soulseek» de PAILA (solo va `noEncontrado`).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { LENTITUD, escalar } from '@paila/core/sockseek/lentitud'
import { Progress } from '@paila/core/sockseek/progress'
import { NO_SE_PUDO_BUSCAR, noSePudoBuscar } from '@paila/core/sockseek/busqueda-valida'
import { otraVuelta, sinConexion } from '@paila/core/sockseek/otra-vuelta'
import { frenaLaTanda } from '@paila/core/sockseek/tanda'
import { rutasTrabajo } from '@paila/core/sockseek/carpetas'
import { hacerAudios } from './fixtures/napia-lista'
import { bajarContinua } from './fixtures/napia-continua'

const ev = (type: string, data: Record<string, unknown>) => JSON.stringify({ type, data })
const fin = (title: string, failureReason: string) => ev('track_state', { artist: 'A', title, lifecycleState: 'Terminal', terminalOutcome: 'Failed', failureReason })

describe('cómo termina un tema que no aparece', () => {
  it('SearchIncomplete (sockseek napia.10) es «No se pudo buscar ahora», no «nadie lo tiene»', () => {
    const p = new Progress([{ artist: 'A', title: 'Uno' }])
    p.stdout(ev('search_start', { artist: 'A', title: 'Uno' }))
    p.stdout(fin('Uno', 'SearchIncomplete'))
    expect(p.tracks[0]).toMatchObject({ state: 'fallo', motivo: NO_SE_PUDO_BUSCAR })
    expect(p.tracks[0].detail).toMatch(/No se pudo buscar ahora|Couldn't search right now/)
    expect(noSePudoBuscar(p.tracks[0])).toBe(true)
  })

  it('lo tienen en otra calidad (NoMatchingResults) no es «nadie lo tiene»', () => {
    const p = new Progress([{ artist: 'Les Elgart', title: 'Marcando El Compas' }])
    p.stdout(ev('track_state', { artist: 'Les Elgart', title: 'Marcando El Compas', lifecycleState: 'Terminal', terminalOutcome: 'Failed', failureReason: 'NoMatchingResults' }))
    expect(p.tracks[0]).toMatchObject({ state: 'noEncontrado', motivo: 'NoMatchingResults' })
    expect(p.tracks[0].detail).toMatch(/Lo tienen|Someone has it/)
  })

  it('una búsqueda que llegó entera y volvió vacía sí es «nadie lo tiene»', () => {
    const p = new Progress([{ artist: 'A', title: 'Uno' }])
    p.stdout(ev('search_start', { artist: 'A', title: 'Uno' }))
    p.stderr('[007] Some peer timed out')
    p.stdout(fin('Uno', 'NoSearchResults'))
    expect(p.tracks[0]).toMatchObject({ state: 'noEncontrado', motivo: 'NoSearchResults' })
  })

  it.each([
    ['se cortó la conexión con Soulseek', '[error] [cli] Kicked from server'],
    ['el servidor de Soulseek no contesta', '[error] Failed to connect to server.slsknet.org: timed out'],
    ['no pudo entrar a Soulseek', '[error] Login failed'],
    ['Soulseek pide esperar entre búsquedas (el cupo)', '[warn] Waiting for search slot: too many searches'],
  ])('%s mientras buscaba: lo que volvió vacío es «No se pudo buscar ahora»', (_, linea) => {
    const p = new Progress([{ artist: 'A', title: 'Buscando' }, { artist: 'A', title: 'Después' }])
    p.stdout(ev('search_start', { artist: 'A', title: 'Buscando' }))
    p.stderr(linea)
    expect(p.problem).not.toBeNull()
    p.stdout(fin('Buscando', 'NoSearchResults'))
    // el que empezó a buscar después, con la conexión de vuelta, sí cuenta
    p.stdout(ev('search_start', { artist: 'A', title: 'Después' }))
    p.stdout(fin('Después', 'NoSearchResults'))
    expect(p.tracks.map((t) => [t.state, t.motivo])).toEqual([['fallo', NO_SE_PUDO_BUSCAR], ['noEncontrado', 'NoSearchResults']])
  })

  it('el router trabado (lo ve NAPIA, no sockseek): lo que se estaba buscando es dudoso', () => {
    const p = new Progress([{ artist: 'A', title: 'Uno' }])
    p.stdout(ev('search_start', { artist: 'A', title: 'Uno' }))
    p.busquedaDudosa()
    p.stdout(fin('Uno', 'NoSearchResults'))
    expect(p.tracks[0]).toMatchObject({ state: 'fallo', motivo: NO_SE_PUDO_BUSCAR })
  })

  it('lo que no se pudo buscar no va a la búsqueda a fondo; la lista que terminó sin conexión usa el mismo motivo', () => {
    const t = (title: string, state: 'noEncontrado' | 'fallo', motivo: string) => ({ artist: 'A', title, state, motivo, percent: null, detail: null, path: null, format: null })
    const tracks = [t('Uno', 'fallo', NO_SE_PUDO_BUSCAR), t('Dos', 'noEncontrado', 'NoSearchResults'), t('Tres', 'noEncontrado', 'NoMatchingResults')]
    expect(otraVuelta(tracks, []).map((x) => x.title)).toEqual(['Dos'])
    expect(sinConexion(tracks, 'echado')).toBe(1)
    expect(tracks.map((x) => x.motivo)).toEqual([NO_SE_PUDO_BUSCAR, NO_SE_PUDO_BUSCAR, 'NoMatchingResults'])
  })
})

let dir: string
let a: (n: string) => string
const lentitud = escalar(LENTITUD, 0.02)
const atasco = { espera: 60_000 }
const rebuscar = { espera: 200, veces: 2 }

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-nadie-'))
  a = hacerAudios(dir)
}, 120_000)
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

/** Cuántas veces la búsqueda falla así (FALSO_INCOMPLETA) */
const veces = (base: string, n: number) => { fs.mkdirSync(base, { recursive: true }); const f = path.join(base, 'incompleta.txt'); fs.writeFileSync(f, String(n)); return { FALSO_INCOMPLETA: f } }

describe('la lista vuelve a buscar lo que no se pudo buscar', () => {
  it('una búsqueda incompleta se repite después de una espera, y llega', async () => {
    const base = path.join(dir, 'incompleta')
    const r = await bajarContinua(base, 'buena', { 'Tema Incompleta': [['zoe', a('m320.mp3')]], Otro: [['zoe', a('m320.mp3')]] }, { lentitud, atasco, rebuscar, env: veces(base, 1) })
    expect(r.tracks.map((t) => t.state)).toEqual(['bajado', 'bajado'])
    expect(r.corridas).toHaveLength(2)
    // la segunda corrida lleva solo el que no se pudo buscar
    expect(r.entradas[1]).toMatch(/Tema Incompleta/)
    expect(r.entradas[1]).not.toMatch(/Otro/)
    expect(r.lista.log.join('\n')).toMatch(/no se pudo buscar bien|couldn't be searched properly/)
  }, 120_000)

  it('si sigue sin poder buscarse, queda «se vuelve a buscar la próxima vez», nunca «nadie lo tiene»', async () => {
    const base = path.join(dir, 'siempre')
    const r = await bajarContinua(base, 'buena', { 'Tema Incompleta': [['zoe', a('m320.mp3')]] }, { lentitud, atasco, rebuscar, env: veces(base, 99) })
    expect(r.corridas).toHaveLength(1 + rebuscar.veces)
    expect(r.tracks[0]).toMatchObject({ state: 'fallo', motivo: NO_SE_PUDO_BUSCAR })
    expect(r.tracks[0].detail).toMatch(/próxima vez|next time/)
  }, 120_000)

  it('la conexión cortada mientras buscaba: con la tanda frenada no se repite ahora, y queda para la próxima', async () => {
    const base = path.join(dir, 'cortada')
    const r = await bajarContinua(base, 'buena', { 'Tema Cortada': [] }, { lentitud, atasco, rebuscar, env: veces(base, 99), frenar: (p) => frenaLaTanda(p?.kind) })
    expect(r.lista.problem?.kind).toBe('echado')
    expect(r.corridas).toHaveLength(1)
    expect(r.tracks[0]).toMatchObject({ state: 'fallo', motivo: NO_SE_PUDO_BUSCAR })
    expect(r.tracks[0].detail).toMatch(/próxima vez|next time/)
  }, 120_000)

  it('sin conexión mientras buscaba (el router trabado): se busca de nuevo y recién ahí «nadie lo tiene» vale', async () => {
    const base = path.join(dir, 'router')
    const indice = rutasTrabajo(path.join(base, 'datos'), 'Lista').indice
    // sin conexión hasta que termina el primer tema (el índice de sockseek aparece)
    const r = await bajarContinua(base, 'buena', { 'Tema Inexistente': [] }, { lentitud, atasco, rebuscar, pausa: 800, sinConexion: () => !fs.existsSync(indice) })
    expect(r.corridas).toHaveLength(2)
    expect(r.tracks[0]).toMatchObject({ state: 'noEncontrado', motivo: 'NoSearchResults' })
  }, 120_000)
})
