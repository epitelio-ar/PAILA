// La trama de puntos va solo en el costado izquierdo de PAILA y de NAPIA; el resto es liso (el autor, 27/12, con el paso 1 y sus datos).
// Una sola regla la usa (packages/diseno/identidad.css): ninguna pantalla la pone ni la saca por su cuenta. Los puntos adentro de la cera del
// termómetro son un dibujo, no un fondo.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const archivos = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  if (['node_modules', 'out', 'dist', 'recursos', 'letras'].includes(e.name)) return []
  const f = `${dir}/${e.name}`
  return e.isDirectory() ? archivos(f) : /\.(css|tsx?|html)$/.test(e.name) ? [f] : []
})
const raiz = path.join(__dirname, '..')
const codigo = ['packages', 'apps/paila', 'apps/napia', 'galeria'].flatMap((d) => archivos(path.join(raiz, d).replaceAll('\\', '/')))
  .map((f) => ({ f: f.slice(raiz.length + 1), texto: fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '') }))
/** Cada regla con ese texto: el archivo y a qué se le aplica. */
const reglas = (que: RegExp) => codigo.flatMap(({ f, texto }) => texto.split('}').filter((r) => que.test(r)).map((r) => `${f} › ${r.split('{')[0].trim()}`))

describe('la trama de puntos', () => {
  it('la usa una sola regla: el costado de las dos apps', () => {
    expect(reglas(/var\(--trama\b/)).toEqual(['packages/diseno/identidad.css › [data-estilo="historieta"] :is(.side, .side-scroll), [data-app="napia"] .napia-barra'])
  })
  it('nadie dibuja otra a mano: puntos repetidos hay solo en su definición y en la cera del termómetro', () => {
    expect(reglas(/radial-gradient\(circle at [\d.]+px/).sort()).toEqual([
      'packages/diseno/historieta.css › [data-estilo="historieta"]',
      'packages/diseno/historieta.css › [data-estilo="historieta"] .t-tramo .t-lleno',
      'packages/diseno/historieta.css › [data-estilo="historieta"][data-cabina]',
      'packages/diseno/tokens.css › :root',
    ])
  })
})
