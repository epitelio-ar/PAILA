// Aplicar una sola parte de Arreglar, buscando cómo puede perder o desordenar algo (revisión con ojos frescos de core/arreglar-hoy.ts y
// core/revision-letras.ts): archivos y base inventados, en una carpeta temporal.
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { leerRevision } from '@paila/core/revision'
import { armarCarpetas, elegirCarpetas } from '@paila/core/revision-armar'
import { planDeHoy } from '@paila/core/arreglar-hoy'
import { moverAlDia } from '@paila/core/mover-al-dia'
import { guardarAjuste } from '@paila/core/datos/ajustes'
import { marcaBase } from '@paila/core/marca-base'
import { UltimoArmado } from '@paila/core/ultimo-armado'
import type { OrganizePlan } from '@paila/shared/types'
import { temasNuevos } from '@paila/core/ordenar-nuevos'
import { apagados, apagar, claveProp, sumadoAMano } from '@paila/core/revision-apagados'
import { propuestas } from '@paila/core/propuestas'
import { armar, REGLA, type Bib } from './arreglar-base'

const va = (b: Bib, fileId: number) => propuestas(b.db, 'mover').find((p) => p.fileId === fileId)?.despues

describe('lo que la persona destildó no se mueve', () => {
  it('elegido en otra pantalla y destildado después de que esta lista se dibujó: no va, y sigue destildado', async () => {
    const b = await armar([['Recibidos/uno.mp3', { artist: 'La Renga', title: 'Uno' }]]), uno = b.id('Recibidos/uno.mp3')
    b.d.changes.stageMany([{ id: uno, field: 'title', value: 'Otro' }]); elegirCarpetas(b.d, REGLA)
    sumadoAMano(b.db, { mover: [uno] })
    const vistas = b.partes().llego.aplica
    apagar(b.db, [claveProp(uno, 'mover')])
    const r = await b.aplicar(vistas)
    expect([r.applied, b.nombres()]).toEqual([0, ['Recibidos/uno.mp3']])
    expect(apagados(b.db).has(claveProp(uno, 'mover'))).toBe(true)
  }, 60_000)
  it('la ventana de Aplicar, al poner al día los lugares, no vuelve a tildar lo destildado', async () => {
    const b = await armar([['Recibidos/uno.mp3', { artist: 'La Renga', title: 'Uno' }]]), uno = b.id('Recibidos/uno.mp3')
    elegirCarpetas(b.d, REGLA); sumadoAMano(b.db, { mover: [uno] }); apagar(b.db, [claveProp(uno, 'mover')])
    b.db.prepare("UPDATE files SET title = 'Nuevo' WHERE id = ?").run(uno)
    moverAlDia(b.db, planDeHoy(b.db, b.d.organizer))
    expect(apagados(b.db).has(claveProp(uno, 'mover'))).toBe(true)
  }, 60_000)
})

describe('si el aplicar de una parte no llega a mover', () => {
  it('cancelado: la lista entera sigue diciendo el lugar que cuenta los nombres, y «Arreglar todo junto» lo cumple', async () => {
    const b = await armar([['Recibidos/uno.mp3', { artist: 'La Renga', title: 'Uno' }]]), uno = b.id('Recibidos/uno.mp3')
    b.d.changes.stageMany([{ id: uno, field: 'title', value: 'Otro' }]); elegirCarpetas(b.d, REGLA)
    expect(va(b, uno)).toBe('Biblioteca/La Renga/Otro.mp3')
    const c = await b.aplicar(b.partes().llego.aplica, { isCancelled: () => true })
    expect([c.applied, b.nombres()]).toEqual([0, ['Recibidos/uno.mp3']])
    expect(va(b, uno)).toBe('Biblioteca/La Renga/Otro.mp3')
    const todo = Object.values(leerRevision(b.db, b.d.changes, b.d.organizer).grupos).flat()
    const r = await b.aplicar(todo, { parte: false })
    expect([r.failed, b.nombres()]).toEqual([[], ['Biblioteca/La Renga/Otro.mp3']])
  }, 60_000)
  it('el archivo cambió por afuera: vuelve al lugar de antes, con su motivo', async () => {
    const b = await armar([['Recibidos/uno.mp3', { artist: 'La Renga', title: 'Uno' }]]), uno = b.id('Recibidos/uno.mp3')
    b.d.changes.stageMany([{ id: uno, field: 'title', value: 'Otro' }]); elegirCarpetas(b.d, REGLA)
    const p = b.partes().llego.aplica
    fs.appendFileSync(b.M('Recibidos/uno.mp3'), Buffer.alloc(64))
    const r = await b.aplicar(p)
    expect([r.applied, r.failed.length, va(b, uno)]).toEqual([0, 1, 'Biblioteca/La Renga/Otro.mp3'])
    expect(propuestas(b.db, 'mover')[0].error).toBeTruthy()
  }, 60_000)
})

