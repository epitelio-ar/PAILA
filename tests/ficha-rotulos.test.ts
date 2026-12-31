// La ficha: la «Calidad real» no se corta con puntos suspensivos y, con los dos cortes cerca, el cartel de «se corta» no tapa al de «uno
// de verdad llega acá» (Detail.tsx, styles/marco.css). Que se lean se mira en las capturas; acá, que las reglas sigan puestas.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const leer = (...p: string[]) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8')
const marco = leer('apps', 'paila', 'ui', 'src', 'styles', 'marco.css'), ficha = leer('apps', 'paila', 'ui', 'src', 'Detail.tsx')
const regla = (sel: string) => marco.split('\n').find((l) => l.startsWith(`${sel} {`)) ?? ''

describe('la ficha de un tema', () => {
  it('los datos en grande pasan a dos renglones antes que cortarse', () => {
    expect(regla('.lecturas b')).not.toContain('ellipsis')
    expect(regla('.lecturas b')).not.toContain('nowrap')
    expect(regla('.lecturas b > span')).toContain('white-space: nowrap')
  })
  it('con «uno de verdad llega acá», el cartel del corte va debajo de su línea y del otro cartel', () => {
    expect(ficha).toContain("' bajo-ref'")
    expect(regla('.espectro-linea.bajo-ref span')).toContain('top: max(3px, calc(var(--rotulo) + 5px - var(--separa) * var(--alto)))')
    expect(regla('.espectro img')).toContain('height: var(--alto)')
    expect(regla('.ficha-grande .espectro')).toContain('--alto: 280px')
  })
})
