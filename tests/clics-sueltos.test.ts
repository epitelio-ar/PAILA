// «Clics en cosas que no son botones» (M28, ui/src/clicsSueltos.ts): con el modo creador, se anota un clic en algo con la manito
// que no es un control, o insistir sobre lo mismo; no los controles, ni un doble clic para elegir texto. El tipo va al registro
// de tropiezos (core/tropiezos.ts) y el proceso principal corta lo que llega de la pantalla.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { juzgarClic } from '../apps/paila/ui/src/clicsSueltos'

const base = { esControl: false, manito: false, mismoQueAntes: false, desdeAntes: Infinity }
describe('clics sueltos', () => {
  it('un control nunca se anota', () => {
    expect(juzgarClic({ ...base, esControl: true, manito: true })).toBeNull()
    expect(juzgarClic({ ...base, esControl: true, mismoQueAntes: true, desdeAntes: 800 })).toBeNull()
  })
  it('con la manito y sin ser control: parece', () => {
    expect(juzgarClic({ ...base, manito: true })).toBe('parece')
  })
  it('insistir sobre lo mismo sí; un doble clic o un clic suelto, no', () => {
    expect(juzgarClic({ ...base, mismoQueAntes: true, desdeAntes: 800 })).toBe('insiste')
    expect(juzgarClic({ ...base, mismoQueAntes: true, desdeAntes: 200 })).toBeNull()
    expect(juzgarClic({ ...base, mismoQueAntes: true, desdeAntes: 5000 })).toBeNull()
    expect(juzgarClic(base)).toBeNull()
  })
  it('va al registro de tropiezos, solo con el modo creador y con textos cortados', () => {
    const raiz = path.join(__dirname, '..')
    expect(fs.readFileSync(path.join(raiz, 'packages/core/tropiezos.ts'), 'utf8')).toContain("'clicSuelto'")
    const creador = fs.readFileSync(path.join(raiz, 'apps/paila/electron/creador.ts'), 'utf8')
    expect(creador).toMatch(/creador:clicSuelto[\s\S]*corto\(x\?\.elemento, 120\)/)
    expect(fs.readFileSync(path.join(raiz, 'apps/paila/ui/src/App.tsx'), 'utf8')).toMatch(/creadorActivo\(\)\.then\(\(on\) => \{ if \(on && vivo\) parar = mirarClicsSueltos/)
  })
})