describe('dos temas que terminan en el mismo nombre', () => {
  it('iguales salvo mayúsculas: Windows los pisaría; no va ninguno hasta que se elija', async () => {
    const b = await armar([['Recibidos/a.mp3', { artist: 'Virus', title: 'El Probador' }], ['Recibidos/b.mp3', { artist: 'Virus', title: 'el probador' }], ['Sueltos/c.mp3', { artist: 'VIRUS', title: 'Otra' }]])
    elegirCarpetas(b.d, REGLA)
    const antes = b.disco().filter((x) => !x.endsWith('/')).map((x) => x.split(' ').at(-1)).sort()
    await b.una('llego'); await b.una('carpetas')
    expect(b.disco().filter((x) => !x.endsWith('/')).map((x) => x.split(' ').at(-1)).sort()).toEqual(antes)
    expect(b.nombres().filter((x) => x.startsWith('Recibidos/'))).toHaveLength(2)
    expect(b.nombres().some((x) => /\(\d\)/.test(x))).toBe(false)
  }, 60_000)
  it('el nombre para aplicar los separa y hoy no: hoy no se mueve ninguno arriba del otro', async () => {
    const b = await armar([['Recibidos/a.mp3', { artist: 'Virus', title: 'Uno' }], ['Sueltos/b.mp3', { artist: 'Virus', title: 'Uno' }]])
    b.d.changes.stageMany([{ id: b.id('Sueltos/b.mp3'), field: 'title', value: 'Dos' }]); elegirCarpetas(b.d, REGLA)
    expect([b.partes().llego.aplica.length, b.partes().carpetas.aplica.length, b.partes().carpetas.esperan]).toEqual([0, 0, 1])
    await b.una('llego'); expect(b.nombres()).toEqual(['Recibidos/a.mp3', 'Sueltos/b.mp3'])
    await b.una('nombres'); await b.una('llego'); await b.una('carpetas')
    expect(b.nombres()).toEqual(['Biblioteca/Virus/Dos.mp3', 'Biblioteca/Virus/Uno.mp3'])
  }, 60_000)
})

describe('una parte, después otra, y deshacer en cualquier orden', () => {
  const TEMAS: [string, Record<string, string>][] = [['Recibidos/disco/uno.mp3', { artist: 'La Renga', title: 'Uno' }], ['Recibidos/disco/dos.mp3', { artist: 'La Renga', title: 'Dos' }], ['Sueltos/tres.mp3', { artist: 'Virus', title: 'Tres' }]]
  const SUELTOS = ['Recibidos/disco/cover.jpg', 'Recibidos/disco/uno.lrc', 'Sueltos/nota.txt', 'Vacía de antes/adentro/x.txt']
  const listo = async () => {
    const b = await armar(TEMAS, SUELTOS)
    b.d.changes.stageMany([{ id: b.id('Recibidos/disco/uno.mp3'), field: 'title', value: 'Uno (en vivo)' }, { id: b.id('Sueltos/tres.mp3'), field: 'title', value: 'Tres (remix)' }])
    elegirCarpetas(b.d, REGLA)
    return b
  }
  it('mover toca solo lo suyo: ni un tag, ni la papelera, ni lo que no es de esos temas', async () => {
    const b = await listo(), r = await b.una('llego')
    expect([r.partes.mover, r.partes.tags, r.partes.papelera, r.partes.tapas, r.partes.limpieza]).toEqual([2, 0, 0, 0, 0])
    expect(b.nombres()).toEqual(['Biblioteca/La Renga/Dos.mp3', 'Biblioteca/La Renga/Uno.lrc', 'Biblioteca/La Renga/Uno.mp3', 'Biblioteca/La Renga/cover.jpg', 'Sueltos/nota.txt', 'Sueltos/tres.mp3', 'Vacía de antes/adentro/x.txt'].sort())
  }, 60_000)
  for (const orden of [['llego', 'nombres', 'carpetas'], ['carpetas', 'nombres', 'llego'], ['nombres', 'llego', 'carpetas']]) {
    it(`deshacer ${orden.join(', ')}: queda todo como al principio`, async () => {
      const b = await listo(), antes = b.disco(), hecho: Record<string, number> = {}
      for (const p of ['llego', 'nombres', 'carpetas'] as const) { const r = await b.una(p); expect(r.failed).toEqual([]); hecho[p] = b.tandaDe(r.tanda!, p === 'nombres' ? 'tags' : 'mover') }
      // «carpetas» le cambió el nombre a uno que ya había movido «llego»: deshacer «llego» antes deja a ese donde está, lo dice, y vuelve después
      const deshacer = async (p: string) => (p === 'nombres' ? await b.d.changes.undo(hecho[p]) : await b.d.organizer.undo(hecho[p])).failed.map((f) => f.rel)
      const despues = orden.indexOf('llego') < orden.indexOf('carpetas') ? ['Biblioteca/La Renga/Uno.mp3', 'Biblioteca/La Renga/Uno.lrc'] : []
      for (const p of orden) expect([p, await deshacer(p)]).toEqual([p, p === 'llego' ? despues : []])
      if (despues.length) expect(await deshacer('llego')).toEqual([])
      const sinTags = (xs: string[]) => xs.map((x) => (/\.mp3 /.test(x) ? x.replace(/ [0-9a-f]{40}$/, '') : x))
      expect(sinTags(b.disco())).toEqual(sinTags(antes))
      await b.lib.scan()
      expect(b.db.prepare("SELECT rel_path AS r, title AS t FROM files WHERE trashed_at IS NULL AND missing_at IS NULL ORDER BY rel_path").all().map((x) => Object.values(x as object))).toEqual([['Recibidos/disco/dos.mp3', 'Dos'], ['Recibidos/disco/uno.mp3', 'Uno'], ['Sueltos/tres.mp3', 'Tres']])
    }, 90_000)
  }
})

