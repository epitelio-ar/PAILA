// Deshacer por partes, los casos que encontró la prueba al azar (tests/deshacer-azar.test.ts), cada uno solo: lugares por los que un
// archivo pasa y ya no están libres, carpetas que quedaban vacías, y datos que la persona cambió entre dos tandas de PAILA.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { recover } from '@paila/core/recovery'
import { soloPaila } from '@paila/core/respaldos-camino'
import { readTags, writeTags } from '@paila/core/tagio'
import type { PedidoDeshacer, TipoDeCambio } from '@paila/shared/types'
import { armar, ffmpeg, foto, type Bib, type Foto } from './deshacer-borrado-base'

let b: Bib, original: Foto
beforeEach(async () => { b = await armar({ copias: [] }); original = foto(b.M()) })
afterEach(() => b.cerrar())

const de = (id: number, tipo?: TipoDeCambio, kind: 'aplicar' | 'organizar' = 'aplicar'): PedidoDeshacer => ({ tanda: { kind, id }, ...(tipo ? { tipo } : {}) })
const plan = (p: PedidoDeshacer) => b.hist.partes.plan(p)
const deshacer = (p: PedidoDeshacer) => b.hist.partes.deshacer(p, plan(p).firma)
const genero = (rel: string) => (readTags(b.M(rel), { exact: true }) as Record<string, string | null>).genre
const nombre = async (id: number, n: string) => { b.changes.stage([id], 'filename', n); return (await b.aplicar()).tanda }
const genre = async (id: number, g: string) => { b.changes.stage([id], 'genre', g); return (await b.aplicar()).tanda }
async function mudar(id: number, a: string) {
  await b.organizer.apply({ moves: [{ fileId: id, rootId: b.rootId, from: b.dato(id, 'rel_path')!, to: a }], alreadyOk: 0, skipped: [], extras: [], conflicts: 0, clashes: [] } as never)
  return (b.lib.db.prepare('SELECT MAX(batch_id) AS n FROM moves_log').get() as { n: number }).n
}
const imagen = (color: string) => { const f = path.join(b.dir, `${color}.jpg`); execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=32x32`, '-frames:v', '1', f]); return JSON.stringify({ mime: 'image/jpeg', ref: b.changes.covers.put(fs.readFileSync(f)) }) }

describe('lugares', () => {
  it('si tiene que pasar por un lugar que ya volvió a ocupar otro tema, se dice antes y no se toca nada', async () => {
    const uno = b.id('uno.mp3'), dos = b.id('dos.mp3')
    const libre = await nombre(dos, 'libre'), t = await nombre(uno, 'dos')
    await mudar(uno, 'Lejos/otro.mp3')
    expect((await deshacer(de(libre))).failed).toEqual([]) // el lugar estaba libre: dos.mp3 vuelve
    const antes = foto(b.M()), p = plan(de(t, 'nombres'))
    expect(p).toMatchObject({ cambios: 0, noSePuede: [{ cambios: 1 }] })
    expect((await deshacer(de(t, 'nombres'))).cambios).toBe(0)
    expect(foto(b.M())).toEqual(antes)
  })
  it('un cover.jpg que se fue con su disco no ocupa el lugar de donde salió', async () => {
    const tres = b.id('tres.mp3')
    b.changes.stage([tres], 'folderCover', imagen('red')); await b.aplicar()
    b.mover(); const { tanda } = await b.aplicar()
    expect(fs.existsSync(b.M('Otros/cover.jpg'))).toBe(false)
    expect(plan(de(tanda))).toMatchObject({ noSePuede: [], tambien: [] })
    await b.hist.undo('aplicar', tanda); await b.hist.undo('aplicar', b.hist.list().find((e) => !e.undone && e.canUndo)!.id)
    expect(foto(b.M())).toEqual(original)
  })
  it('la carpeta que creó PAILA y volvió a poner otra tanda al deshacerse no queda ahí, vacía', async () => {
    const uno = b.id('uno.mp3'), a = await mudar(uno, 'Lejos/uno.mp3')
    b.mover(); const { tanda } = await b.aplicar()
    expect(fs.existsSync(b.M('Lejos'))).toBe(false)
    await deshacer(de(a, undefined, 'organizar'))
    for (const e of b.hist.list()) if (!e.undone && e.canUndo) await b.hist.undo(e.kind, e.id)
    expect(b.entrada(tanda).undone).toBe(true)
    expect(foto(b.M())).toEqual(original)
  })
  it('un corte antes de sacar la carpeta vacía: la saca al abrir', async () => {
    const uno = b.id('uno.mp3'), a = await mudar(uno, 'Lejos/uno.mp3')
    fs.renameSync(b.M('Lejos/uno.mp3'), b.M('Descargas/uno.mp3')) // como queda si se corta ahí
    b.lib.db.prepare("UPDATE files SET rel_path = 'Descargas/uno.mp3' WHERE id = ?").run(uno)
    b.lib.db.prepare('UPDATE moves_log SET undone_at = ? WHERE batch_id = ?').run(new Date().toISOString(), a)
    await recover(b.lib.db, { rootPath: b.rootPath, ffmpeg })
    expect(foto(b.M())).toEqual(original)
  })
  it('el temporal de una tapa que dejó un corte se va al volver a escribir ahí; un archivo parecido de la persona, no', async () => {
    fs.writeFileSync(b.M('Otros/.cover.jpg.paila-04b19e'), 'a medias'); fs.writeFileSync(b.M('Otros/.cover.jpg.paila-mia'), 'de la persona')
    b.changes.stage([b.id('tres.mp3')], 'folderCover', imagen('red')); await b.aplicar()
    expect(fs.readdirSync(b.M('Otros')).sort()).toEqual(['.cover.jpg.paila-mia', 'cover.jpg', 'tres.mp3'])
  })
})

describe('lo que la persona cambió entre dos tandas de PAILA', () => {
  it('la tanda más vieja no se puede, y se dice antes', async () => {
    const uno = b.id('uno.mp3'), a = await genre(uno, 'A')
    writeTags(b.M('Descargas/uno.mp3'), { genre: 'Suyo' }); await b.lib.scan()
    const z = await genre(uno, 'B')
    expect(plan(de(a)).noSePuede).toMatchObject([{ motivo: 'suyo', cambios: 1 }])
    expect((await deshacer(de(z))).failed).toEqual([])
    expect(genero('Descargas/uno.mp3')).toBe('Suyo')
  })
  it('aunque PAILA haya vuelto a escribir lo mismo que antes, los respaldos no saltean lo de la persona', async () => {
    const uno = b.id('uno.mp3')
    await genre(uno, 'Cumbia'); b.changes.stage([uno], 'cover', imagen('red')); const tapa = (await b.aplicar()).tanda
    writeTags(b.M('Descargas/uno.mp3'), { genre: 'Suyo' }); await b.lib.scan()
    const z = await genre(uno, 'Cumbia')
    await deshacer(de(z)); expect(genero('Descargas/uno.mp3')).toBe('Suyo')
    await deshacer(de(tapa)); expect(genero('Descargas/uno.mp3')).toBe('Suyo')
  })
  it('de un archivo que no se deja leer, los respaldos solo sirven si nadie más lo cambió en el medio', () => {
    const paso = (vieja: string, nueva: string) => ({ vieja, nueva, delta: '', pos: 0, tanda: 1, at: '', esta: true })
    expect(soloPaila({ pasos: [paso('a', 'b'), paso('b', 'c'), paso('c', 'b')], escritos: [] })).toBe(true)
    expect(soloPaila({ pasos: [paso('a', 'b'), paso('suyo', 'b')], escritos: [] })).toBe(false)
  })
  it('si cambió otro dato y PAILA escribe antes de escanear, la lista muestra ya lo de la persona', async () => {
    const uno = b.id('uno.mp3'), z = await genre(uno, 'Cumbia')
    writeTags(b.M('Descargas/uno.mp3'), { title: 'Suyo' })
    await deshacer(de(z))
    expect([b.dato(uno, 'title'), b.dato(uno, 'genre')]).toEqual(['Suyo', 'Rock'])
    writeTags(b.M('Descargas/uno.mp3'), { title: 'Suyo 2' })
    await genre(uno, 'Tango')
    expect([b.dato(uno, 'title'), b.dato(uno, 'genre')]).toEqual(['Suyo 2', 'Tango'])
  })
})
