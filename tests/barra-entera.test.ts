// La barra de avance llena su lugar: medía 140 puntos fijos, y en el aviso de versión nueva al 100 % quedaba por la mitad del cuadro (26/12/2026).
import fs from 'node:fs'
import { expect, test } from 'vitest'

const css = fs.readFileSync('packages/diseno/componentes.css', 'utf8')

test('la barra de avance ocupa todo el ancho de donde está', () => {
  expect(/^\.bar \{([^}]*)\}/m.exec(css)![1]).toContain('width: 100%')
})

test('no hay lugar de la app que la acorte por estar en un renglón (era la barra de estado, que ya no está): solo el muestrario', () => {
  expect(css).not.toMatch(/> \.bar \{ width: \d+px/)
  expect(fs.readFileSync('apps/paila/ui/src/styles/ventana.css', 'utf8')).toContain('.tira-detalle .bar { width: 100%; }')
})
