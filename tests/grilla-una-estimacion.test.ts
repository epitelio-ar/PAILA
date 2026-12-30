// Analizar la grilla desde cualquier lado (AnalizarGrilla.tsx, D248): se pide un solo plan, si no hay nada para hacer se dice, si son más
// de 20 minutos se pregunta y, con otra tanda en marcha, no arranca ni se muestra otro tiempo (el autor, 24/10: «dicen números distintos
// en la misma página»).
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ponerIdioma } from '@paila/shared/idioma'
import type { GridPlan, JobState } from '@paila/shared/types'
import { boton, cerrar, dibujar, respirar } from './pantalla-viva'

const v = vi.hoisted(() => ({ job: null as unknown, avisos: [] as string[] }))
vi.mock('../apps/paila/ui/src/jobs', async (orig) => ({ ...(await orig<Record<string, unknown>>()), useJob: () => v.job }))
vi.mock('../packages/diseno/src/Ventana', () => ({ Ventana: (p: { children: unknown }) => p.children })) // sin ventana no hay foco para mover
vi.mock('../apps/paila/ui/src/toast', async (orig) => ({ ...(await orig<Record<string, unknown>>()), toast: (t: string) => { v.avisos.push(t) }, avisarError: (e: Error) => { v.avisos.push(e.message) } }))
import PreguntaGrilla, { analizarGrilla, tardanza } from '../apps/paila/ui/src/AnalizarGrilla'
import { createElement } from 'react'

const dj = fs.readFileSync(path.join(__dirname, '..', 'apps/paila/electron/ipc/dj.ts'), 'utf8')
let plan: GridPlan, corridas: unknown[][], pedidos: unknown[][]
const pregunta = () => dibujar(createElement(PreguntaGrilla))
beforeEach(() => {
  ponerIdioma('es'); cerrar(); v.job = null; v.avisos = []; corridas = []; pedidos = []
  plan = { tracks: 4, already: 1, seconds: 30, engine: 'gpu' }
  vi.stubGlobal('window', { paila: { gridPlan: async (...a: unknown[]) => { pedidos.push(a); return plan }, gridRun: async (...a: unknown[]) => { corridas.push(a) } } })
})

describe('analizar la grilla desde donde estés', () => {
  it('unos pocos: arranca sin preguntar, con los temas y su nombre', async () => {
    await pregunta()
    expect(await analizarGrilla({ ids: [1, 2, 3, 4], nombre: 'el disco Sirius' })).toBe(true)
    expect(corridas).toEqual([[{ ids: [1, 2, 3, 4], nombre: 'el disco Sirius' }, false, false]])
    expect(pedidos).toHaveLength(1)
  })
  it('más de 20 minutos: pregunta antes, y con «No» no arranca', async () => {
    plan = { tracks: 900, already: 0, seconds: 2 * 3600, engine: 'gpu' }
    await pregunta()
    let ok = analizarGrilla({ ids: [1], nombre: 'x' }); await respirar()
    expect(await pregunta()).toContain('Analizar la grilla de 900 temas')
    void boton(/^No$/)!.apretar()
    expect(await ok).toBe(false)
    expect(corridas).toEqual([])
    ok = analizarGrilla({ ids: [1], nombre: 'x' }); await respirar(); await pregunta()
    void boton(/Sí, analizar/)!.apretar()
    expect(await ok).toBe(true)
    expect(corridas).toHaveLength(1)
  })
  it('sin nada para hacer, dice por qué y no arranca', async () => {
    plan = { tracks: 3, already: 3, seconds: 0, engine: 'gpu' }
    expect(await analizarGrilla({ ids: [1, 2, 3], nombre: 'x' })).toBe(false)
    plan = { tracks: 0, already: 0, seconds: 0, engine: 'gpu' }
    expect(await analizarGrilla({ ids: [9], nombre: 'x' })).toBe(false)
    expect(v.avisos).toEqual(['Los 3 ya tienen grilla.', 'A ese tema no se le puede analizar la grilla: dura menos de 20 segundos o no se puede leer.'])
    expect(corridas).toEqual([])
  })
  it('con otra tanda en marcha no arranca ni calcula otro tiempo', async () => {
    v.job = { running: true } as JobState
    await pregunta()
    expect(await analizarGrilla({ ids: [1], nombre: 'x' })).toBe(false)
    expect(pedidos).toEqual([])
    expect(v.avisos).toHaveLength(1)
  })
  it('lo que tarda, corto', () => { expect([tardanza(30), tardanza(720), tardanza(9000)]).toEqual(['30 s', '12 min', '2,5 h']) })
  it('el título de la tanda dice qué lista, una sola vez', () => {
    // lo usa la barra del proceso y el renglón "espera a que termine" (core/oplock.ts)
    expect(dj).toMatch(/const label = T\.grilla\(nombreDeGrilla\(target, T\.musica, /)
    expect(dj).toMatch(/c\.jobs\.run\('grid', label, /)
  })
})

describe('el botón de la barra de lo elegido', () => {
  const src = (f: string) => fs.readFileSync(path.join(__dirname, '..', 'apps/paila/ui/src', f), 'utf8')
  it('es el mismo pedido en la barra, el clic derecho, el disco, la playlist y la pantalla Grilla', () => {
    for (const f of ['BarraTemas.tsx', 'MenuTema.tsx', 'PaginaDisco.tsx', 'PaginaPlaylist.tsx', 'GrillaPagina.tsx', 'temaAcciones.tsx']) {
      expect(src(f), f).toMatch(/analizarGrilla\(\{/)
      expect(src(f), f).not.toContain('gridRun(')
    }
  })
  it('la barra está en Temas, en una playlist (la misma tabla) y en un disco; solo con la Vista de DJ, y no si ya la tienen todos', () => {
    for (const f of ['Biblioteca.tsx', 'PaginaDisco.tsx']) expect(src(f), f).toContain('<BarraTemas elegidos={elegidos} />')
    expect(src('BarraTemas.tsx')).toContain('{djTools && faltan !== 0 && <Boton')
  })
})
