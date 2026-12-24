// Lo borrado para siempre no traba el deshacer (D229, E192; core/history-cadena.ts, core/history.ts): con «Borrar definitivo» al aplicar
// o con la papelera vaciada después, se deshace todo lo demás y se dice, antes y después, cuántos archivos no vuelven. No es una
// falla: no corta la cadena ni traba «Volver a como estaba». Con archivos de verdad, y la carpeta comparada byte a byte: tiene que
// quedar idéntica a la original, menos lo borrado. Un Aplicar que solo borró sigue sin poder deshacerse (no hay nada que traer).
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { proponerPapelera } from '@paila/core/propuestas'
import { proponerLimpieza } from '@paila/core/propuestas-rutas'
import { markPurged } from '@paila/core/purge'
import { TEMAS, armar, foto, sin, tono, type Bib, type Tema } from './deshacer-borrado-base'

const repetido = (b: Bib, cual = 'uno') => proponerPapelera(b.lib.db, [{ id: b.id(`${cual} (1).mp3`), kept: b.id(`Descargas/${cual}.mp3`) }], 'Duplicados')
/** Arma la carpeta, corre el caso y limpia. */
async function con(o: Parameters<typeof armar>[0], caso: (b: Bib) => Promise<void>) {
  const b = await armar(o)
  try { await caso(b) } finally { b.cerrar() }
}
const NO_VUELVE = '1 archivo se borró para siempre: ese no vuelve'
const NO_VOLVIO = '1 archivo no volvió: se borró para siempre'

