// NAPIA, Bajando (el autor, 16/12 con la 1.1.8): la píldora «Bajando» se cortaba («jando») y decía Bajando con el tema todavía
// esperando en la cola de quien lo tiene.
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { estadoDeTema, ESTADO } from '../apps/napia/ui/src/textos'

describe('las filas de Bajando', () => {
  it('con barra, botones y estado juntos, la píldora no cae en la columna del ícono (se medía a -12 px: «jando»)', () => {
    const css = fs.readFileSync('packages/diseno/componentes.css', 'utf8')
    const regla = /\.fila-estado \{[^}]*\}/.exec(css)?.[0] ?? ''
    expect(regla).toMatch(/grid-template-columns: 22px minmax\(0, 1fr\);/)
    expect(regla).toMatch(/grid-auto-flow: column/)
  })
  it('pedido pero sin un byte todavía: «En cola», sin barra; recién cuando llega algo, «Bajando» con su barra', () => {
    const cola = estadoDeTema({ state: 'bajando', bytes: 0, percent: 0 })
    expect([cola.label, cola.llegando, !!cola.sub]).toEqual(['En cola', false, true])
    const llega = estadoDeTema({ state: 'bajando', bytes: 1000, percent: 3 })
    expect([llega.label, llega.llegando]).toEqual([ESTADO.bajando.label, true])
    // los demás estados, como siempre
    for (const s of ['espera', 'buscando', 'bajado', 'yaEstaba', 'noEncontrado', 'fallo', 'cancelado'] as const) expect(estadoDeTema({ state: s, percent: null }).label).toBe(ESTADO[s].label)
  })
})
