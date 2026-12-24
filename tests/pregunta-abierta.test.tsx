// La pregunta de un botón que confirma antes (apps/paila/ui/src/Confirmar.tsx, ConfirmarBoton), ABIERTA, como se ve después de
// apretarlo: si deshacer deja archivos que no vuelven, ahí mismo dice cuántos (E192, D229). Los demás tests miran que cada pantalla
// le pase la cuenta y que la cuenta esté bien; este mira que la pregunta la muestre (revisión de la junta, N6). Sin ventana: lo que
// el botón recuerda (si está abierto) se pone a mano.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ponerIdioma } from '@paila/shared/idioma'

const visto = vi.hoisted(() => ({ celdas: [] as unknown[], i: 0 }))
vi.mock('react', async (orig) => {
  const R = await orig<typeof import('react')>()
  const useState = (inicial: unknown) => { const k = visto.i++; if (!(k in visto.celdas)) visto.celdas[k] = inicial; return [visto.celdas[k], () => {}] }
  return { ...R, useState }
})
const { ConfirmarBoton } = await import('../apps/paila/ui/src/Confirmar')

afterEach(() => ponerIdioma('es'))
type Props = Parameters<typeof ConfirmarBoton>[0]
/** El botón dibujado: `abierto`, con la pregunta a la vista (lo primero que recuerda es si está abierto; lo segundo, lo escrito). */
function dibujar(abierto: boolean, p: Partial<Props>) {
  visto.celdas = [abierto, '']; visto.i = 0
  const html = renderToStaticMarkup(<ConfirmarBoton deshacer="atras" pregunta="¿Deshacer este Aplicar?" onSi={() => {}} {...p}>Deshacer</ConfirmarBoton>)
  return html.replace(/<[^>]+>/g, ' ').replaceAll('&#x27;', "'").replace(/\s+/g, ' ').trim()
}

describe('la pregunta abierta de un botón que confirma', () => {
  it('con archivos que no vuelven, lo dice con su cuenta, y no promete que «cada archivo vuelve a como estaba»', () => {
    const una = dibujar(true, { noVuelven: 1 }), varias = dibujar(true, { noVuelven: 1200 })
    expect(una).toContain('¿Deshacer este Aplicar?')
    expect(una).toContain('1 archivo no vuelve : se borró para siempre. Lo demás vuelve a como estaba.')
    expect(varias).toContain('1.200 archivos no vuelven : se borraron para siempre.')
    const sin = dibujar(true, {})
    expect(sin).not.toMatch(/no vuelve/)
    // sin nada borrado dice lo de siempre; con algo borrado esa frase sola sería mentira y no va
    const deSiempre = sin.replace('¿Deshacer este Aplicar?', '').replace(/Sí, hacerlo.*$/, '').trim()
    expect(deSiempre.length).toBeGreaterThan(10)
    expect(una).not.toContain(deSiempre)
    expect(dibujar(true, { noVuelven: 0 })).toBe(sin)
  })

  it('cerrado es solo el botón: la cuenta se ve al abrir la pregunta', () => {
    expect(dibujar(false, { noVuelven: 3 })).toBe('Deshacer')
  })

  it('en inglés, igual', () => {
    ponerIdioma('en')
    expect(dibujar(true, { noVuelven: 2 })).toContain("2 files won't come back : they were deleted for good.")
  })
})