describe('un Aplicar con algo borrado para siempre: se deshace lo demás', () => {
  for (const alAplicar of [true, false]) {
    it(`${alAplicar ? '«Borrar definitivo» al aplicar' : 'Vaciar la papelera después'}: el género vuelve, el borrado no, y se dice antes y después`, () => con({}, async (b) => {
      const original = foto(b.M())
      const dos = b.id('dos.mp3')
      repetido(b)
      b.changes.stage([dos], 'genre', 'Cumbia')
      const r = await b.aplicar(alAplicar)
      if (!alAplicar) expect(b.vaciar().failed).toEqual([])
      expect(b.enPapelera()).toBe(0)
      const aplicado = foto(b.M())
      expect(aplicado.archivos['Descargas/uno (1).mp3']).toBeUndefined()
      expect(aplicado.archivos['Descargas/dos.mp3']).not.toBe(original.archivos['Descargas/dos.mp3'])
      // antes de deshacer: se puede, y dice cuántos no vuelven (en la entrada y en el punto de «Volver»)
      const antes = b.entrada(r.tanda)
      expect(antes).toMatchObject({ canUndo: true, undone: false, whyNot: null, borrados: 1, note: NO_VUELVE })
      expect(b.hist.puntos()).toMatchObject([{ tanda: r.tanda, canUndo: true, whyNot: null, borrados: 1 }])
      const u = await b.hist.undo('aplicar', r.tanda)
      expect(u).toMatchObject({ done: 1, failed: [], borrados: 1 })
      expect(b.dato(dos, 'genre')).toBe('Rock')
      expect(foto(b.M())).toEqual(sin(original, 'Descargas/uno (1).mp3'))
      // después: figura deshecho, con lo que no volvió
      expect(b.entrada(r.tanda)).toMatchObject({ undone: true, canUndo: false, borrados: 1, note: NO_VOLVIO })
      expect(b.hist.puntos()).toEqual([])
    }), 120_000)
  }

  it('basura de Espacio con «Borrar definitivo», más un género: el género vuelve y la carpeta que quedó vacía también', () => con({ copias: [], sueltos: [['Restos/basura.tmp', 'temporal']] }, async (b) => {
    const original = foto(b.M())
    const dos = b.id('dos.mp3')
    proponerLimpieza(b.lib.db, [{ rootId: b.rootId, rel: 'Restos/basura.tmp' }], b.rootPath, (it) => b.space.controlar(it))
    b.changes.stage([dos], 'genre', 'Cumbia')
    const r = await b.aplicar(true)
    expect(fs.existsSync(b.M('Restos'))).toBe(false) // quedó vacía y se sacó, en la misma tanda
    expect(b.entrada(r.tanda)).toMatchObject({ canUndo: true, borrados: 1, note: NO_VUELVE })
    expect(await b.hist.undo('aplicar', r.tanda)).toMatchObject({ failed: [], borrados: 1 })
    expect(foto(b.M())).toEqual(sin(original, 'Restos/basura.tmp'))
    expect(b.entrada(r.tanda)).toMatchObject({ undone: true, borrados: 1 })
  }), 120_000)

  it('borrado a medias (2 a la papelera, 1 borrado): vuelve el que está, el otro se cuenta aparte y no es una falla; queda deshecho', () => con({ copias: [['Descargas/uno.mp3', 'Descargas/uno (1).mp3'], ['Descargas/dos.mp3', 'Descargas/dos (1).mp3']] }, async (b) => {
    const original = foto(b.M())
    proponerPapelera(b.lib.db, [{ id: b.id('uno (1).mp3'), kept: b.id('Descargas/uno.mp3') }, { id: b.id('dos (1).mp3'), kept: b.id('Descargas/dos.mp3') }], 'Duplicados')
    b.changes.stage([b.id('tres.mp3')], 'genre', 'Cumbia')
    const r = await b.aplicar()
    // lo que hace Vaciar con cada archivo: lo borra y lo anota (core/purge.ts). Acá, con uno solo de los dos
    const fila = b.lib.db.prepare("SELECT trash_rel AS t FROM trash_log WHERE orig_rel LIKE '%uno (1).mp3'").get() as { t: string }
    fs.unlinkSync(b.M(fila.t))
    markPurged(b.lib.db, b.rootId, [fila.t])
    expect(b.entrada(r.tanda)).toMatchObject({ canUndo: true, borrados: 1, note: NO_VUELVE })
    const u = await b.hist.undo('aplicar', r.tanda)
    expect(u).toMatchObject({ done: 2, failed: [], borrados: 1 })
    expect(foto(b.M())).toEqual(sin(original, 'Descargas/uno (1).mp3'))
    expect(b.entrada(r.tanda)).toMatchObject({ undone: true, canUndo: false, borrados: 1, note: NO_VOLVIO })
    expect(b.enPapelera()).toBe(0)
  }), 120_000)

  it('el enredado: el que queda toma el nombre del borrado, se mueve y se sacan carpetas vacías; deshacer deja todo igual menos el borrado', () => con({}, async (b) => {
    const original = foto(b.M())
    const queda = b.id('uno (1).mp3'), seVa = b.id('Descargas/uno.mp3')
    proponerPapelera(b.lib.db, [{ id: seVa, kept: queda }], 'Duplicados')
    b.changes.stage([queda], 'filename', 'uno')
    b.changes.stage([b.id('dos.mp3')], 'genre', 'Cumbia')
    b.mover()
    const r = await b.aplicar(true)
    expect(fs.existsSync(b.M('Descargas'))).toBe(false)
    expect(fs.existsSync(b.M('Biblioteca/La Renga/1996 - Disco A/01 - Uno.mp3'))).toBe(true)
    expect(b.entrada(r.tanda)).toMatchObject({ canUndo: true, borrados: 1 })
    const u = await b.hist.undo('aplicar', r.tanda)
    expect(u.failed).toEqual([])
    expect(u.borrados).toBe(1)
    // «uno (1).mp3» vuelve a llamarse así y el lugar de «uno.mp3» queda libre: nada lo pisa ni queda una carpeta de más
    expect(foto(b.M())).toEqual(sin(original, 'Descargas/uno.mp3'))
    expect(b.entrada(r.tanda)).toMatchObject({ undone: true, borrados: 1 })
  }), 180_000)

  it('un Aplicar que SOLO borró: sigue sin poder deshacerse (no hay nada que traer), no es un punto de «Volver» y no toca nada', () => con({}, async (b) => {
    repetido(b)
    const r = await b.aplicar(true)
    const asi = foto(b.M())
    const e = b.entrada(r.tanda)
    expect(e).toMatchObject({ canUndo: false, undone: false, agotada: true, borrados: 1 })
    expect(e.whyNot).toMatch(/^Ya no se puede: se vació la papelera el \d\d\/\d\d\/\d{4}/)
    expect(b.hist.puntos()).toEqual([])
    await expect(b.hist.undo('aplicar', r.tanda)).rejects.toThrow(/se vació la papelera/)
    expect(foto(b.M())).toEqual(asi)
  }), 120_000)
})

