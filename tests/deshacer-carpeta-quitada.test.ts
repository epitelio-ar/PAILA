// Una carpeta que sacaste de PAILA no traba el deshacer de lo demás (D229, punto 3; el caso S10 del estudio de E192). Antes, si una
// PARTE ENTERA de un Aplicar era de esa carpeta (o una tanda suelta: un reemplazo, un ZIP a la papelera), ese Aplicar no se podía
// deshacer y trababa «Volver a como estaba» de ahí para atrás, aunque lo demás fuera de tu Música. Ahora lo de esa carpeta queda como
// está, se dice, y lo demás vuelve: la carpeta de tu Música se compara byte a byte contra la original, y la que sacaste, contra cómo
// estaba al sacarla. Con archivos de verdad en una carpeta temporal. Al final, los dos casos que sumó la revisión de E192: sin ellos,
// romper el «agotada» del mover entero de la carpeta sacada (core/history-files.ts) o que restaurar un ZIP saltee esa carpeta
// (core/archive/papelera.ts) no hacía fallar ningún test.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { makeZip } from '@paila/core/zip'
import { proponerMover, proponerPapelera } from '@paila/core/propuestas'
import { readTags } from '@paila/core/tagio'
import type { HistoryEntry } from '@paila/shared/types'
import { REGLA, armar, ffmpeg, foto, tono, type Bib, type Foto, type Tema } from './deshacer-borrado-base'

const MUSICA: Tema[] = [
  ['Descargas/uno.mp3', { artist: 'La Renga', title: 'Uno', genre: 'Rock' }, 300],
  ['Descargas/dos.mp3', { artist: 'La Renga', title: 'Dos', genre: 'Rock' }, 500],
  ['Descargas/seis.mp3', { artist: 'La Renga', title: 'Seis', genre: 'Rock' }, 650],
]
const ROSQUERO: Tema[] = [
  ['sueltos/tres.mp3', { artist: 'Un Amigo', title: 'Tres' }, 700],
  ['sueltos/cuatro.mp3', { artist: 'Un Amigo', title: 'Cuatro' }, 900],
  ['sueltos/cinco.mp3', { artist: 'Un Amigo', title: 'Cinco' }, 1100],
]
const QUITADA = 'Estos temas son de una carpeta que sacaste de PAILA («Amigo»): ya no se tocan'
const QUEDA = 'Uno de estos temas es de una carpeta que sacaste de PAILA («Amigo»): ese queda como está'

