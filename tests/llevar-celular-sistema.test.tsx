// Llevar → Celular según el sistema (apps/paila/ui/src/CarryPhone.tsx): copiarle por cable a un Android es solo de Windows
// (core/mtp.ts). En Mac no se ofrece ni queda un texto que mande a esa opción; en Windows está como siempre. El sistema se decide al
// cargar los módulos, así que cada caso los carga de nuevo. Se arma el HTML sin ventana.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

const deVerdad = process.platform
const poner = (p: string) => Object.defineProperty(process, 'platform', { value: p })
afterEach(() => { poner(deVerdad); vi.resetModules() })

async function pantalla(sistema: string, idioma: 'es' | 'en') {
  poner(sistema); vi.resetModules()
  ;(await import('@paila/shared/idioma')).ponerIdioma(idioma)
  const { default: CarryPhone } = await import('../apps/paila/ui/src/CarryPhone')
  return renderToStaticMarkup(<CarryPhone lists={[]} selection={[]} todos={3} />).replace(/&quot;/g, '"').replace(/&#x27;/g, "'")
}

describe('el celular por cable', () => {
  it('en Mac no se ofrece ni se nombra; la carpeta, sí', async () => {
    for (const [i, carpeta] of [['es', 'Elegir'], ['en', 'Pick']] as const) {
      const t = await pantalla('darwin', i)
      expect(t).not.toMatch(/por cable|cable/i)
      expect(t).toContain(carpeta)
      expect(t).toMatch(i === 'es' ? /PAILA no le copia directo/ : /PAILA can't copy straight/)
    }
  })
  it('en Windows está igual que siempre: las dos opciones y la ayuda que manda ahí', async () => {
    const t = await pantalla('win32', 'es')
    expect(t).toContain('Al celular conectado por cable')
    expect(t).toContain('A una carpeta de la compu')
    expect(t).toContain('directo por cable o a una carpeta de la compu')
    expect(t).toContain('lo más fácil es "Al celular conectado por cable", acá arriba')
  })
})
