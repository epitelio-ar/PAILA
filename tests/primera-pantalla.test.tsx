// La primera pantalla de PAILA (Wizard.tsx) solo dejaba elegir una carpeta o traer todo de otra compu: quien no tenía música, o quería
// solo NAPIA, no tenía por dónde seguir (el autor, 25/12). Y los textos para agregar otra carpeta mandaban a un lugar donde ya no está.
import fs from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { analyzeFolder } from '@paila/core/collections'
import { ponerIdioma } from '@paila/shared/idioma'
import { pideMusica } from '../apps/paila/ui/src/marco'
import Wizard from '../apps/paila/ui/src/Wizard'

vi.stubGlobal('document', { documentElement: { dataset: {} } }) // EstiloChooser mira ahí cuál está puesto
afterEach(() => ponerIdioma('es'))
const ver = (primera: boolean) => renderToStaticMarkup(<Wizard primera={primera} onDone={() => {}} />)

describe('la primera pantalla', () => {
  it('tiene salida para quien no tiene música y para quien solo quiere NAPIA', () => {
    const t = ver(true)
    for (const x of ['Elegir carpeta…', 'Todavía no tengo música', 'Abrir NAPIA', '¿Venís de otra compu?']) expect(t).toContain(x)
  })
  it('el botón principal va antes que elegir cómo se ve: en una notebook quedaba abajo, sin verse', () => {
    const t = ver(true)
    expect(t.indexOf('Elegir carpeta…')).toBeGreaterThan(0)
    expect(t.indexOf('Elegir carpeta…')).toBeLessThan(t.indexOf('¿Cómo querés que se vea?'))
  })
  it('agregando otra carpeta, con PAILA ya andando, no aparecen', () => {
    const t = ver(false)
    expect(t).toContain('Elegir carpeta…')
    expect(t).not.toMatch(/Todavía no tengo música|Abrir NAPIA/)
  })
  it('una carpeta que no se deja leer da un error que se entiende: no se toma por vacía', async () => {
    await expect(analyzeFolder(path.join(__dirname, 'no-existe-esta-carpeta'))).rejects.toThrow(/^No se pudo leer esa carpeta: (?!.*ENOENT)/)
  })
  it('sin ningún tema, la Bandeja se ve igual: por ahí entra el primero que baja NAPIA', () => {
    expect(pideMusica('inbox')).toBe(false)
    expect(pideMusica('sonido')).toBe(true)
  })
  it('ningún texto manda a agregar carpetas abajo a la izquierda: el «+» está abajo a la derecha', () => {
    const dir = path.join(__dirname, '..', 'apps', 'paila', 'ui', 'src')
    const malos = fs.readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f) && /otra carpeta \(abajo a la izquierda|another folder \(bottom left|«Tus discos», abajo/.test(fs.readFileSync(path.join(dir, f), 'utf8')))
    expect(malos).toEqual([])
  })
})
