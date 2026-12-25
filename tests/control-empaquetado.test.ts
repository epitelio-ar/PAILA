// El control del armado (scripts/control-empaquetado.cjs, "afterPack" de electron-builder): un instalador al que le falta un
// paquete que pide otro de adentro no se arma. Pasó en la prueba en la PC del 14/12: un armado con node_modules de enlaces dejó
// afuera iconv-lite (lo pide node-taglib-sharp) y la PAILA instalada no arrancaba.
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const { faltantes, paquetesDe, recursosDe } = createRequire(import.meta.url)('../scripts/control-empaquetado.cjs') as {
  faltantes: (archivos: string[], leer: (r: string) => unknown) => { falta: string; pide: string }[]
  paquetesDe: (archivos: string[]) => string[]
  recursosDe: (salida: string) => string
}

/** Un asar de mentira: la lista de archivos (como la da @electron/asar en Windows) y sus package.json. */
function asar(pjs: Record<string, object>) {
  const archivos = Object.keys(pjs).map((r) => '\\' + r.split('/').join('\\'))
  return { archivos: [...archivos, '\\node_modules\\a\\dist\\package.json', '\\out\\main\\index.js'], leer: (r: string) => (pjs as Record<string, unknown>)[r] ?? null }
}

describe('el control del armado', () => {
  it('ve los paquetes de adentro (también los de un grupo y los anidados), no los package.json de sus subcarpetas', () => {
    const { archivos } = asar({ 'package.json': {}, 'node_modules/a/package.json': {}, 'node_modules/@x/b/package.json': {}, 'node_modules/a/node_modules/c/package.json': {} })
    expect(paquetesDe(archivos).sort()).toEqual(['node_modules/@x/b', 'node_modules/a', 'node_modules/a/node_modules/c'])
  })

  it('con todo adentro no dice nada; lo anidado y lo de arriba cuentan como Node los busca', () => {
    const { archivos, leer } = asar({
      'package.json': { dependencies: { 'node-taglib-sharp': '^6' } },
      'node_modules/node-taglib-sharp/package.json': { dependencies: { 'iconv-lite': '^0.6', uuid: '^8' } },
      'node_modules/node-taglib-sharp/node_modules/uuid/package.json': {},
      'node_modules/iconv-lite/package.json': { dependencies: { 'safer-buffer': '*' }, optionalDependencies: {} },
      'node_modules/safer-buffer/package.json': {},
    })
    expect(faltantes(archivos, leer)).toEqual([])
  })

  it('si falta uno que pide otro de adentro (iconv-lite, 14/12), dice cuál y quién lo pide', () => {
    const { archivos, leer } = asar({
      'package.json': { dependencies: { 'node-taglib-sharp': '^6', 'ffmpeg-static': '5' } },
      'node_modules/node-taglib-sharp/package.json': { dependencies: { 'iconv-lite': '^0.6' } },
    })
    expect(faltantes(archivos, leer)).toEqual([{ falta: 'ffmpeg-static', pide: 'la app' }, { falta: 'iconv-lite', pide: 'node-taglib-sharp' }])
  })

  it('las opcionales no cuentan', () => {
    const { archivos, leer } = asar({ 'package.json': {}, 'node_modules/a/package.json': { dependencies: { fsevents: '*' }, optionalDependencies: { fsevents: '*' } } })
    expect(faltantes(archivos, leer)).toEqual([])
  })

  it('mira también en Mac, adentro del .app (hasta el 25/12 no lo encontraba y no revisaba nada)', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-control-'))
    try {
      expect(recursosDe(d)).toBe(path.join(d, 'resources'))
      fs.mkdirSync(path.join(d, 'PAILA.app'))
      expect(recursosDe(d)).toBe(path.join(d, 'PAILA.app', 'Contents', 'Resources'))
    } finally { fs.rmSync(d, { recursive: true, force: true }) }
  })

  it('está enganchado al armado de PAILA', () => {
    const pj = createRequire(import.meta.url)('../apps/paila/package.json') as { build: { afterPack?: string } }
    expect(pj.build.afterPack).toBe('../../scripts/control-empaquetado.cjs')
  })
})
