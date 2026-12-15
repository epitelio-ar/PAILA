// «Ver la grilla en grande» (ficha → Escuchando): el botón solo está si el tema tiene grilla, y al apretarlo se pide abrir ese tema en
// Escuchando, cargado en el primer golpe y en pausa; si ya suena, solo se abre Escuchando. Sin reloj ni pantalla.
import { afterEach, describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { oyenteVerGrilla, pedidoDeVerGrilla, verGrillaEnGrande, type VerGrilla } from '../apps/paila/ui/src/verGrilla'
import { BotonVerGrilla } from '../apps/paila/ui/src/grilla'

const g = globalThis as unknown as { window?: EventTarget }
afterEach(() => { delete g.window })

describe('Ver la grilla en grande', () => {
  it('el botón avisa con el tema y el primer golpe', () => {
    g.window = new EventTarget()
    const vistos: VerGrilla[] = []
    g.window.addEventListener('paila:ver-grilla', (e) => vistos.push((e as CustomEvent<VerGrilla>).detail))
    verGrillaEnGrande(42, 1.25)
    expect(vistos).toEqual([{ id: 42, desde: 1.25 }])
    expect(renderToStaticMarkup(<BotonVerGrilla id={42} desde={1.25} />)).toContain('Ver la grilla en grande')
  })
  it('pide cargar ese tema en pausa en el primer golpe; si ya suena, no toca la reproducción', () => {
    expect(pedidoDeVerGrilla({ id: 7, desde: 0.5 }, 3, [1, 7], 'Tu música', 99)).toMatchObject({ kind: 'play', id: 7, ids: [1, 7], desde: 0.5, pausado: true, at: 99 })
    expect(pedidoDeVerGrilla({ id: 7, desde: 0.5 }, 3, [1, 2], 'x', 1)?.ids).toEqual([7])
    expect(pedidoDeVerGrilla({ id: 7, desde: 0.5 }, 7, [7], 'x', 1)).toBeNull()
  })
  it('App: el aviso carga el tema y abre Escuchando', () => {
    g.window = new EventTarget()
    const pedidos: unknown[] = [], paginas: string[] = []
    g.window.addEventListener('paila:ver-grilla', oyenteVerGrilla(() => ({ suena: null, ids: [5], label: 'x', pedir: (r) => pedidos.push(r), ir: (p) => paginas.push(p) })))
    verGrillaEnGrande(5, 2)
    expect(pedidos).toMatchObject([{ id: 5, desde: 2, pausado: true }])
    expect(paginas).toEqual(['escuchando'])
  })
})