describe('una carpeta que sacaste de PAILA no traba lo demás', () => {
  let b: Bib, original: Foto, rosquero: Foto
  let viejo: number, soloR: number, mixto: number, mixto2: number
  const suelta = (kind: HistoryEntry['kind']) => b.hist.list().find((e) => e.kind === kind) as HistoryEntry

  beforeAll(async () => {
    // un ZIP de la otra carpeta con su tema ya abierto afuera: se puede mandar a la papelera
    const zip = (dir: string) => {
      const R = path.join(dir, 'Amigo', 'Discos')
      tono(path.join(R, 'afuera', 'Suelto.mp3'), { title: 'Suelto' }, 1300)
      fs.writeFileSync(path.join(R, 'Suelto.zip'), makeZip([{ name: 'Suelto.mp3', data: fs.readFileSync(path.join(R, 'afuera', 'Suelto.mp3')) }]))
    }
    b = await armar({ temas: MUSICA, copias: [], otra: ROSQUERO, antes: zip })
    original = foto(b.M())
    const papelera = (nombre: string) => proponerPapelera(b.lib.db, [{ id: b.id(nombre), kept: null }], 'Prueba')
    // 1. tu Música sola
    b.changes.stage([b.id('uno.mp3')], 'genre', 'Cumbia'); viejo = (await b.aplicar()).tanda
    // 2. un Aplicar entero de la otra carpeta
    b.changes.stage([b.id('tres.mp3')], 'comment', 'demo'); soloR = (await b.aplicar()).tanda
    // 3. la papelera entera es de la otra carpeta; los tags, de tu Música
    papelera('cuatro.mp3'); b.changes.stage([b.id('dos.mp3')], 'genre', 'Tango'); mixto = (await b.aplicar()).tanda
    // 4. al revés: los tags enteros son de la otra carpeta; la papelera, de tu Música
    papelera('seis.mp3'); b.changes.stage([b.id('cinco.mp3')], 'genre', 'Folclore'); mixto2 = (await b.aplicar()).tanda
    // 5 y 6. sueltos, los dos de la otra carpeta: un tema reemplazado por una copia mejor y el ZIP a la papelera
    const mejor = path.join(b.dir, 'mejor.flac')
    tono(mejor, {}, 700)
    await b.replacer.replace(b.id('tres.mp3'), mejor, { keepTags: true, keepCover: true, sameName: true })
    const z = b.archives.list().find((a) => a.name === 'Suelto.zip')!
    expect((await b.archiveTrash.apply(b.archiveTrash.plan(z.id))).failed).toEqual([])
    rosquero = foto(b.R())
    b.quitar()
  }, 120_000)
  afterAll(() => b.cerrar())

  it('lo que es entero de esa carpeta no se puede deshacer y lo dice; lo mezclado se puede, y avisa qué queda como está', () => {
    expect(b.hist.list().some((e) => /disco/i.test(e.whyNot ?? ''))).toBe(false) // no es un disco desenchufado
    expect(b.entrada(soloR)).toMatchObject({ canUndo: false, undone: false, agotada: true, whyNot: QUITADA })
    expect(suelta('reemplazo')).toMatchObject({ canUndo: false, undone: false, agotada: true, whyNot: QUITADA })
    expect(suelta('comprimido-papelera')).toMatchObject({ canUndo: false, undone: false, agotada: true, whyNot: 'Está en una carpeta que sacaste de PAILA («Amigo»): ya no se toca' })
    expect(b.entrada(mixto)).toMatchObject({ canUndo: true, undone: false, whyNot: null, note: QUEDA })
    expect(b.entrada(mixto2)).toMatchObject({ canUndo: true, undone: false, whyNot: null, note: QUEDA })
  })

  it('«Volver a como estaba» pasa por encima: hay punto en cada Aplicar con algo de tu Música, y ninguno frenado', () => {
    const ps = b.hist.puntos()
    expect(ps.map((p) => [p.tanda, p.canUndo, p.whyNot])).toEqual([[mixto2, true, null], [mixto, true, null], [viejo, true, null]])
    expect(ps[2].entradas.map((e) => [e.kind, e.id])).toEqual([['aplicar', mixto2], ['aplicar', mixto], ['aplicar', viejo]])
  })

  it('deshacer el Aplicar mezclado devuelve lo de tu Música, sin fallas, y figura deshecho', async () => {
    expect(await b.hist.undo('aplicar', mixto)).toMatchObject({ done: 1, failed: [] })
    expect(readTags(b.M('Descargas/dos.mp3')).genre).toBe('Rock')
    expect(b.entrada(mixto)).toMatchObject({ undone: true, note: QUEDA })
  }, 60_000)

  it('volver al principio: tu Música queda idéntica byte a byte a la original y la carpeta que sacaste, como estaba', async () => {
    const r = await b.hist.volver(viejo)
    expect(r.failed).toEqual([])
    expect(r.done).toBe(2) // «seis» sale de la papelera y «uno» recupera su género
    expect(foto(b.M())).toEqual(original)
    expect(foto(b.R())).toEqual(rosquero)
    expect([b.entrada(viejo).undone, b.entrada(mixto2).undone]).toEqual([true, true])
    expect(b.entrada(mixto2).note).toBe(QUEDA)
    expect(b.entrada(soloR)).toMatchObject({ undone: false, canUndo: false, agotada: true })
    expect(b.hist.puntos()).toEqual([])
  }, 60_000)
})

