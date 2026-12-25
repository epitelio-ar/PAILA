// El ISRC siempre leído (D227, primer paso): después de un escaneo (que también corre cuando entra algo por la Bandeja) se
// lee en segundo plano el de lo nuevo o cambiado de Música y Para revisar (core/isrc.ts `alDia`, electron/tras-escanear.ts). Lo
// que no cambió no se relee, lo de Producción no se lee, dos pedidos no corren dos pasadas a la vez y traer una lista sigue igual
// (corta la de fondo y sigue con su avance). Un ffprobe colgado no traba nada y lo que falló se prueba en la próxima pasada.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { IsrcIndex } from '@paila/core/isrc'
import { findFfmpeg, findFfprobe } from '@paila/core/probe'
import { openDb } from '@paila/core/db'
import { fallasHacia } from '@paila/core/fallas'
import { isrcEnFondo } from '../apps/paila/electron/tras-escanear'

const ffprobe = findFfprobe()!, ffmpeg = findFfmpeg()!
let dir: string, lib: Library, idx: IsrcIndex
const M = () => path.join(dir, 'M')

/** Un FLAC cortito con su ISRC en los tags (o sin). */
function tema(rel: string, isrc: string | null, segundos = 1) {
  const f = path.join(M(), rel)
  fs.mkdirSync(path.dirname(f), { recursive: true })
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=440:duration=${segundos}`, ...(isrc ? ['-metadata', `ISRC=${isrc}`] : []), f])
}
const filas = () => Object.fromEntries((lib.db.prepare('SELECT f.rel_path AS rel, i.isrc FROM file_isrc i JOIN files f ON f.id = i.file_id').all() as { rel: string; isrc: string | null }[]).map((r) => [r.rel, r.isrc]))
/** Cuenta cuántos ffprobe se abrieron y cuántos a la vez como mucho, en todas las pasadas. */
function contador() {
  const c = { lecturas: 0, aLaVez: 0, max: 0 }
  const leyendo = async <T>(fn: () => Promise<T>) => { c.lecturas++; c.aLaVez++; c.max = Math.max(c.max, c.aLaVez); try { return await fn() } finally { c.aLaVez-- } }
  return { c, leyendo }
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))
const hasta = async (ok: () => boolean) => { for (let i = 0; i < 400 && !ok(); i++) await espera(10) }
let notas: string[] = []
afterEach(() => fallasHacia(null))
/** Un "archivo" que ffprobe abre y nunca termina de leer (como un disco que se colgó): una tubería que no manda nada. */
let tubo: string, servidor: net.Server | null = null

beforeAll(async () => {
  tubo = process.platform === 'win32' ? `\\\\.\\pipe\\paila-isrc-cuelga-${process.pid}` : path.join(os.tmpdir(), `paila-isrc-cuelga-${process.pid}`)
  // en Mac una tubería con nombre es un archivo (mkfifo): un socket ffprobe no lo abre, falla enseguida y no se cuelga nada
  if (process.platform !== 'win32') { fs.rmSync(tubo, { force: true }); execFileSync('mkfifo', [tubo]) }
  else { const s = servidor = net.createServer(() => { /* nunca contesta */ }); await new Promise<void>((r) => s.listen(tubo, r)) }
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-isrc-siempre-'))
  tema('Uno.flac', 'ARA011900001')
  tema('Dos.flac', null)
  tema('Revisar/Tres.flac', 'USRC17607839')
  tema('Prod/Mio.flac', 'GBAYE0000001')
  lib = new Library(path.join(dir, 'paila.db'), ffprobe)
  await lib.addRoot(M(), [{ rel: '', kind: 'musica' }, { rel: 'Revisar', kind: 'revisar' }, { rel: 'Prod', kind: 'produccion' }])
  idx = new IsrcIndex(lib.db, ffprobe, (id) => lib.trackPath(id))
}, 60_000)
afterAll(() => { servidor?.close(); if (process.platform !== 'win32') fs.rmSync(tubo, { force: true }); lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('el ISRC siempre leído', () => {
  it('después de un escaneo, los temas nuevos de Música y Para revisar tienen su fila; Producción no se lee', async () => {
    await lib.scan()
    expect(idx.pending()).toBe(3)
    await isrcEnFondo(lib, idx)
    expect(filas()).toEqual({ 'Uno.flac': 'ARA011900001', 'Dos.flac': null, 'Revisar/Tres.flac': 'USRC17607839' })
    expect(lib.reading).toBe(0) // cada lectura contó como "leyendo archivos" y soltó
  }, 60_000)

  it('lo que no cambió no se relee; lo que cambió de tamaño o de fecha, sí', async () => {
    const { c, leyendo } = contador()
    expect(await idx.alDia({ leyendo })).toEqual({ read: 0, found: 0 })
    expect(c.lecturas).toBe(0)
    tema('Dos.flac', 'ARA011900002', 2) // otro tamaño (y otra fecha)
    const uno = path.join(M(), 'Uno.flac'), t = new Date(Date.now() + 60_000)
    fs.utimesSync(uno, t, t) // misma medida, otra fecha
    await lib.scan()
    expect(await idx.alDia({ leyendo })).toEqual({ read: 2, found: 2 })
    expect(c.lecturas).toBe(2)
    expect(filas()['Dos.flac']).toBe('ARA011900002')
  }, 60_000)

  it('dos pedidos seguidos no corren dos lecturas a la vez: el segundo se suma, y el que llega con una leyendo, espera', async () => {
    tema('Cuatro.flac', 'ARA011900004'); tema('Cinco.flac', 'ARA011900005'); tema('Seis.flac', null)
    await lib.scan()
    const { c, leyendo } = contador()
    const a = idx.alDia({ leyendo, parallel: 1 })
    const b = idx.alDia({ leyendo, parallel: 1 })
    expect(b).toBe(a)
    await hasta(() => c.lecturas > 0)
    const otra = idx.alDia({ leyendo, parallel: 1 }) // ya empezó a leer: va en fila y lee solo lo que siga faltando
    expect(otra).not.toBe(a)
    expect(await a).toEqual({ read: 3, found: 2 })
    expect(await otra).toEqual({ read: 0, found: 0 })
    expect(c).toMatchObject({ lecturas: 3, max: 1 })
  }, 60_000)

  it('traer una lista con la de fondo andando: la corta apenas suelta el tema y sigue ella, mostrando el avance', async () => {
    tema('L1.flac', 'ARA011900011'); tema('L2.flac', 'ARA011900012'); tema('L3.flac', 'ARA011900013')
    await lib.scan()
    const { c, leyendo } = contador()
    const lenta = async <T>(fn: () => Promise<T>) => { const r = await leyendo(fn); await espera(300); return r }
    const fondo = idx.alDia({ leyendo: lenta, parallel: 1 })
    await hasta(() => c.lecturas > 0)
    const avance: number[] = []
    const lista = await idx.refresh((done, total) => avance.push(total - done))
    const deFondo = await fondo
    expect(deFondo.read).toBe(1)
    expect(lista.read).toBe(2)
    expect(avance).toEqual([1, 0])
    expect(idx.pending()).toBe(0)
  }, 60_000)

  it('Cancelar sirve también mientras la lista espera su turno', async () => {
    tema('L4.flac', 'ARA011900014'); tema('L5.flac', null)
    await lib.scan()
    let abrir!: () => void
    const tranca = new Promise<void>((r) => (abrir = r))
    let empezo = false
    const fondo = idx.alDia({ leyendo: async (fn) => { empezo = true; await tranca; return fn() }, parallel: 1 })
    await hasta(() => empezo)
    let cancelada = false
    const t0 = Date.now()
    const lista = idx.refresh(undefined, () => cancelada)
    setTimeout(() => (cancelada = true), 50)
    expect(await lista).toEqual({ read: 0, found: 0 })
    expect(Date.now() - t0).toBeLessThan(2000) // no esperó a la de fondo, que sigue trancada
    abrir()
    await fondo
    expect(await idx.alDia()).toMatchObject({ found: 0 }) // lo que quedó, en la próxima
    expect(idx.pending()).toBe(0)
  }, 60_000)

  it('se frena si PAILA va a mover archivos o se cierra, y lo que quedó se lee la próxima vez', async () => {
    tema('Siete.flac', 'ARA011900007')
    await lib.scan()
    const suelta = lib.hold('mover')
    await isrcEnFondo(lib, idx)
    expect(idx.pending()).toBe(1)
    suelta()
    const cerrada = openDb(path.join(dir, 'cerrada.db'))
    cerrada.close() // PAILA se cerró: la pasada no sigue ni tira
    expect(await new IsrcIndex(cerrada, ffprobe, () => null).alDia()).toEqual({ read: 0, found: 0 })
    expect(await idx.alDia()).toEqual({ read: 1, found: 1 })
  }, 60_000)

  it('mientras PAILA tiene tomado el candado (mover, aplicar), la pasada no arranca lecturas', async () => {
    tema('Nueve.flac', 'ARA011900009')
    await lib.scan()
    await lib.ops.run('moviendo', () => isrcEnFondo(lib, idx))
    expect(idx.pending()).toBe(1)
  }, 60_000)

  it('lo que mueve archivos espera a que suelte el tema que está leyendo (lib.idle)', async () => {
    const colgada = new IsrcIndex(lib.db, ffprobe, () => tubo, 1500)
    const p = isrcEnFondo(lib, colgada)
    await hasta(() => lib.reading > 0)
    expect(lib.reading).toBe(1)
    const t0 = Date.now()
    expect(await lib.idle(10_000, 20)).toBe(true)
    expect(Date.now() - t0).toBeGreaterThan(1000)
    await p
  }, 60_000)

  it('un ffprobe que no termina no traba la fila: cuenta como "no se pudo leer" y la próxima pasada de fondo lo prueba de nuevo', async () => {
    notas = []; fallasHacia((donde) => notas.push(donde))
    tema('Diez.flac', 'ARA011900010')
    await lib.scan()
    const colgada = new IsrcIndex(lib.db, ffprobe, (id) => (lib.trackPath(id)?.endsWith('Diez.flac') ? tubo : lib.trackPath(id)), 1000)
    const r = await colgada.alDia()
    expect(r.read).toBe(2) // Nueve (falló antes y se prueba de nuevo) y Diez, una vez cada uno
    expect(notas).toContain('leer el ISRC del archivo')
    expect(filas()['Diez.flac']).toBeUndefined() // no quedó guardado como "sin ISRC"
    expect(filas()['Nueve.flac']).toBe('ARA011900009')
    expect(lib.reading).toBe(0)
    expect(idx.pending()).toBe(0) // en esta pasada no se insiste
    expect(await idx.refresh()).toEqual({ read: 0, found: 0 }) // la fila sigue andando
    expect(await idx.alDia()).toEqual({ read: 1, found: 1 }) // la próxima de fondo (después del próximo escaneo) lo lee
  }, 60_000)

  it('si la base se cierra mientras lee un tema, no lo guarda ni lo anota como falla', async () => {
    notas = []; fallasHacia((donde) => notas.push(donde))
    tema('Once.flac', 'ARA011900011')
    await lib.scan()
    const otra = openDb(path.join(dir, 'paila.db'))
    const r = await new IsrcIndex(otra, ffprobe, (id) => lib.trackPath(id)).alDia({ leyendo: async (fn) => { const x = await fn(); otra.close(); return x }, parallel: 1 })
    expect(r).toEqual({ read: 0, found: 0 })
    expect(notas).toEqual([])
    expect(idx.pending()).toBe(1)
  }, 60_000)
})
