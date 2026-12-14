// Cada copia del proyecto usa sus propios paquetes: en una copia de trabajo sin node_modules, Node encontraba los de la
// carpeta principal y los tests probaban otro código (11/12). scripts/enlaces-paquetes.mjs crea los enlaces que faltan.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { asegurarEnlaces } from '../scripts/enlaces-paquetes.mjs'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-enlaces-'))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('enlaces a los paquetes de la propia copia', () => {
  it('crea los que faltan, arregla el que apunta a otra copia y no toca una carpeta de verdad', () => {
    for (const p of ['core', 'shared', 'diseno']) fs.mkdirSync(path.join(dir, 'packages', p), { recursive: true })
    const otra = path.join(dir, 'otra-copia'); fs.mkdirSync(otra)
    fs.mkdirSync(path.join(dir, 'node_modules', '@paila'), { recursive: true })
    fs.symlinkSync(otra, path.join(dir, 'node_modules', '@paila', 'shared'), 'junction')
    fs.mkdirSync(path.join(dir, 'node_modules', '@paila', 'diseno'))
    expect(asegurarEnlaces(dir).sort()).toEqual(['core', 'shared'])
    for (const p of ['core', 'shared']) expect(fs.realpathSync(path.join(dir, 'node_modules', '@paila', p))).toBe(fs.realpathSync(path.join(dir, 'packages', p)))
    expect(fs.lstatSync(path.join(dir, 'node_modules', '@paila', 'diseno')).isSymbolicLink()).toBe(false)
    expect(asegurarEnlaces(dir)).toEqual([]) // la segunda vez no hay nada que hacer
  })
  it('esta copia ya usa los suyos', () => {
    const raiz = path.resolve(__dirname, '..')
    expect(fs.realpathSync(path.join(raiz, 'node_modules', '@paila', 'core'))).toBe(fs.realpathSync(path.join(raiz, 'packages', 'core')))
  })
})
