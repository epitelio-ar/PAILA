// Los bordes de «lo borrado para siempre no traba el deshacer» (D229, E192), los casos que la revisión del núcleo pidió sumar:
// lo que falta por OTRO motivo sigue siendo una falla (no pasa por «borrado»); un lugar ocupado no se pisa; una conversión vaciada no
// frena a un mover más viejo; deshacer, volver a aplicar y deshacer de nuevo; y lo que SIGUE trabado (el reemplazo doble con el archivo
// del medio vaciado). Con archivos de verdad y la carpeta comparada byte a byte. La tapa de carpeta: tests/deshacer-borrado-tapa.test.ts.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { H } from '@paila/core/history-text'
import { proponerPapelera } from '@paila/core/propuestas'
import { markPurged, purgeTrash, trashUsage } from '@paila/core/purge'
import { TEMAS, armar, ffmpeg, foto, sin, tono, type Bib, type Tema } from './deshacer-borrado-base'

/** Arma la carpeta, corre el caso y limpia. */
async function con(o: Parameters<typeof armar>[0], caso: (b: Bib) => Promise<void>) {
  const b = await armar(o)
  try { await caso(b) } finally { b.cerrar() }
}
const DOS_COPIAS: [string, string][] = [['Descargas/uno.mp3', 'Descargas/uno (1).mp3'], ['Descargas/dos.mp3', 'Descargas/dos (1).mp3']]
/** Dónde quedó en la papelera el archivo que estaba en esa ruta. */
const enLaPapelera = (b: Bib, nombre: string) => (b.lib.db.prepare('SELECT trash_rel AS t FROM trash_log WHERE orig_rel LIKE ?').get(`%${nombre}`) as { t: string }).t
/** Como «Vaciar» sobre un solo archivo: se borra de verdad y PAILA lo anota como borrado para siempre. */
const vaciarUno = (b: Bib, trashRel: string) => { fs.unlinkSync(b.M(trashRel)); markPurged(b.lib.db, b.rootId, [trashRel]) }

describe('lo que falta por OTRO motivo no pasa por «se borró para siempre»', () => {
  it('dos a la papelera: uno se vació de verdad y al otro lo sacaron a mano → cuenta 1 borrado (no 2), el otro es una FALLA y el Aplicar no figura deshecho', () => con({ copias: DOS_COPIAS }, async (b) => {
    const original = foto(b.M())
    proponerPapelera(b.lib.db, [{ id: b.id('uno (1).mp3'), kept: b.id('Descargas/uno.mp3') }, { id: b.id('dos (1).mp3'), kept: b.id('Descargas/dos.mp3') }], 'Duplicados')
    b.changes.stage([b.id('tres.mp3')], 'genre', 'Cumbia')
    const r = await b.aplicar()
    vaciarUno(b, enLaPapelera(b, 'uno (1).mp3'))
    fs.renameSync(b.M(enLaPapelera(b, 'dos (1).mp3')), path.join(b.dir, 'me-lo-lleve.mp3')) // alguien lo sacó a mano: PAILA no lo borró
    expect(b.entrada(r.tanda).borrados).toBe(1)
    expect(b.hist.puntos()[0].borrados).toBe(1)
    const u = await b.hist.undo('aplicar', r.tanda)
    expect(u.borrados).toBe(1)
    expect(u.failed).toHaveLength(1)
    expect(u.failed[0].error).toMatch(/ya no está en la papelera/)
    expect(b.entrada(r.tanda).undone).toBe(false) // falta uno que NO se borró para siempre: no puede figurar «Deshecho»
    expect(foto(b.M())).toEqual(sin(original, 'Descargas/uno (1).mp3', 'Descargas/dos (1).mp3'))
  }), 180_000)

  it('el archivo desapareció de la papelera a mano (nadie vació): no cuenta como borrado y deshacer da FALLA; vaciar después esa carpeta ya vacía tampoco lo vuelve «borrado»', () => con({}, async (b) => {
    proponerPapelera(b.lib.db, [{ id: b.id('uno (1).mp3'), kept: b.id('Descargas/uno.mp3') }], 'Duplicados')
    b.changes.stage([b.id('dos.mp3')], 'genre', 'Cumbia')
    const r = await b.aplicar()
    fs.unlinkSync(b.M(enLaPapelera(b, 'uno (1).mp3')))
    const antes = b.entrada(r.tanda)
    expect(antes.borrados).toBeUndefined()
    expect(antes.agotada).toBeUndefined()
    // vaciar la papelera entera ahora: en la carpeta de la tanda no hay nada, así que no se anota nada como borrado
    purgeTrash(b.lib.db, b.roots, trashUsage(b.lib.db, b.roots).folders.map((f) => f.key))
    expect(b.lib.db.prepare('SELECT COUNT(*) AS n FROM trash_log WHERE purged_at IS NOT NULL').get()).toEqual({ n: 0 })
    const u = await b.hist.undo('aplicar', r.tanda)
    expect(u.failed).toHaveLength(1)
    expect(u.borrados).toBeUndefined()
    expect(b.entrada(r.tanda).undone).toBe(false)
  }), 180_000)
})

