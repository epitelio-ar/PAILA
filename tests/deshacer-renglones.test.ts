// Deshacer solo algunos renglones de una tanda de tags (core/changes-deshacer.ts) y que el archivo quede byte a byte como al principio
// cuando ya no queda nada hecho, aunque se haya deshecho en pedazos (core/respaldos-camino.ts). Con archivos de verdad.
import fs from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { readTags, writeTags } from '@paila/core/tagio'
import type { ChangeField } from '@paila/core/changes'
import { camino as elCamino, metas, type Paso } from '@paila/core/respaldos-camino'
import { armar, foto, type Bib } from './deshacer-borrado-base'

let b: Bib | null = null
afterEach(() => { b?.cerrar(); b = null })
const UNO = 'Descargas/uno.mp3'
const leer = () => readTags(b!.M(UNO), { exact: true }) as Record<string, string | null>
/** Aplica una tanda de datos de «uno.mp3» y devuelve su número. */
async function poner(cambios: Partial<Record<ChangeField, string>>) {
  for (const [k, v] of Object.entries(cambios)) b!.changes.stage([b!.id('uno.mp3')], k as ChangeField, v)
  return (await b!.changes.apply()).batchId!
}
const fila = (tanda: number, campo: string) => new Set([(b!.lib.db.prepare('SELECT id FROM journal WHERE batch_id = ? AND field = ?').get(tanda, campo) as { id: number }).id])

describe('deshacer algunos renglones de una tanda de tags', () => {
  it('vuelve solo ese dato, y al volver los otros el archivo queda idéntico', async () => {
    b = await armar({ copias: [] })
    const original = foto(b.M()), t = await poner({ title: 'Otro', genre: 'Cumbia', year: '2001' })
    expect(await b.changes.undo(t, fila(t, 'genre'))).toMatchObject({ applied: 1, failed: [] })
    expect(leer()).toMatchObject({ title: 'Otro', genre: 'Rock', year: '2001' })
    await b.changes.undo(t, fila(t, 'year'))
    expect(leer()).toMatchObject({ title: 'Otro', genre: 'Rock', year: '1996' })
    const r = await b.changes.undo(t)
    expect([r.failed, r.parecidos]).toEqual([[], undefined])
    expect(foto(b.M())).toEqual(original)
  })
  it('con dos tandas, de a pedazos y salteado', async () => {
    b = await armar({ copias: [] })
    const original = foto(b.M()), t1 = await poner({ title: 'A', genre: 'B' }), t2 = await poner({ artist: 'C', album: 'D' })
    await b.changes.undo(t1, fila(t1, 'title')); await b.changes.undo(t2, fila(t2, 'album'))
    expect(leer()).toMatchObject({ title: 'Uno', genre: 'B', artist: 'C', album: 'Disco A' })
    await b.changes.undo(t1); expect(leer()).toMatchObject({ genre: 'Rock', artist: 'C' })
    await b.changes.undo(t2)
    expect(foto(b.M())).toEqual(original)
  })
  it('volver una tanda no se lleva puesto lo que quedó hecho de otra', async () => {
    b = await armar({ copias: [] })
    const t1 = await poner({ title: 'A', genre: 'B' }), t2 = await poner({ artist: 'C' })
    await b.changes.undo(t2)
    const solo1 = foto(b.M())
    const t3 = await poner({ artist: 'E' })
    await b.changes.undo(t1, fila(t1, 'genre'))
    await b.changes.undo(t3)
    expect(leer()).toMatchObject({ title: 'A', genre: 'Rock', artist: 'La Renga' })
    expect(foto(b.M())).not.toEqual(solo1) // antes de la tanda 3 todavía estaba el género nuevo: a eso no se vuelve
  })
  it('si falta un respaldo, vuelven los datos y se dice que no quedó igual', async () => {
    b = await armar({ copias: [] })
    const t = await poner({ title: 'Otro' })
    for (const x of b.lib.db.prepare('SELECT dir FROM backups').all() as { dir: string }[]) fs.rmSync(x.dir, { recursive: true })
    expect(await b.changes.undo(t)).toMatchObject({ applied: 1, failed: [], parecidos: 1 })
    expect(leer().title).toBe('Uno')
  })
  it('si la persona cambió otra cosa en el medio, no la pisa rearmando', async () => {
    b = await armar({ copias: [] })
    const t1 = await poner({ title: 'A' })
    writeTags(b.M(UNO), { genre: 'Suyo' }); await b.lib.scan()
    const t2 = await poner({ artist: 'C' })
    await b.changes.undo(t2); expect((await b.changes.undo(t1)).parecidos).toBe(1)
    expect(leer()).toMatchObject({ title: 'Uno', artist: 'La Renga', genre: 'Suyo' })
  })
})

describe('el camino de los respaldos', () => {
  const p = (nueva: string, vieja: string, tanda: number | null, at = '1', esta = true): Paso => ({ nueva, vieja, delta: '', pos: 0, tanda, at, esta })
  it('pasa por los de deshacer, prefiere el corto y no usa el que falta', () => {
    const camino = (x: Parameters<typeof elCamino>[0], de: string, a: string[]) => elCamino(x, de, a, (r) => r.esta) // sin archivos: que estén sanos se mira en deshacer-revision.test.ts
    const ps = [p('b', 'a', 1), p('c', 'b', 2), p('d', 'c', null)]
    expect(camino(ps, 'd', ['a'])!.map((x) => x.nueva)).toEqual(['d', 'c', 'b'])
    expect(camino([...ps, p('d', 'b', null)], 'd', ['a'])!.map((x) => x.nueva)).toEqual(['d', 'b'])
    expect(camino([p('b', 'a', 1), p('c', 'b', 2, '1', false)], 'c', ['a'])).toBeNull()
    expect(camino(ps, 'a', ['a'])).toBeNull()
    expect(camino([p('a', 'b', 1), p('b', 'a', 2)], 'a', ['z'])).toBeNull() // un círculo no lo cuelga
  })
  it('las metas: antes de una tanda, solo si de ahí en adelante no queda nada y lo de antes estaba igual', () => {
    const pasos = [p('b', 'a', 1, '2'), p('c', 'b', 2, '4')], e = (id: number, tanda: number, deshecho: string | null = null) => ({ id, tanda, deshecho })
    expect(metas({ pasos, escritos: [e(1, 1), e(2, 2)] }, new Set([1, 2]))).toEqual(['a', 'b'].slice(0, 1))
    expect(metas({ pasos, escritos: [e(1, 1), e(2, 2)] }, new Set([2]))).toEqual(['b'])
    expect(metas({ pasos, escritos: [e(1, 1), e(2, 2)] }, new Set([1]))).toEqual([])
    expect(metas({ pasos, escritos: [e(1, 1, '3'), e(2, 2)] }, new Set([2]))).toEqual(['a', 'b'])
    expect(metas({ pasos, escritos: [e(1, 1, '5'), e(2, 2)] }, new Set([2]))).toEqual(['a'])
  })
})
