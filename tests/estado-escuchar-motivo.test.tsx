// «Ver cuáles» del renglón «Análisis» (apps/paila/ui/src/Estado.escuchar.tsx): el motivo de lo que no se pudo escuchar se lee entero.
// En una notebook (1366×768) iba en el mismo renglón que el nombre, que es de una sola línea con puntos suspensivos, y quedaba en
// «· se qu…»: el título decía «al lado, por qué» y el porqué no se veía. Ahora va en su propio renglón, que sí dobla.
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ponerIdioma } from '@paila/shared/idioma'
import CualesEscuchar from '../apps/paila/ui/src/Estado.escuchar'

ponerIdioma('es')
afterAll(() => ponerIdioma('es'))
const MOTIVO = 'se quedó sin memoria (pasa con archivos muy largos)'
const s = { de: 2, otros: [], faltan: 1, noSePudo: 1, filasFaltan: [{ ids: [1], texto: 'Uno - Tema', detalle: 'Carpeta/Disco' }], filasNoSePudo: [{ ids: [2], texto: 'Dos - Otro tema de nombre bastante largo', detalle: MOTIVO }] }

describe('el motivo de lo que no se pudo escuchar', () => {
  it('no va adentro del renglón que se corta con puntos suspensivos, sino en el suyo', () => {
    const html = renderToStaticMarkup(<CualesEscuchar s={s} />)
    const cortados = [...html.matchAll(/<span class="estado-cual"[^>]*>(.*?)<\/span>(?=<\/li>|<span class="[^"]*estado-motivo)/g)].map((m) => m[1])
    expect(html).toContain(MOTIVO)
    expect(cortados.join('')).not.toContain(MOTIVO)
    expect(html).toMatch(new RegExp(`<span class="[^"]*estado-motivo[^"]*">${MOTIVO.replace(/[()]/g, '\\$&')}</span>`))
  })
  it('ese renglón dobla en vez de cortarse (la hoja de estilos)', () => {
    const css = fs.readFileSync(path.join(__dirname, '../apps/paila/ui/src/styles/marco.css'), 'utf8')
    const regla = /\.estado-motivo\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(regla).toMatch(/white-space:\s*normal/)
    expect(regla).toMatch(/flex-basis:\s*100%/)
  })
})