describe('los Aplicar de antes y «Volver a como estaba» pasan por encima de lo borrado', () => {
  it('un Aplicar anterior que tocó el mismo tema que el nuevo (el que borró definitivo): se deshace con su cadena, y «Volver» también', () => con({}, async (b) => {
    const original = foto(b.M())
    const dos = b.id('dos.mp3')
    b.changes.stage([dos], 'title', 'Dos (Remaster)')
    const viejo = await b.aplicar()
    repetido(b)
    b.changes.stage([dos], 'title', 'Dos (Remaster 2)')
    const nuevo = await b.aplicar(true)
    const e = b.entrada(viejo.tanda)
    expect(e).toMatchObject({ canUndo: true, whyNot: null })
    expect(e.cadena!.map((c) => c.id)).toEqual([nuevo.tanda])
    expect(e.borrados).toBeUndefined() // lo borró el nuevo, no este
    expect(b.hist.puntos()).toMatchObject([{ tanda: nuevo.tanda, canUndo: true, borrados: 1 }, { tanda: viejo.tanda, canUndo: true, borrados: 1 }])
    const u = await b.hist.volver(viejo.tanda)
    expect(u).toMatchObject({ failed: [], tandas: 2, borrados: 1 })
    expect(b.dato(dos, 'title')).toBe('Dos')
    expect(foto(b.M())).toEqual(sin(original, 'Descargas/uno (1).mp3'))
    expect(b.hist.puntos()).toEqual([])
  }), 120_000)

  it('un Aplicar anterior que le había cambiado tags al tema BORRADO: lo de ese tema no cuenta, lo demás vuelve sin fallas', () => con({}, async (b) => {
    const original = foto(b.M())
    const dos = b.id('dos.mp3')
    b.changes.stage([b.id('uno (1).mp3'), dos], 'genre', 'Cumbia')
    const viejo = await b.aplicar()
    repetido(b)
    const nuevo = await b.aplicar(true)
    expect(b.entrada(nuevo.tanda)).toMatchObject({ canUndo: false, agotada: true })
    const e = b.entrada(viejo.tanda)
    expect(e).toMatchObject({ canUndo: true, undone: false, whyNot: null })
    expect(e.note).toBe('Uno de estos temas se borró para siempre después: ese no vuelve')
    expect(b.hist.puntos()).toMatchObject([{ tanda: viejo.tanda, canUndo: true, borrados: 1 }])
    const u = await b.hist.volver(viejo.tanda)
    expect(u).toMatchObject({ done: 1, failed: [], borrados: 1 })
    expect(b.dato(dos, 'genre')).toBe('Rock')
    expect(foto(b.M())).toEqual(sin(original, 'Descargas/uno (1).mp3'))
    expect(b.entrada(viejo.tanda)).toMatchObject({ undone: true })
    expect(b.hist.puntos()).toEqual([])
  }), 120_000)

  it('un Aplicar anterior que había MOVIDO el tema borrado: los demás vuelven a su lugar, sin fallas ni carpetas de más', () => {
    const cuatro: Tema = ['Otros/cuatro.mp3', { artist: 'Soda', title: 'Cuatro', album: 'Disco B', date: '1990', track: '4', genre: 'Rock' }, 900]
    return con({ temas: [...TEMAS, cuatro], copias: [] }, async (b) => {
      const original = foto(b.M())
      b.mover()
      const viejo = await b.aplicar()
      expect(fs.existsSync(b.M('Biblioteca/Soda/1990 - Disco B/04 - Cuatro.mp3'))).toBe(true)
      proponerPapelera(b.lib.db, [{ id: b.id('04 - Cuatro.mp3'), kept: null }], 'Prueba')
      await b.aplicar(true)
      const e = b.entrada(viejo.tanda)
      expect(e).toMatchObject({ canUndo: true, undone: false, whyNot: null })
      expect(e.note).toBe('Uno de estos temas se borró para siempre después: ese no vuelve')
      const u = await b.hist.undo('aplicar', viejo.tanda, { cadena: true })
      expect(u.failed).toEqual([])
      expect(foto(b.M())).toEqual(sin(original, 'Otros/cuatro.mp3'))
      expect(b.entrada(viejo.tanda)).toMatchObject({ undone: true })
    })
  }, 180_000)

  it('una papelera suelta que se vació no traba los puntos de «Volver» de antes', () => con({}, async (b) => {
    const original = foto(b.M())
    const dos = b.id('dos.mp3')
    b.changes.stage([dos], 'genre', 'Cumbia')
    const a = await b.aplicar()
    await b.trash.trash([b.id('uno (1).mp3')], 'Prueba')
    expect(b.vaciar().failed).toEqual([])
    const suelta = b.hist.list().find((x) => x.kind === 'papelera')!
    expect(suelta).toMatchObject({ canUndo: false, undone: false, agotada: true, borrados: 1 }) // sola no se puede: no hay nada que traer
    expect(b.hist.puntos()).toMatchObject([{ tanda: a.tanda, canUndo: true, whyNot: null, borrados: 1 }])
    expect(b.hist.puntos()[0].entradas.map((x) => x.kind)).toEqual(['aplicar']) // la papelera vaciada no está entre lo que se deshace
    expect(await b.hist.volver(a.tanda)).toMatchObject({ done: 1, failed: [], borrados: 1 })
    expect(foto(b.M())).toEqual(sin(original, 'Descargas/uno (1).mp3'))
  }), 120_000)

  it('borrado a medias en una cadena: no la corta (antes salía como falla y lo más viejo quedaba sin deshacer)', () => con({ copias: [['Descargas/uno.mp3', 'Descargas/uno (1).mp3'], ['Descargas/dos.mp3', 'Descargas/dos (1).mp3']] }, async (b) => {
    const original = foto(b.M())
    const dosCopia = b.id('dos (1).mp3')
    b.changes.stage([dosCopia], 'genre', 'Cumbia')
    const viejo = await b.aplicar()
    proponerPapelera(b.lib.db, [{ id: b.id('uno (1).mp3'), kept: b.id('Descargas/uno.mp3') }, { id: dosCopia, kept: b.id('Descargas/dos.mp3') }], 'Duplicados')
    const nuevo = await b.aplicar()
    const fila = b.lib.db.prepare("SELECT trash_rel AS t FROM trash_log WHERE orig_rel LIKE '%uno (1).mp3'").get() as { t: string }
    fs.unlinkSync(b.M(fila.t))
    markPurged(b.lib.db, b.rootId, [fila.t])
    expect(b.entrada(viejo.tanda).cadena!.map((c) => c.id)).toEqual([nuevo.tanda])
    const u = await b.hist.volver(viejo.tanda)
    expect(u).toMatchObject({ failed: [], tandas: 2, borrados: 1 })
    expect(foto(b.M())).toEqual(sin(original, 'Descargas/uno (1).mp3'))
    expect(b.dato(dosCopia, 'genre')).toBe('Rock')
    expect([b.entrada(viejo.tanda).undone, b.entrada(nuevo.tanda).undone]).toEqual([true, true])
  }), 120_000)

  it('una extensión corregida, después el tema reemplazado por otro formato y la papelera vaciada: deshacer no le pone la extensión vieja al archivo nuevo', () => con({ copias: [['Otros/tres.mp3', 'Otros/raro.wav']] }, async (b) => {
    const raro = b.id('raro.wav') // un MP3 con la extensión equivocada
    b.changes.stage([raro], 'extension', 'mp3')
    const a = await b.aplicar()
    expect(b.dato(raro, 'rel_path')).toBe('Otros/raro.mp3')
    const mejor = path.join(b.dir, 'mejor.flac')
    tono(mejor, {}, 700)
    await b.replacer.replace(raro, mejor, { keepTags: true, keepCover: true, sameName: true })
    expect(b.dato(raro, 'rel_path')).toBe('Otros/raro.flac')
    expect(b.vaciar().failed).toEqual([]) // el MP3 viejo se borra para siempre: el reemplazo ya no se deshace
    const asi = foto(b.M())
    expect(b.entrada(a.tanda)).toMatchObject({ canUndo: true })
    expect((await b.hist.undo('aplicar', a.tanda)).failed).toEqual([])
    expect(foto(b.M())).toEqual(asi) // el FLAC sigue llamándose .flac (antes quedaba como «raro.wav»)
    expect(b.entrada(a.tanda)).toMatchObject({ undone: true })
  }), 120_000)
})