describe('un archivo que vuelve a un lugar que ya ocupa otro', () => {
  it('no lo pisa: es una falla, el intruso queda intacto, el de PAILA sigue entero en la papelera y no se confunde con lo borrado', () => con({}, async (b) => {
    const original = foto(b.M())
    proponerPapelera(b.lib.db, [{ id: b.id('uno (1).mp3'), kept: b.id('Descargas/uno.mp3') }, { id: b.id('Otros/tres.mp3'), kept: null }], 'Prueba')
    b.changes.stage([b.id('dos.mp3')], 'genre', 'Cumbia')
    const r = await b.aplicar()
    const t3 = enLaPapelera(b, 'Otros/tres.mp3')
    vaciarUno(b, enLaPapelera(b, 'uno (1).mp3'))
    tono(b.M('Otros/tres.mp3'), { artist: 'Otro', title: 'Intruso' }, 1234) // otro archivo en el lugar original
    const intruso = foto(b.M()).archivos['Otros/tres.mp3']
    expect(intruso).not.toBe(original.archivos['Otros/tres.mp3'])
    const guardado = fs.readFileSync(b.M(t3))
    const u = await b.hist.undo('aplicar', r.tanda)
    expect(u.failed).toHaveLength(1)
    expect(u.failed[0].error).toMatch(/Ya hay otro archivo/)
    expect(u.borrados).toBe(1)
    expect(foto(b.M()).archivos['Otros/tres.mp3']).toBe(intruso) // no se pisó
    expect(fs.readFileSync(b.M(t3)).equals(guardado)).toBe(true) // el de PAILA sigue en la papelera, entero
    expect(b.entrada(r.tanda).undone).toBe(false)
  }), 180_000)
})

describe('tres Aplicar encadenados sobre el mismo tema, con un borrado en el medio y el nombre del borrado reusado', () => {
  it('«Volver» al primero deja todo igual menos el borrado; deshacer dos veces no hace nada; y volver a aplicar lo mismo y deshacerlo de nuevo, tampoco rompe nada', () => con({}, async (b) => {
    const original = foto(b.M())
    const queda = b.id('uno (1).mp3'), seVa = b.id('Descargas/uno.mp3'), dos = b.id('dos.mp3')
    b.changes.stage([queda], 'genre', 'Cumbia')
    const a1 = await b.aplicar()
    proponerPapelera(b.lib.db, [{ id: seVa, kept: queda }], 'Duplicados')
    b.changes.stage([dos], 'genre', 'Tango')
    const a2 = await b.aplicar(true) // «Borrar definitivo»
    b.changes.stage([queda], 'filename', 'uno') // el que queda toma el nombre del borrado, y se mueve
    b.mover()
    await b.aplicar()
    expect(fs.existsSync(b.M('Descargas'))).toBe(false)
    expect(b.hist.puntos().find((p) => p.tanda === a1.tanda)).toMatchObject({ canUndo: true, borrados: 1 })
    const u = await b.hist.volver(a1.tanda)
    expect(u.failed).toEqual([])
    expect(u.borrados).toBe(1)
    const vuelto = foto(b.M())
    expect(vuelto).toEqual(sin(original, 'Descargas/uno.mp3'))
    expect(b.hist.puntos()).toEqual([])
    // deshacer dos veces: se niega y no toca nada
    await expect(b.hist.volver(a1.tanda)).rejects.toThrow()
    await expect(b.hist.undo('aplicar', a2.tanda)).rejects.toThrow()
    expect(foto(b.M())).toEqual(vuelto)
    // volver a aplicar lo mismo, y deshacerlo otra vez
    b.changes.stage([queda], 'filename', 'uno')
    b.changes.stage([dos], 'genre', 'Tango')
    b.mover()
    const a4 = await b.aplicar()
    expect(fs.existsSync(b.M('Biblioteca/La Renga/1996 - Disco A/01 - Uno.mp3'))).toBe(true)
    const u4 = await b.hist.undo('aplicar', a4.tanda)
    expect(u4.failed).toEqual([])
    expect(u4.borrados).toBeUndefined() // este Aplicar no borró nada
    expect(foto(b.M())).toEqual(vuelto)
  }), 300_000)
})

