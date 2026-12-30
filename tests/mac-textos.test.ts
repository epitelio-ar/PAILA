// Los textos que en Mac nombran las cosas de la Mac (el Finder, la salida de la Mac) y no las de Windows: shared/teclas.ts.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { FRASES_MAC, textoSegunSistema } from '@paila/shared/teclas'
import { ponerIdioma } from '@paila/shared/idioma'
import { T as CELULAR } from '../apps/paila/ui/src/PendriveCelular.textos'

const FUERA = new Set(['node_modules', 'out', 'dist', 'recursos'])
const leer = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  if (e.isDirectory()) return FUERA.has(e.name) ? [] : leer(path.join(dir, e.name))
  return /\.tsx?$/.test(e.name) && e.name !== 'teclas.ts' ? [fs.readFileSync(path.join(dir, e.name), 'utf8')] : []
})

describe('los textos en Mac', () => {
  it('en Windows quedan igual; en Mac se cambia la frase entera y los atajos', () => {
    for (const [win] of FRASES_MAC) expect(textoSegunSistema(win, false)).toBe(win)
    expect(textoSegunSistema('Mostrar en el Explorador (Ctrl+E)', true)).toBe('Mostrar en el Finder (Cmd+E)')
    expect(textoSegunSistema('Show in File Explorer', true)).toBe('Show in Finder')
  })
  it('lo que en Mac es distinto de verdad: el Android por cable no se promete y los restos no son de Windows', () => {
    for (const [idioma, no, si] of [['es', /por cable|lo más fácil es/, /PAILA no le copia directo/], ['en', /cable|the easiest way/, /PAILA can't copy straight/]] as const) {
      ponerIdioma(idioma)
      expect(textoSegunSistema(CELULAR.como, true)).not.toMatch(no)
      expect(textoSegunSistema(CELULAR.androidT, true)).not.toMatch(no); expect(textoSegunSistema(CELULAR.androidT, true)).toMatch(si)
    }
    ponerIdioma('es')
    expect(textoSegunSistema('A la papelera (archivo que arma Windows solo)', true)).toBe('A la papelera (archivo que arma el sistema solo)')
  })
  it('no toca lo que habla de Windows a propósito ni el nombre de un tema', () => {
    for (const t of ['Pasar PAILA entero a otra compu, o de Windows a Mac', 'ahí había un signo que Windows no deja usar', 'El Explorador de Windows y algunos reproductores', 'Explorador - Windows (Remix)']) expect(textoSegunSistema(t, true)).toBe(t)
  })
  it('cada frase sigue estando en algún texto: si se reescribe, se cambia también acá', () => {
    const todo = [...leer('apps'), ...leer('packages')].join('\n').replaceAll("\\'", "'").replaceAll('\\\\', '\\').replaceAll('’', "'")
    expect(FRASES_MAC.map(([win]) => win).filter((win) => !todo.includes(win))).toEqual([])
  })
})
