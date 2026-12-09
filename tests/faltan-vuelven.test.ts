// «Faltan o suenan mal»: lo marcado «llegó» cuyo archivo ya no está en ningún lado vuelve a faltar solo y queda anotado
// (core/faltan-vuelven.ts). Lo que sigue en la Bandeja, lo que pasó a tu Música y lo de un disco desconectado no se tocan.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { faltanQueVuelven, faltasQueVolvieron } from '@paila/core/faltan-vuelven'

let dir: string, lib: Library, M: string, B: string
const pedir = (title: string, arrived: string) => Number(lib.db.prepare("INSERT INTO wanted (artist, title, status, reason, arrived_path, added_at, updated_at) VALUES ('Callejeros', ?, 'llego', 'falta', ?, '2026-11-01T06:20:00Z', '2026-11-01T06:20:00Z')").run(title, arrived).lastInsertRowid)
const estado = (id: number) => lib.db.prepare('SELECT status, arrived_path AS p, note FROM wanted WHERE id = ?').get(id) as { status: string; p: string | null; note: string }

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-faltan-'))
  M = path.join(dir, 'Música'); B = path.join(dir, 'NAPIA')
  fs.mkdirSync(M, { recursive: true }); fs.mkdirSync(path.join(B, 'Lista'), { recursive: true })
  lib = new Library(path.join(dir, 'paila.db'), findFfprobe()!)
  await lib.addRoot(M, [])
})
afterAll(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('lo que llegó y ya no está vuelve a faltar', () => {
  it('sin rastro: vuelve a «pendiente», sin la ruta, con una nota, y queda anotado; lo que sigue en la Bandeja no', () => {
    const ido = pedir('Rocanroles sin destino', path.join(B, 'Lista', 'Callejeros - Rocanroles sin destino.flac'))
    fs.writeFileSync(path.join(B, 'Lista', 'Callejeros - Una nueva noche fría.flac'), 'x')
    const sigue = pedir('Una nueva noche fría', path.join(B, 'Lista', 'Callejeros - Una nueva noche fría.flac'))
    const o = { raices: lib.roots(), bandejas: [B] }
    const v = faltanQueVuelven(lib.db, o, new Date('2026-12-08T05:00:00Z'))
    expect(v.map((x) => x.wantedId)).toEqual([ido])
    expect(estado(ido)).toMatchObject({ status: 'pendiente', p: null })
    expect(estado(ido).note).toMatch(/vuelve a faltar/)
    expect(estado(sigue)).toMatchObject({ status: 'llego' })
    expect(faltasQueVolvieron(lib.db)).toEqual([expect.objectContaining({ wantedId: ido, title: 'Rocanroles sin destino', at: '2026-12-08T05:00:00.000Z' })])
    // la segunda pasada no repite nada
    expect(faltanQueVuelven(lib.db, o)).toEqual([])
  })

  it('con el disco desconectado no se toca nada', () => {
    const id = pedir('Prendido fuego', 'Q:\\NAPIA\\Lista\\Callejeros - Prendido fuego.flac')
    expect(faltanQueVuelven(lib.db, { raices: lib.roots(), existe: (p) => !p.startsWith('Q:') && fs.existsSync(p) })).toEqual([])
    expect(estado(id).status).toBe('llego')
  })
})
