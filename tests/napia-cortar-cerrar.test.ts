// NAPIA: qué queda guardado de la tanda si NAPIA se cierra justo mientras estás cortando una lista, entre una lista y otra, o cuando
// llega una nueva (core/sockseek/tanda.ts, `paraGuardar`, y tanda-guardada.ts). Lo mismo con el proceso entero: tests/napia-cierre-justo.test.ts.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NapiaList } from '@paila/shared/napia'
import { Tanda } from '../packages/core/sockseek/tanda'
import { TandaGuardada } from '../packages/core/sockseek/tanda-guardada'
import { crearSeguir } from '../apps/napia/electron/arranque'

vi.mock('electron', () => ({}))
let dir: string, f: string
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-cortar-')); f = path.join(dir, 'tanda.json') })
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }) })
const lista = (name: string) => ({ name, source: 'x', skipped: [], tracks: [{ artist: 'Virus', title: name, album: null, duration: null }] }) as unknown as NapiaList
/** «Una» bajando y «Dos» y «Tres» esperando, ya guardadas. */
function armar() {
  const t = new Tanda(), g = new TandaGuardada(f, t)
  g.retomar()
  for (const n of ['Una', 'Dos', 'Tres']) t.sumar(lista(n))
  t.empezar(t.items[0].id, 'x'); g.guardar()
  return { t, g }
}
/** Cómo vuelve al abrir NAPIA de nuevo: si sigue sola, y las listas en orden. */
const alAbrir = () => { const t = new Tanda(), sigue = new TandaGuardada(f, t).retomar(); return [sigue, t.items.map((i) => `${i.list.name}: ${i.estado}`).join(', '), t.frenada?.motivo ?? null] }
const resumen = { total: 1, bajados: 1, yaEstaban: 0, noEncontrados: 0, noSePudieron: 0, sinTerminar: 0, yaEnPaila: 0 } as never

it('cortás una lista y se cierra de golpe antes de que termine de cortar', () => {
  const { t, g } = armar()
  t.cortar(false); g.guardar()
  expect(alAbrir()).toEqual([false, 'Dos: espera, Tres: espera', 'Paraste la bajada.'])
})
it('la salteás: esa no vuelve y sigue la próxima', () => {
  const { t, g } = armar()
  t.cortar(true); g.guardar()
  expect(alAbrir()).toEqual([true, 'Dos: espera, Tres: espera', null])
})
it('si era la carpeta entera de un disco, no se pierde: espera (cortada, sin arrancar; salteada, última)', () => {
  const { t, g } = armar()
  t.cortar(false, true); g.guardar()
  expect(alAbrir()).toEqual([false, 'Una: espera, Dos: espera, Tres: espera', null])
  t.cortar(true, true); g.guardar()
  expect(alAbrir()).toEqual([true, 'Dos: espera, Tres: espera, Una: espera', null])
})
it('se cierra entre una lista y otra: la próxima arranca igual; y si no había nada en marcha, no', () => {
  const { t, g } = armar()
  t.terminar(t.items[0].id, { resumen, cortada: false }); g.guardar()
  expect(alAbrir()).toEqual([true, 'Dos: espera, Tres: espera', null])
  t.quieta(); g.guardar()
  expect(alAbrir()).toEqual([false, 'Dos: espera, Tres: espera', null])
})
it('cerrás la ventana mientras la estabas cortando: al reabrirla no revive; salteada, sigue la próxima', () => {
  const a = armar().t
  a.cortar(false); a.pausar('se cerró')
  a.terminar(a.items[0].id, { resumen, cortada: true })
  expect([a.pausada, a.frenada?.motivo]).toEqual([false, 'Paraste la bajada.'])
  const b = armar().t
  b.cortar(true); b.pausar('se cerró')
  b.terminar(b.items[0].id, { resumen, cortada: true, saltear: true })
  expect(b.pausada).toBe(true)
  b.seguir()
  expect([b.siguiente()?.list.name, b.items[0].estado]).toEqual(['Dos', 'cortada'])
})
it('cerrás la ventana entre una lista y otra: la próxima no arranca en la bandeja, y al reabrirla sigue', () => {
  const { t } = armar()
  t.terminar(t.items[0].id, { resumen, cortada: false }); t.pausar('se cerró')
  expect([t.siguiente(), t.pausada]).toEqual([null, true])
  t.seguir()
  expect(t.siguiente()?.list.name).toBe('Dos')
  // sin nada en marcha no hay nada que pausar: lo que espera no arranca solo al reabrir
  const q = new Tanda(); q.sumar(lista('Una')); q.pausar('se cerró')
  expect(q.frenada).toBeNull()
})
describe('arrancar la próxima (apps/napia/electron/arranque.ts)', () => {
  const seguir = (t: Tanda, cerrada: boolean) => {
    const bajan: string[] = []
    crearSeguir({ tanda: t, ocupada: () => false, cerrada: () => cerrada, leidos: () => true, disco: { pendiente: () => false, correr: async () => 'sigue' }, bajar: (it) => { bajan.push(it.list.name) }, soltar: () => {}, avisar: () => {} }).seguir()
    return bajan
  }
  it('cerrándose no arranca nada', () => {
    const t = new Tanda(); t.sumar(lista('Una'))
    expect([seguir(t, true), seguir(t, false)]).toEqual([[], ['Una']])
  })
  it('terminó la tanda: una lista que sumás después sin tocar «Bajar» no arranca sola al reabrir', () => {
    const { t, g } = armar()
    for (const it of [...t.items]) { t.empezar(it.id, 'x'); t.terminar(it.id, { resumen, cortada: false }) }
    seguir(t, false)
    t.sumar(lista('Nueva')); g.guardar()
    expect(alAbrir()).toEqual([false, 'Nueva: espera', null])
  })
})
it('cerrándose, una lista nueva se suma sin tocar lo demás, y otra con el mismo nombre queda con lo último que mandaste', () => {
  const { t, g } = armar()
  g.congelar(); t.frenada = { motivo: 'se cerró' }
  t.terminar(t.items[0].id, { resumen, cortada: true }); g.guardar()
  expect(alAbrir()).toEqual([true, 'Una: espera, Dos: espera, Tres: espera', null])
  t.sumar(lista('Nueva')); t.items[1].list = { ...lista('Dos'), source: 'y' }; g.guardar()
  expect(alAbrir()).toEqual([true, 'Una: espera, Dos: espera, Tres: espera, Nueva: espera', null])
  expect(JSON.parse(fs.readFileSync(f, 'utf8')).items.find((i: { list: NapiaList }) => i.list.name === 'Dos').list.source).toBe('y')
})
