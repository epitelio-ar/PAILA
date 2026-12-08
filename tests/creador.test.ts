// El modo creador (core/creador.ts) y el registro de tropiezos (core/tropiezos.ts): con la clave se prende, sin ella no se crea
// ningún archivo, y los tropiezos se anotan solo con el modo prendido (el autor, 06/12: "solo para mí… una contraseña maestra").
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { apagarCreador, creadorActivo, esLaClave, huellaDe, prenderCreador } from '@paila/core/creador'
import { anotarTropiezo, leerTropiezos } from '@paila/core/tropiezos'

// una clave de prueba (la de verdad no está en el código: solo su huella)
const CLAVE = 'clave-de-prueba-123'
const HUELLA = huellaDe(CLAVE)

describe('modo creador', () => {
  it('cualquier otra clave no sirve (tampoco vacía), y la de verdad no está escrita en el código', () => {
    expect(esLaClave('')).toBe(false)
    expect(esLaClave('paila')).toBe(false)
    expect(esLaClave(CLAVE, HUELLA)).toBe(true)
    expect(esLaClave('  Clave-De-Prueba-123 ', HUELLA)).toBe(true) // sin importar mayúsculas ni espacios
    const src = fs.readFileSync(path.join(__dirname, '..', 'packages', 'core', 'creador.ts'), 'utf8')
    expect(src).not.toMatch(/clave\s*=\s*['"]/i)
  })

  it('con una clave mala no crea nada; con la buena se prende, y se apaga', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'creador-'))
    expect(prenderCreador(d, 'otra', HUELLA)).toBe(false)
    expect(fs.readdirSync(d)).toEqual([])
    expect(creadorActivo(d, HUELLA)).toBe(false)
    expect(prenderCreador(d, CLAVE, HUELLA)).toBe(true)
    expect(creadorActivo(d, HUELLA)).toBe(true)
    // si la clave del código cambia, hay que volver a escribirla
    expect(creadorActivo(d, huellaDe('otra-clave'))).toBe(false)
    apagarCreador(d)
    expect(creadorActivo(d, HUELLA)).toBe(false)
    fs.rmSync(d, { recursive: true, force: true })
  })

  it('los tropiezos se anotan solo con el modo prendido (con la clave del código)', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'tropiezos-'))
    expect(anotarTropiezo(d, { app: 'NAPIA', tipo: 'disco', detalle: { artista: 'Alma fuerte' } })).toBe(false)
    expect(fs.readdirSync(d)).toEqual([]) // a quien no es creador no le deja archivos
    // prendido "a mano", con la huella de verdad (sin conocer la clave)
    const real = fs.readFileSync(path.join(__dirname, '..', 'packages', 'core', 'creador.ts'), 'utf8').match(/HUELLA = '([0-9a-f]{64})'/)![1]
    fs.writeFileSync(path.join(d, 'creador.json'), JSON.stringify({ huella: real }))
    expect(anotarTropiezo(d, { app: 'NAPIA', tipo: 'disco', detalle: { artista: 'Alma fuerte', titulo: 'Mundo guanaco' } }, '1.0.5', new Date(2026, 11, 6, 10))).toBe(true)
    expect(anotarTropiezo(d, { app: 'PAILA', tipo: 'tarea', detalle: { tarea: 'Aplicar', problemas: [{ name: 'x.flac', error: 'no se pudo' }] } }, '1.0.5', new Date(2026, 11, 6, 11))).toBe(true)
    const t = leerTropiezos(d)
    expect(t.map((x) => `${x.app}:${x.tipo}:${x.version}`)).toEqual(['NAPIA:disco:1.0.5', 'PAILA:tarea:1.0.5'])
    expect(fs.readdirSync(path.join(d, 'tropiezos'))).toEqual(['2026-12-06.jsonl'])
    fs.rmSync(d, { recursive: true, force: true })
  })
})