// ---------- los casos de la revisión de E192 ----------
/** Arma la carpeta, corre el caso y limpia. */
async function con(o: Parameters<typeof armar>[0], caso: (b: Bib) => Promise<void>) {
  const b = await armar(o)
  try { await caso(b) } finally { b.cerrar() }
}
const jpg = (dir: string, color: string) => {
  const f = path.join(dir, `tapa-${color}.jpg`)
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=16x16`, '-frames:v', '1', f])
  return fs.readFileSync(f)
}
const ponerTapa = (b: Bib, desde: number, bytes: Buffer) => b.changes.stage([desde], 'folderCover', JSON.stringify({ mime: 'image/jpeg', ref: b.changes.covers.put(bytes) }))
/** Todos los archivos que hay debajo de una carpeta (también lo de _PAILA). */
const debajo = (dir: string): string[] => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? debajo(path.join(dir, e.name)) : [path.join(dir, e.name)])) : []).sort()
const es = (file: string, bytes: Buffer) => fs.existsSync(file) && fs.statSync(file).isFile() && fs.readFileSync(file).equals(bytes)
const MUSICA_RAIZ = [{ rel: '', kind: 'musica' as const }]

const TUYA: Tema[] = [
  ['Descargas/uno.mp3', { artist: 'La Renga', title: 'Uno', album: 'Disco A', date: '1996', track: '1', genre: 'Rock' }, 300],
  ['Descargas/dos.mp3', { artist: 'La Renga', title: 'Dos', album: 'Disco A', date: '1996', track: '2', genre: 'Rock' }, 500],
  ['Otros/cuatro.wav', { artist: 'Soda', title: 'Cuatro', album: 'Disco B', date: '1990', track: '4', genre: 'Rock' }, 900],
]
const LA_OTRA: Tema[] = [
  ['sueltos/tres.mp3', { artist: 'Un Amigo', title: 'Tres', album: 'Demo', date: '2001', track: '1', genre: 'Rock' }, 700],
  ['sueltos/cinco.mp3', { artist: 'Un Amigo', title: 'Cinco', album: 'Demo', date: '2001', track: '2', genre: 'Rock' }, 1100],
  ['sueltos/seis.mp3', { artist: 'Un Amigo', title: 'Seis', album: 'Demo', date: '2001', track: '3', genre: 'Rock' }, 1300],
  ['crudos/siete.wav', { artist: 'Un Amigo', title: 'Siete', album: 'Crudos', date: '2002', track: '1', genre: 'Rock' }, 1500],
  ['crudos/ocho.mp3', { artist: 'Un Amigo', title: 'Ocho', album: 'Crudos', date: '2002', track: '2', genre: 'Rock' }, 1700],
]

describe('una carpeta sacada de PAILA: mover, mezclado, conversión, tapa y papelera; y vuelta a agregar', () => {
  it('con la carpeta sacada, «Volver» al principio deja tu Música idéntica y la sacada intacta (también su _PAILA); vuelta a agregar, todo lo suyo se puede deshacer y queda como al principio', () => con({ temas: TUYA, copias: [], otra: LA_OTRA }, async (b) => {
    const rojo = jpg(b.dir, 'red'), azul = jpg(b.dir, 'blue')
    fs.writeFileSync(b.R('crudos/cover.jpg'), rojo)
    const originalM = foto(b.M()), originalR = foto(b.R())
    const id = Object.fromEntries(['uno.mp3', 'dos.mp3', 'cuatro.wav', 'tres.mp3', 'cinco.mp3', 'seis.mp3', 'siete.wav', 'ocho.mp3'].map((n) => [n.split('.')[0], b.id(n)]))
    const moverSolo = (...ids: number[]) => proponerMover(b.lib.db, b.organizer.plan(REGLA, true).moves.filter((m) => ids.includes(m.fileId)))
    const convertir = async (fileId: number, nombre: string) => {
      const flac = path.join(b.dir, `${nombre}.flac`)
      execFileSync(ffmpeg, ['-v', 'error', '-y', '-i', b.lib.trackPath(fileId)!, flac])
      await b.replacer.replace(fileId, flac, { keepTags: true, keepCover: true, sameName: true })
    }
    // 1. tu Música sola
    b.changes.stage([id.uno], 'genre', 'Cumbia'); const viejo = (await b.aplicar()).tanda
    // 2. el mover ENTERO es de la otra carpeta; los tags, de tu Música
    moverSolo(id.tres); b.changes.stage([id.dos], 'genre', 'Tango'); const movR = (await b.aplicar()).tanda
    expect(fs.existsSync(b.R('sueltos/tres.mp3'))).toBe(false)
    // 3. un mover MEZCLADO: un tema de cada carpeta de música
    moverSolo(id.uno, id.cinco); const movMix = (await b.aplicar()).tanda
    expect(fs.existsSync(b.M('Descargas/uno.mp3'))).toBe(false)
    expect(fs.existsSync(b.R('sueltos/cinco.mp3'))).toBe(false)
    // 4. dos conversiones seguidas (una tanda): una de cada carpeta
    await convertir(id.cuatro, 'cuatro'); await convertir(id.siete, 'siete')
    // 5. la tapa ENTERA es de la otra carpeta; los tags, de tu Música
    ponerTapa(b, id.ocho, azul); b.changes.stage([id.dos], 'comment', 'hola'); const tapaR = (await b.aplicar()).tanda
    expect(es(b.R('crudos/cover.jpg'), azul)).toBe(true)
    // 6. la papelera ENTERA es de la otra carpeta; los tags, de tu Música
    proponerPapelera(b.lib.db, [{ id: id.seis, kept: null }], 'Prueba'); b.changes.stage([id.dos], 'title', 'Dos!'); const papR = (await b.aplicar()).tanda

    const fotoR = foto(b.R()), todoR = debajo(b.R())
    b.quitar()
    const lista = b.hist.list()
    expect(lista.some((e) => /disco|disk/i.test(e.whyNot ?? ''))).toBe(false)
    expect([movR, movMix, tapaR, papR].map((t) => b.entrada(t).canUndo)).toEqual([true, true, true, true])
    expect(lista.find((e) => e.kind === 'conversion')).toMatchObject({ canUndo: true, undone: false })
    expect(b.hist.puntos().every((p) => p.canUndo)).toBe(true)
    const u = await b.hist.volver(viejo)
    expect(u.failed).toEqual([])
    expect(foto(b.M())).toEqual(originalM) // tu Música, byte a byte
    expect(foto(b.R())).toEqual(fotoR) // la sacada, como estaba al sacarla
    expect(debajo(b.R())).toEqual(todoR) // y ni un archivo de más o de menos en ella (papelera y respaldos incluidos)
    expect(b.hist.puntos()).toEqual([])

    // vuelta a agregar: lo suyo deja de estar «afuera» y se puede deshacer
    await b.lib.addRoot(b.R(), MUSICA_RAIZ)
    const ps = b.hist.puntos()
    expect(ps.length).toBeGreaterThan(0)
    expect(ps.map((p) => [p.tanda, p.canUndo, p.whyNot])).toEqual(ps.map((p) => [p.tanda, true, null]))
    expect((await b.hist.volver(ps[ps.length - 1].tanda)).failed).toEqual([])
    expect(foto(b.R())).toEqual(originalR) // la otra carpeta, como al principio
    expect(foto(b.M())).toEqual(originalM)
  }), 600_000)

  it('las cuentas: lo borrado para siempre de la carpeta que SACASTE no se le cuenta a «Volver» de tu Música: ni un tema, ni un ZIP', () => con({ otra: ROSQUERO, antes: (dir) => {
    const R = path.join(dir, 'Amigo', 'Discos')
    tono(path.join(R, 'afuera', 'Suelto.mp3'), { title: 'Suelto' }, 1500)
    fs.writeFileSync(path.join(R, 'Suelto.zip'), makeZip([{ name: 'Suelto.mp3', data: fs.readFileSync(path.join(R, 'afuera', 'Suelto.mp3')) }]))
  } }, async (b) => {
    const originalM = foto(b.M())
    b.changes.stage([b.id('dos.mp3')], 'genre', 'Cumbia')
    const viejo = (await b.aplicar()).tanda
    // en la OTRA carpeta: un tema a la papelera y un ZIP a la papelera, y se vacía todo
    proponerPapelera(b.lib.db, [{ id: b.id('cinco.mp3'), kept: null }], 'Prueba')
    await b.aplicar()
    const z = b.archives.list().find((a) => a.name === 'Suelto.zip')!
    const zip = await b.archiveTrash.apply(b.archiveTrash.plan(z.id))
    expect(zip.failed).toEqual([])
    expect(b.vaciar().failed).toEqual([])
    const elZip = () => b.hist.list().find((e) => e.kind === 'comprimido-papelera' && e.id === zip.batch)
    expect(elZip()).toMatchObject({ canUndo: false, agotada: true, borrados: 1 }) // mientras la carpeta sigue en PAILA, se cuenta
    b.quitar()
    expect(elZip()).toMatchObject({ canUndo: false, agotada: true, whyNot: 'Está en una carpeta que sacaste de PAILA («Amigo»): ya no se toca' })
    expect(elZip()!.borrados).toBeUndefined()
    const p = b.hist.puntos().find((x) => x.tanda === viejo)!
    expect(p.canUndo).toBe(true)
    const quienLoCuenta = b.hist.list().filter((e) => e.borrados).map((e) => `${e.kind}: ${e.borrados}`) // qué renglón del Historial lo cuenta
    const u = await b.hist.volver(viejo)
    expect(u.failed).toEqual([])
    expect(foto(b.M())).toEqual(originalM) // a tu Música no le falta NINGÚN archivo…
    expect({ anunciado: p.borrados ?? 0, devuelto: u.borrados ?? 0, quienLoCuenta }).toEqual({ anunciado: 0, devuelto: 0, quienLoCuenta: [] }) // …así que no hay «N no vuelven»
  }), 300_000)

  it('un ZIP de cada carpeta de música a la papelera en la MISMA tanda, y después se saca la otra carpeta: el de tu Música vuelve sin fallas y el otro queda como está', () => con({ otra: ROSQUERO, antes: (dir) => {
    for (const [raiz, nombre, f] of [['M', 'EnM', 1700], ['Amigo', 'EnR', 1900]] as const) {
      const D = path.join(dir, raiz, 'Discos')
      tono(path.join(D, 'afuera', `${nombre}.mp3`), { title: nombre }, f)
      fs.writeFileSync(path.join(D, `${nombre}.zip`), makeZip([{ name: `${nombre}.mp3`, data: fs.readFileSync(path.join(D, 'afuera', `${nombre}.mp3`)) }]))
    }
  } }, async (b) => {
    const originalM = foto(b.M())
    const zs = b.archives.list().filter((a) => /^En[MR]\.zip$/.test(a.name))
    expect(zs.length).toBe(2)
    const r = await b.archiveTrash.applyMany(zs.map((z) => b.archiveTrash.plan(z.id)))
    expect(r).toMatchObject({ failed: [], done: 2 })
    expect(fs.existsSync(b.M('Discos/EnM.zip'))).toBe(false)
    const fotoR = foto(b.R())
    b.quitar()
    const deLaTanda = () => b.hist.list().find((x) => x.kind === 'comprimido-papelera' && x.id === r.batch)
    expect(deLaTanda()).toMatchObject({ canUndo: true })
    expect((await b.hist.undo('comprimido-papelera', r.batch!)).failed).toEqual([])
    expect(foto(b.M())).toEqual(originalM)
    expect(foto(b.R())).toEqual(fotoR)
    expect(deLaTanda()).toMatchObject({ undone: true })
  }), 300_000)
})