describe('una conversión (WAV → FLAC) cuyo WAV se vació, con un mover más viejo del mismo tema', () => {
  const cuatro: Tema = ['Otros/cuatro.wav', { artist: 'Soda', title: 'Cuatro', album: 'Disco B', date: '1990', track: '4', genre: 'Rock' }, 900]
  it('«Volver» al mover pasa por encima de la conversión vaciada: el tema vuelve a su carpeta como FLAC, sin tocar, y lo demás queda idéntico', () => con({ temas: [...TEMAS, cuatro], copias: [] }, async (b) => {
    const original = foto(b.M())
    const id4 = b.id('cuatro.wav')
    b.mover()
    const a1 = await b.aplicar()
    const flac = path.join(b.dir, 'cuatro.flac')
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-i', b.M(b.dato(id4, 'rel_path')!), flac])
    await b.replacer.replace(id4, flac, { keepTags: true, keepCover: true, sameName: true })
    const relFlac = b.dato(id4, 'rel_path')!
    expect(relFlac).toMatch(/\.flac$/)
    expect(b.vaciar().failed).toEqual([])
    // la conversión quedó agotada (su WAV se borró para siempre): no se puede deshacer, y no frena
    const conv = b.hist.list().find((e) => e.kind === 'conversion' || e.kind === 'reemplazo')!
    expect(conv).toMatchObject({ canUndo: false, agotada: true, borrados: 1 })
    expect(b.hist.puntos().find((x) => x.tanda === a1.tanda)).toMatchObject({ canUndo: true, borrados: 1 })
    const sonido = foto(b.M()).archivos[relFlac]
    const u = await b.hist.volver(a1.tanda)
    expect(u.failed).toEqual([])
    expect(u.borrados).toBe(1)
    const f = foto(b.M())
    expect(b.dato(id4, 'rel_path')).toBe('Otros/cuatro.flac')
    expect(f.archivos['Otros/cuatro.flac']).toBe(sonido) // el FLAC, byte a byte
    expect(sin(f, 'Otros/cuatro.flac')).toEqual(sin(original, 'Otros/cuatro.wav'))
  }), 300_000)
})

// ASÍ ES HOY: D229 SIN CUBRIR (punto 2 de la revisión del núcleo; core/history-replace.ts, «se volvió a reemplazar después»). Un tema
// reemplazado dos veces, con el archivo del medio borrado para siempre: el segundo reemplazo queda agotada (bien), pero el primero
// sigue pidiendo «deshacé primero ese reemplazo», que ya es imposible. Eso traba para siempre al Aplicar viejo que tocó ese tema y a
// «Volver» de ahí para atrás. No daña nada. Cuando se arregle, este test se da vuelta: tiene que poder volver el MP3 original.
describe('un reemplazo vuelto a reemplazar, con el archivo del medio vaciado, hoy', () => {
  it('sigue trabado: ni el primer reemplazo, ni el Aplicar de antes, ni «Volver» se pueden deshacer; nada se toca', () => con({ copias: [] }, async (b) => {
    const tres = b.id('tres.mp3')
    b.changes.stage([tres], 'genre', 'Cumbia')
    const a0 = await b.aplicar()
    const f1 = path.join(b.dir, 'r1.flac'), f2 = path.join(b.dir, 'r2.flac')
    tono(f1, {}, 700)
    tono(f2, {}, 710)
    await b.replacer.replace(tres, f1, { keepTags: true, keepCover: true, sameName: true })
    await b.replacer.replace(tres, f2, { keepTags: true, keepCover: true, sameName: true })
    // se vacía SOLO la carpeta del segundo reemplazo: el archivo del medio se borra para siempre; el MP3 original sigue en la papelera
    const k2 = trashUsage(b.lib.db, b.roots).folders.filter((f) => /reemplazo-2_/.test(f.folder)).map((f) => f.key)
    expect(k2).toHaveLength(1)
    expect(purgeTrash(b.lib.db, b.roots, k2).failed).toEqual([])
    const antes = foto(b.M())
    const reemplazos = b.hist.list().filter((e) => e.kind === 'reemplazo') // del más nuevo al más viejo
    expect(reemplazos).toHaveLength(2)
    expect(reemplazos[0]).toMatchObject({ canUndo: false, agotada: true, borrados: 1 })
    expect(reemplazos[1]).toMatchObject({ canUndo: false, undone: false, whyNot: H.reemplazadoDespues })
    expect(reemplazos[1].agotada).toBeUndefined()
    expect(b.entrada(a0.tanda)).toMatchObject({ canUndo: false, undone: false })
    expect(b.entrada(a0.tanda).cadena?.map((c) => `${c.kind}:${c.id}`)).toEqual([`reemplazo:${reemplazos[1].id}`])
    expect(b.hist.puntos().find((p) => p.tanda === a0.tanda)).toMatchObject({ canUndo: false, borrados: 1 })
    await expect(b.hist.undo('reemplazo', reemplazos[1].id)).rejects.toThrow()
    await expect(b.hist.undo('aplicar', a0.tanda, { cadena: true })).rejects.toThrow()
    await expect(b.hist.volver(a0.tanda)).rejects.toThrow()
    expect(foto(b.M())).toEqual(antes)
    expect(b.dato(tres, 'genre')).toBe('Cumbia')
  }), 180_000)
})
