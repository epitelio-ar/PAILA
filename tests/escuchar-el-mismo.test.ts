// «Escuchar» cuando ese tema ya está puesto y en pausa: sigue sonando (antes no pasaba nada: apps/paila/ui/src/Player.tsx).
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { sonarElMismo } from '../apps/paila/ui/src/playerprefs'

const motor = () => ({ currentTime: 42, play: vi.fn(async () => {}) })
describe('escuchar el tema que ya está puesto', () => {
  it('en pausa, sigue donde estaba', () => {
    const m = motor(); sonarElMismo(m, {})
    expect([m.currentTime, m.play.mock.calls.length]).toEqual([42, 1])
  })
  it('con un lugar pedido va ahí; pedido en pausa, no arranca', () => {
    const m = motor(); sonarElMismo(m, { desde: 3, pausado: true })
    expect([m.currentTime, m.play.mock.calls.length]).toEqual([3, 0])
    expect(() => sonarElMismo(null, {})).not.toThrow()
  })
  it('el reproductor lo usa antes de armar la cola: el tema es el mismo y no se vuelve a cargar', () => {
    const p = fs.readFileSync(path.join(__dirname, '../apps/paila/ui/src/Player.tsx'), 'utf8')
    expect(p).toMatch(/if \(qRef\.current\.current === request\.id\) sonarElMismo\(motor\(\), request\)\s+setQ\(\(p\) => start/)
  })
})