describe('el plan de hoy guardado (electron/ipc/ordenar.ts, `deHoy`)', () => {
  it('tildar un nombre o rearmar no lo cambia; la regla, un dato editado, mover, deshacer y un archivo nuevo lo vencen', async () => {
    const b = await armar([['Recibidos/uno.mp3', { artist: 'La Renga', title: 'Uno' }], ['Sueltos/dos.mp3', { artist: 'Virus', title: 'Dos' }]]), uno = b.id('Recibidos/uno.mp3')
    b.d.changes.stageMany([{ id: uno, field: 'title', value: 'Otro' }]); elegirCarpetas(b.d, REGLA)
    const deHoy = new UltimoArmado<OrganizePlan>(() => marcaBase(b.db)), hoy = () => planDeHoy(b.db, b.d.organizer)
    deHoy.anotar(hoy())
    for (const si of [true, false]) { deHoy.sinCambiar(() => apagar(b.db, [`c|${uno}|title`, claveProp(uno, 'mover')], si)); deHoy.sinCambiar(() => { armarCarpetas(b.d) }); expect(deHoy.vigente()?.plan).toEqual(hoy()) }
    const vence = async (que: () => unknown) => { deHoy.anotar(hoy()); await que(); expect(deHoy.vigente()).toBeNull() }
    let tanda = 0
    await vence(() => elegirCarpetas(b.d, { ...REGLA, rule: '%artista%/%artista% - %titulo%' }, false))
    await vence(() => b.db.prepare("UPDATE files SET title = 'A mano' WHERE id = ?").run(uno))
    armarCarpetas(b.d)
    await vence(async () => { const r = await b.una('llego'); tanda = b.tandaDe(r.tanda!, 'mover') })
    await vence(() => b.d.organizer.undo(tanda))
    fs.copyFileSync(b.M('Sueltos/dos.mp3'), b.M('Recibidos/tres.mp3'))
    await vence(() => b.lib.scan())
  }, 60_000)
})

describe('solo letras', () => {
  it('con los nombres solo cambia letras, pero hoy iría a otra carpeta: no se mezcla con los de mayúsculas', async () => {
    const b = await armar([['Biblioteca/La Renga/uno.mp3', { artist: 'Virus', title: 'Uno' }]])
    b.d.changes.stageMany([{ id: b.id('Biblioteca/La Renga/uno.mp3'), field: 'artist', value: 'La Renga' }]); elegirCarpetas(b.d, REGLA)
    const p = b.partes().carpetas
    expect(p.letras).toEqual([])
    expect(p.filas.map((f) => [f.despues, f.on])).toEqual([['Biblioteca/Virus/Uno.mp3', false]])
  }, 60_000)
  it('al revés: hoy solo cambiaría letras y con los nombres va a otra carpeta: espera a los nombres', async () => {
    const b = await armar([['Biblioteca/Virus/uno.mp3', { artist: 'Virus', title: 'Uno' }]])
    b.d.changes.stageMany([{ id: b.id('Biblioteca/Virus/uno.mp3'), field: 'artist', value: 'Sumo' }]); elegirCarpetas(b.d, REGLA)
    const p = b.partes().carpetas
    expect([p.aplica, p.letras, p.esperan, p.filas[0].despues]).toEqual([[], [], 1, 'Biblioteca/Sumo/Uno.mp3'])
    await b.una('nombres'); await b.una('carpetas')
    expect(b.nombres()).toEqual(['Biblioteca/Sumo/Uno.mp3'])
  }, 60_000)
})

describe('«Llegaron N temas nuevos: ya están en esta lista»', () => {
  it('por partes: cuentan mientras les quede algo para aplicar, y dejan de contar con la última', async () => {
    const b = await armar([['Recibidos/uno.mp3', { artist: 'La Renga', title: 'Uno' }]])
    guardarAjuste(b.db, 'ordenar.hastaId', '0')
    b.d.changes.stageMany([{ id: b.id('Recibidos/uno.mp3'), field: 'genre', value: 'Rock' }]); elegirCarpetas(b.d, REGLA)
    await b.una('llego'); expect(temasNuevos(b.db)).toBe(1)
    await b.una('nombres'); expect(temasNuevos(b.db)).toBe(0)
  }, 60_000)
})
