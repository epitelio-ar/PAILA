// «¿Hay otro archivo en el destino?» se contesta en un solo lugar: mismaEntrada (core/safefs.ts), que mira el archivo y no solo el nombre.
// Comparar las rutas en minúsculas pisaba un archivo en un disco que distingue mayúsculas, y en HFS+ o exFAT no dejaba cambiar las de
// un nombre con acentos (E2, 26/12).
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const archivos = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? archivos(path.join(d, e.name)) : e.name.endsWith('.ts') ? [path.join(d, e.name)] : [])

describe('el destino ocupado se mira en un solo lugar', () => {
  it('nadie decide si puede pisar comparando las rutas en minúsculas', () => {
    const malos = archivos(path.resolve('packages/core')).filter((f) => fs.readFileSync(f, 'utf8').split('\n').some((r) => /existsSync\(.*(!==|===).*toLowerCase\(\)\)/.test(r)))
    expect(malos.map((f) => path.basename(f))).toEqual([])
  })
})
