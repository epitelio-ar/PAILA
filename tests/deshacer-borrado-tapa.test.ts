// La tapa de la carpeta (cover.jpg) y lo borrado para siempre (D229, E192; core/changes-tapa.ts, core/changes.ts). La tapa es de la
// carpeta, no del tema: si el tema «desde» el que se puso se borró para siempre después, deshacer igual repone el cover.jpg de antes
// en esa carpeta (la revisión del núcleo encontró que no volvía y el Aplicar figuraba «Deshecho» sin avisar). Si la carpeta ya no
// está, no vuelve y no es una falla. Sin el disco, espera al disco. Con archivos de verdad y la carpeta comparada byte a byte.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { makeZip } from '@paila/core/zip'
import { History } from '@paila/core/history'
import { H } from '@paila/core/history-text'
import { Improver } from '@paila/core/improve'
import { proponerPapelera } from '@paila/core/propuestas'
import { raizDe, tapaAPapelera } from '@paila/core/restos'
import { armar, ffmpeg, foto, sin, tono, type Bib } from './deshacer-borrado-base'

/** Arma la carpeta, corre el caso y limpia. */
async function con(o: Parameters<typeof armar>[0], caso: (b: Bib) => Promise<void>) {
  const b = await armar(o)
  try { await caso(b) } finally { b.cerrar() }
}
/** Una imagen JPG de un color, de verdad. */
const jpg = (dir: string, color: string) => {
  const f = path.join(dir, `tapa-${color}.jpg`)
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=16x16`, '-frames:v', '1', f])
  return fs.readFileSync(f)
}
const ponerTapa = (b: Bib, desde: number, bytes: Buffer) => b.changes.stage([desde], 'folderCover', JSON.stringify({ mime: 'image/jpeg', ref: b.changes.covers.put(bytes) }))
/** Todos los archivos que hay debajo de una carpeta (rutas enteras). */
const debajo = (dir: string): string[] => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? debajo(path.join(dir, e.name)) : [path.join(dir, e.name)])) : [])

describe('la tapa de la carpeta y la papelera vaciada', () => {
  it('se cambia el cover.jpg, se vacía TODA la papelera (también la versión vieja de la tapa) y se deshace: el cover.jpg de antes vuelve byte a byte', () => con({}, async (b) => {
    const rojo = jpg(b.dir, 'red'), azul = jpg(b.dir, 'blue')
    fs.writeFileSync(b.M('Descargas/cover.jpg'), rojo)
    const original = foto(b.M())
    proponerPapelera(b.lib.db, [{ id: b.id('uno (1).mp3'), kept: b.id('Descargas/uno.mp3') }], 'Duplicados')
    ponerTapa(b, b.id('dos.mp3'), azul)
    const r = await b.aplicar()
    expect(fs.readFileSync(b.M('Descargas/cover.jpg')).equals(azul)).toBe(true)
    expect(b.vaciar().failed).toEqual([])
    expect(b.entrada(r.tanda)).toMatchObject({ canUndo: true, borrados: 1 })
    expect(await b.hist.undo('aplicar', r.tanda)).toMatchObject({ failed: [], borrados: 1 })
    expect(fs.readFileSync(b.M('Descargas/cover.jpg')).equals(rojo)).toBe(true)
    expect(foto(b.M())).toEqual(sin(original, 'Descargas/uno (1).mp3'))
    expect(b.entrada(r.tanda)).toMatchObject({ undone: true, borrados: 1 })
  }), 180_000)
})

describe('el cover.jpg se cambió «desde» un tema que después se borró para siempre', () => {
  /** Un Aplicar cambia el cover.jpg de Descargas «desde» la copia repetida (y el género de «dos»); otro Aplicar borra definitivo esa copia. */
  async function tapaDesdeElBorrado(b: Bib, conGenero = true) {
    const rojo = jpg(b.dir, 'red'), azul = jpg(b.dir, 'blue')
    fs.writeFileSync(b.M('Descargas/cover.jpg'), rojo)
    const original = foto(b.M())
    const copia = b.id('uno (1).mp3'), dos = b.id('dos.mp3')
    ponerTapa(b, copia, azul)
    if (conGenero) b.changes.stage([dos], 'genre', 'Cumbia')
    const a1 = await b.aplicar()
    expect(fs.readFileSync(b.M('Descargas/cover.jpg')).equals(azul)).toBe(true)
    proponerPapelera(b.lib.db, [{ id: copia, kept: b.id('Descargas/uno.mp3') }], 'Duplicados')
    const a2 = await b.aplicar(true)
    return { rojo, azul, original, dos, a1, a2 }
  }

  it('la carpeta sigue (con otros temas): su cover.jpg de antes vuelve byte a byte, y el que se saca va a la papelera de ESA carpeta de música', () => con({}, async (b) => {
    const { rojo, azul, original, dos, a1 } = await tapaDesdeElBorrado(b)
    expect(b.entrada(a1.tanda)).toMatchObject({ canUndo: true, undone: false, whyNot: null })
    const u = await b.hist.volver(a1.tanda)
    expect(u).toMatchObject({ failed: [], borrados: 1 })
    expect(u.tapasSinCarpeta).toBeUndefined()
    expect(b.dato(dos, 'genre')).toBe('Rock')
    expect(fs.readFileSync(b.M('Descargas/cover.jpg')).equals(rojo)).toBe(true)
    // «Deshecho» de verdad: la carpeta igual que antes, menos el borrado
    expect(foto(b.M())).toEqual(sin(original, 'Descargas/uno (1).mp3'))
    expect(b.entrada(a1.tanda)).toMatchObject({ undone: true, note: null })
    // la tapa que se sacó no se borra ni se pisa: queda en la papelera de PAILA de esta carpeta de música, con su ruta
    const sacadas = debajo(b.M('_PAILA/papelera')).filter((f) => /tapas-deshechas/.test(f) && f.endsWith(path.join('Descargas', 'cover.jpg')))
    expect(sacadas).toHaveLength(1)
    expect(fs.readFileSync(sacadas[0]).equals(azul)).toBe(true)
  }), 180_000)

  it('deshacer solo ese Aplicar (sin «Volver») hace lo mismo, y dos veces no hace nada más', () => con({}, async (b) => {
    const { rojo, original, a1 } = await tapaDesdeElBorrado(b)
    expect(await b.hist.undo('aplicar', a1.tanda)).toMatchObject({ failed: [] })
    expect(fs.readFileSync(b.M('Descargas/cover.jpg')).equals(rojo)).toBe(true)
    const vuelto = foto(b.M())
    expect(vuelto).toEqual(sin(original, 'Descargas/uno (1).mp3'))
    await expect(b.hist.undo('aplicar', a1.tanda)).rejects.toThrow()
    expect(foto(b.M())).toEqual(vuelto)
  }), 180_000)

  it('alguien puso otro cover.jpg a mano después: tampoco se pisa ni se borra (va a la papelera) y vuelve el de antes', () => con({}, async (b) => {
    const { rojo, original, a1 } = await tapaDesdeElBorrado(b)
    const verde = jpg(b.dir, 'green')
    fs.writeFileSync(b.M('Descargas/cover.jpg'), verde)
    expect(await b.hist.volver(a1.tanda)).toMatchObject({ failed: [] })
    expect(fs.readFileSync(b.M('Descargas/cover.jpg')).equals(rojo)).toBe(true)
    expect(foto(b.M())).toEqual(sin(original, 'Descargas/uno (1).mp3'))
    expect(debajo(b.M('_PAILA/papelera')).some((f) => /tapas-deshechas/.test(f) && fs.readFileSync(f).equals(verde))).toBe(true)
  }), 180_000)

  it('con un mover en el medio (la carpeta y su cover.jpg se mudaron, y después se borró el tema): el mover entra en la cadena, se deshace antes y la tapa de antes vuelve a su carpeta', () => con({ copias: [] }, async (b) => {
    const rojo = jpg(b.dir, 'red'), azul = jpg(b.dir, 'blue')
    fs.writeFileSync(b.M('Descargas/cover.jpg'), rojo)
    const original = foto(b.M())
    const uno = b.id('uno.mp3')
    ponerTapa(b, uno, azul)
    const a1 = await b.aplicar()
    b.mover()
    const a2 = await b.aplicar()
    expect(fs.existsSync(b.M('Descargas'))).toBe(false) // se mudó entera, con su cover.jpg
    proponerPapelera(b.lib.db, [{ id: uno, kept: null }], 'Prueba')
    await b.aplicar(true)
    // el Aplicar de la tapa sabe que el mover tocó ese cover.jpg: sin deshacerlo antes, la tapa no tendría adónde volver
    const e = b.entrada(a1.tanda)
    expect(e).toMatchObject({ canUndo: true })
    expect(e.cadena?.map((c) => `${c.kind}:${c.id}`)).toEqual([`aplicar:${a2.tanda}`])
    await expect(b.hist.undo('aplicar', a1.tanda)).rejects.toThrow() // solo, no: pide la cadena
    expect(await b.hist.undo('aplicar', a1.tanda, { cadena: true })).toMatchObject({ failed: [] })
    expect(fs.readFileSync(b.M('Descargas/cover.jpg')).equals(rojo)).toBe(true)
    expect(foto(b.M())).toEqual(sin(original, 'Descargas/uno.mp3'))
    expect(b.entrada(a1.tanda)).toMatchObject({ undone: true })
  }), 240_000)

  it('la carpeta ya no está: no se vuelve a crear, no es una falla y lo demás se deshace; el Aplicar lo dice', () => con({}, async (b) => {
    const rojo = jpg(b.dir, 'red'), azul = jpg(b.dir, 'blue')
    fs.writeFileSync(b.M('Otros/cover.jpg'), rojo)
    const tres = b.id('tres.mp3'), dos = b.id('dos.mp3')
    ponerTapa(b, tres, azul)
    b.changes.stage([dos], 'genre', 'Cumbia')
    const a1 = await b.aplicar()
    proponerPapelera(b.lib.db, [{ id: tres, kept: null }], 'Prueba')
    await b.aplicar(true)
    fs.rmSync(b.M('Otros'), { recursive: true }) // la carpeta que quedó sin música se sacó a mano, por fuera de PAILA
    expect(b.entrada(a1.tanda)).toMatchObject({ canUndo: true })
    const antes = foto(b.M())
    const u = await b.hist.volver(a1.tanda)
    expect(u.failed).toEqual([])
    expect(b.dato(dos, 'genre')).toBe('Rock')
    expect(fs.existsSync(b.M('Otros'))).toBe(false)
    expect(foto(b.M()).carpetas).toEqual(antes.carpetas)
    // figura deshecho: no queda trabado ni pidiendo deshacer para siempre. La tapa que no tenía dónde volver no cuenta como hecha
    // (solo el género) y el resultado lo dice aparte, para que la pantalla lo pueda avisar
    expect(b.entrada(a1.tanda)).toMatchObject({ undone: true, canUndo: false })
    expect(u).toMatchObject({ done: 1, tapasSinCarpeta: 1 })
    expect(b.hist.puntos()).toEqual([])
  }), 180_000)

  it('se borraron para siempre TODOS los temas de esa carpeta de música: la carpeta sigue y su cover.jpg de antes vuelve igual', () => con({ copias: [] }, async (b) => {
    const rojo = jpg(b.dir, 'red'), azul = jpg(b.dir, 'blue')
    fs.writeFileSync(b.M('Descargas/cover.jpg'), rojo)
    const uno = b.id('uno.mp3'), dos = b.id('dos.mp3'), tres = b.id('tres.mp3')
    ponerTapa(b, uno, azul)
    const a1 = await b.aplicar()
    proponerPapelera(b.lib.db, [uno, dos, tres].map((id) => ({ id, kept: null })), 'Prueba')
    await b.aplicar(true)
    expect(Object.keys(foto(b.M()).archivos)).toEqual(['Descargas/cover.jpg'])
    expect(b.entrada(a1.tanda)).toMatchObject({ canUndo: true })
    expect(await b.hist.volver(a1.tanda)).toMatchObject({ failed: [], borrados: 3 })
    expect(fs.readFileSync(b.M('Descargas/cover.jpg')).equals(rojo)).toBe(true)
    expect(b.entrada(a1.tanda)).toMatchObject({ undone: true })
  }), 180_000)

  // La revisión de E192 propuso: si la carpeta de música no tiene su `_PAILA`, esperar (falla) en vez de cerrar el renglón, por si en
  // esa ruta hay OTRA carpeta. No se hizo, por este caso: una carpeta de música de verdad puede quedar sin `_PAILA` (PAILA misma la
  // saca cuando queda vacía al restaurar un ZIP; los respaldos pueden estar en otra carpeta; o se borra a mano, como la del disco). Ahí
  // esperar sería fallar para siempre («el disco no está») y trabar ese Aplicar y todo «Volver» más viejo, que es lo que D229 prohíbe.
  it('la carpeta de música quedó sin su _PAILA (PAILA la saca al restaurar un ZIP si quedó vacía) y la carpeta de la tapa ya no está: tampoco traba', () => con({ antes: (dir) => {
    const D = path.join(dir, 'M', 'Discos')
    tono(path.join(D, 'afuera', 'Suelto.mp3'), { title: 'Suelto' }, 1500)
    fs.writeFileSync(path.join(D, 'Suelto.zip'), makeZip([{ name: 'Suelto.mp3', data: fs.readFileSync(path.join(D, 'afuera', 'Suelto.mp3')) }]))
  } }, async (b) => {
    const azul = jpg(b.dir, 'blue')
    const tres = b.id('tres.mp3')
    ponerTapa(b, tres, azul) // «Otros» no tenía cover.jpg: no hay nada que respaldar
    const a1 = await b.aplicar()
    proponerPapelera(b.lib.db, [{ id: tres, kept: null }], 'Prueba')
    await b.aplicar(true) // borrado para siempre: la papelera de la carpeta de música queda vacía
    expect(fs.existsSync(b.M('_PAILA/papelera'))).toBe(true)
    // un ZIP va a la papelera y vuelve: al volver se sacan las carpetas que quedaron vacías, y con ellas el _PAILA entero
    const z = b.archives.list().find((x) => x.name === 'Suelto.zip')!
    const zip = await b.archiveTrash.apply(b.archiveTrash.plan(z.id))
    expect((await b.archiveTrash.undo(zip.batch)).failed).toEqual([])
    expect(fs.existsSync(b.M('_PAILA'))).toBe(false)
    fs.rmSync(b.M('Otros'), { recursive: true }) // y la carpeta que quedó sin música se sacó a mano
    const u = await b.hist.volver(a1.tanda)
    expect(u).toMatchObject({ failed: [], tapasSinCarpeta: 1 })
    expect(b.entrada(a1.tanda)).toMatchObject({ undone: true, canUndo: false })
    expect(b.hist.puntos()).toEqual([])
    expect(fs.existsSync(b.M('Otros'))).toBe(false)
  }), 180_000)

  it('ASÍ ES HOY (límite conocido): si en la ruta de la carpeta de música hay OTRA carpeta, puesta a mano, deshacer directo da la tapa por perdida y cierra el renglón; no toca nada', () => con({}, async (b) => {
    const { azul } = await tapaDesdeElBorrado(b, false)
    const lote = (b.lib.db.prepare('SELECT MAX(batch_id) AS n FROM journal').get() as { n: number }).n
    const abiertas = () => (b.lib.db.prepare('SELECT COUNT(*) AS n FROM journal WHERE batch_id = ? AND undone_at IS NULL').get(lote) as { n: number }).n
    const lejos = `${b.M()}-en-otro-lado`
    fs.renameSync(b.M(), lejos)
    fs.mkdirSync(b.M()) // misma ruta, otra carpeta: vacía, sin nada de lo que PAILA dejó
    let d
    try { d = await b.changes.undo(lote) } finally { fs.rmdirSync(b.M()); fs.renameSync(lejos, b.M()) } // rmdir: sigue vacía, no se creó nada
    expect(d).toMatchObject({ applied: 0, failed: [], sinCarpeta: 1 })
    expect(abiertas()).toBe(0) // cerrado: esa tapa ya no se deshace
    expect(fs.readFileSync(b.M('Descargas/cover.jpg')).equals(azul)).toBe(true) // la de verdad quedó como estaba
    // (otro disco en la misma letra no llega acá: PAILA reconoce cada disco por su número de serie, core/volumes.ts)
  }), 180_000)

  it('sin el disco no se da por perdida: el Aplicar (que solo cambió esa tapa) espera al disco, y con el disco vuelve', () => con({}, async (b) => {
    const { rojo, a1 } = await tapaDesdeElBorrado(b, false)
    const { changes, trash, organizer, replacer } = b
    const sinDisco = new History(b.lib.db, { changes, trash, organizer, replacer, improver: new Improver(b.lib.db), rootPath: () => null })
    const e = sinDisco.list().find((x) => x.kind === 'aplicar' && x.id === a1.tanda)!
    expect(e).toMatchObject({ canUndo: false, undone: false, whyNot: H.discoTemas })
    await expect(sinDisco.undo('aplicar', a1.tanda)).rejects.toThrow()
    expect(await b.hist.volver(a1.tanda)).toMatchObject({ failed: [] })
    expect(fs.readFileSync(b.M('Descargas/cover.jpg')).equals(rojo)).toBe(true)
  }), 180_000)
})

// El seguro que pidió la revisión de E192: en una prueba con el código roto a propósito, la tapa que se sacaba fue a un `_PAILA`
// creado varias carpetas más arriba que la música (en la carpeta personal). La papelera de la tapa nunca se crea fuera de la música.
describe('el seguro: la papelera de la tapa no se crea fuera de una carpeta de música', () => {
  /** Todo lo que hay debajo de una carpeta, también las carpetas vacías. */
  const todo = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? [path.join(dir, e.name), ...todo(path.join(dir, e.name))] : [path.join(dir, e.name)])).sort()

  it('si la ruta del tema no termina igual que la de la base (o la tapa no está adentro de la carpeta de música), no toca la tapa, no crea nada y lo dice', () => con({}, async (b) => {
    const azul = jpg(b.dir, 'blue')
    const cover = b.M('Descargas/cover.jpg'), estaba = b.M('Descargas/uno (1).mp3')
    fs.writeFileSync(cover, azul)
    const copia = b.id('uno (1).mp3'), dos = b.id('dos.mp3')
    proponerPapelera(b.lib.db, [{ id: copia, kept: b.id('Descargas/uno.mp3') }], 'Duplicados')
    await b.aplicar(true)
    // el tema borrado sigue en la base con su ruta en la papelera: desde donde ESTABA, «subir una carpeta por parte» da una de más arriba
    expect(b.dato(copia, 'rel_path')).toMatch(/^_PAILA\/papelera\//)
    expect(raizDe(estaba, b.dato(copia, 'rel_path')!)).toBeNull()
    const antes = todo(b.temporal)
    expect(() => tapaAPapelera(b.lib.db)(copia, estaba)(cover)).toThrow(/no la tocó/)
    expect(() => tapaAPapelera(b.lib.db)(copia, estaba, b.R())(cover)).toThrow(/no la tocó/) // una carpeta que no es la de esa tapa
    expect(() => tapaAPapelera(b.lib.db)(copia, estaba, b.M('Otros'))(cover)).toThrow(/no la tocó/)
    expect(todo(b.temporal)).toEqual(antes) // ni una carpeta nueva, en ningún lado
    expect(fs.readFileSync(cover).equals(azul)).toBe(true)
    // con la carpeta de música dicha, va a SU papelera
    const sacada = tapaAPapelera(b.lib.db)(copia, estaba, b.M())(cover)
    expect(path.relative(b.M(), sacada).split(path.sep)).toEqual(['_PAILA', 'papelera', expect.stringContaining('_tapas-deshechas_'), 'Descargas', 'cover.jpg'])
    // y la de un tema que sigue sale de su ruta de hoy, que sí termina igual que la de la base (sin mirar mayúsculas, como Windows)
    const hoy = b.lib.trackPath(dos)!
    expect(raizDe(hoy, b.dato(dos, 'rel_path')!)).toBe(path.resolve(b.M()))
    expect(raizDe(hoy.toUpperCase(), b.dato(dos, 'rel_path')!)).not.toBeNull()
    fs.writeFileSync(cover, azul)
    expect(path.relative(b.M(), tapaAPapelera(b.lib.db)(dos, hoy)(cover)).split(path.sep).slice(0, 2)).toEqual(['_PAILA', 'papelera'])
  }), 180_000)
})
