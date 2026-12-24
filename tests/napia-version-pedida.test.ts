// NAPIA busca la versión que se le pide (D233, 23/12): una copia en vivo se mejora con ese mismo vivo. «Buscar la de estudio en vez de
// la pedida» viene apagada, se apaga una sola vez donde había quedado prendida de fábrica y, prendida a mano, funciona como siempre.
// El camino va entero con las piezas de verdad, de la lista que arma PAILA a lo que lee sockseek y a la revisión de lo que llegó;
// Electron, los ajustes y los archivos son de mentira.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NapiaList, NapiaOptions, TrackProgress } from '@paila/shared/napia'
import { openDb } from '@paila/core/db'
import { encodeFingerprint } from '@paila/core/analysis/chromaprint'
import { FRAMES_PER_SECOND } from '@paila/core/soundmatch'
import { listaParaMejorar } from '@paila/core/wanted-napia'
import { listRows } from '@paila/core/sockseek/args'
import { escribirEntrada } from '@paila/core/sockseek/entrada'
import { ControlCalidad } from '@paila/core/sockseek/control'
import type { Revision } from '@paila/core/sockseek/calidad'
import { csvRows } from '@paila/core/listparse'
import { escenario, type Datos } from './napia-cuenta-electron'

const datos = vi.hoisted((): Datos => ({ carpeta: '', userData: null, empaquetada: true, listo: Promise.resolve(), canales: new Map(), lanzados: [], hijos: new Map() }))
vi.mock('electron', async () => (await import('./napia-cuenta-electron')).electron(datos))
vi.mock('node:child_process', async (original) => (await import('./napia-cuenta-electron')).procesos(datos, await original()))
const e = escenario(datos), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-version-'))
beforeEach(() => { e.empezar(); return () => e.terminar() })
afterAll(() => { e.limpiar(); fs.rmSync(tmp, { recursive: true, force: true }) })

/** NAPIA abierta (otra vez) sobre los mismos ajustes; `marcar` es lo que hace `napia:setOptions`. */
async function abrir() {
  vi.resetModules(); datos.canales.clear()
  const electron = await import('electron')
  const { registerAjustes } = await import('../apps/napia/electron/ajustes')
  const a = registerAjustes({ win: () => null, initialList: null })
  const archivo = path.join(electron.app.getPath('userData'), 'napia.json')
  return { ...a, archivo, marcar: (o: Partial<NapiaOptions>) => a.cambiar({ options: { ...a.opciones(), ...o } }),
    leer: (texto: string) => datos.canales.get('napia:parseText')!(null, texto, 'Lista') as NapiaList }
}
const guardado = (f: string) => JSON.parse(fs.readFileSync(f, 'utf8')) as Record<string, unknown> & { options: NapiaOptions }
/** Los renglones que lee sockseek: artista, título, disco y duración. */
const paraSockseek = (temas: NapiaList['tracks'], o: NapiaOptions) => {
  const dir = fs.mkdtempSync(path.join(tmp, 'e-'))
  escribirEntrada(dir, 'Lista', listRows(temas, o), [])
  return csvRows(fs.readFileSync(path.join(dir, 'Lista.csv'), 'utf8')).slice(1).filter((r) => r.length > 1)
}
const tema = (title: string, album: string | null = null) => ({ artist: 'Soda Stereo', title, album, duration: 200 })
const TRES = ['Zoom (Demo)', 'Zoom (Live)', 'Zoom (Mono)']

describe('«Buscar la de estudio en vez de la pedida»', () => {
  it('de fábrica: la demo, la en vivo y la mono pedidas juntas llegan las tres a sockseek como se escribieron', async () => {
    const n = await abrir()
    expect(n.opciones().preferirEstudio).toBe(false)
    expect(paraSockseek(TRES.map((t) => tema(t)), n.opciones()).map((r) => r[1])).toEqual(TRES)
  })

  it('prendida, funciona como siempre: la demo y la en vivo se piden como la de estudio, una sola vez y sin la duración', async () => {
    const n = await abrir()
    n.marcar({ preferirEstudio: true })
    const filas = paraSockseek([tema('Zoom (Demo)'), tema('Zoom (Live)'), tema('Persiana Americana', 'El Último Concierto')], n.opciones())
    expect(filas.map((r) => r.slice(0, 2))).toEqual([['Soda Stereo', 'Zoom'], ['Soda Stereo', 'Persiana Americana']])
    expect(filas.flat()).not.toContain('200')
    expect(filas.flat()).not.toContain('El Último Concierto')
  })

  it('donde había quedado prendida se apaga una sola vez, sin tocar lo demás; si la persona la vuelve a prender, queda', async () => {
    let n = await abrir()
    const options = { calidad: 'sinperdida', sacarRemaster: false, primeros: 7, saltearTenes: false, arreglarNombres: false, preferirEstudio: true, otraVuelta: false }
    const antes = { destino: tmp, cuentaAuto: false, compartir: { subidas: 3 }, options }
    fs.mkdirSync(path.dirname(n.archivo), { recursive: true }); fs.writeFileSync(n.archivo, JSON.stringify(antes))
    n = await abrir()
    expect(n.opciones()).toMatchObject({ ...options, preferirEstudio: false })
    n.marcar({}) // cualquier otro cambio: guarda lo de antes, con esta apagada
    expect(guardado(n.archivo)).toMatchObject({ ...antes, options: { ...options, preferirEstudio: false } })

    n.marcar({ preferirEstudio: true })
    for (let i = 0; i < 2; i++) { n = await abrir(); expect(n.opciones().preferirEstudio).toBe(true) }
    n.cambiar({ destino: null }) // guardar otra cosa tampoco la apaga
    expect((await abrir()).opciones().preferirEstudio).toBe(true)
  })
})

/** Una huella inventada; `otra` con un pedazo igual es otra toma del mismo tema. */
let semilla = 5
const azar = () => { semilla = (Math.imul(semilla, 1103515245) + 12345) >>> 0; return semilla / 2 ** 32 }
const huella = (s: number) => { let v = 1; return Uint32Array.from({ length: Math.round(s * FRAMES_PER_SECOND) }, () => { for (let b = 0; b < 32; b++) if (azar() < 0.12) v ^= 1 << b; return v >>> 0 }) }

describe('mejorar una copia en vivo desde PAILA', () => {
  it('se pide con su nombre, su disco y su duración, y el mismo vivo en mejor calidad queda', async () => {
    const db = openDb(path.join(tmp, 'paila.db'))
    db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
    db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
    db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, duration, kbps, artist, title, album) VALUES (1, 1, 'x.mp3', 1, 1, 'musica', 'mp3', 312, 128, 'Soda Stereo', 'De Música Ligera (En Vivo)', 'El Último Concierto')").run()
    db.prepare("INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, grade, eff_kbps) VALUES (1, 1, 1, 1, '', 'D', 128)").run()
    const n = await abrir()
    const lista = n.leer(listaParaMejorar(db, [1]))
    db.close()
    expect(paraSockseek(lista.tracks, n.opciones())).toEqual([['Soda Stereo', 'De Música Ligera (En Vivo)', 'El Último Concierto', '312']])

    const trabajo = path.join(tmp, 'trabajo'), carpeta = path.join(tmp, 'Lista'), f = path.join(trabajo, '03 - De Musica Ligera (Live).flac')
    fs.mkdirSync(trabajo, { recursive: true }); fs.writeFileSync(f, 'x')
    const tuya = huella(120), fila = listRows(lista.tracks, n.opciones())[0]
    const r = { nota: 'A', dice: 'FLAC', es: 'FLAC', motivo: null, effKbps: 1000, marcas: [], recortes: 0, lufs: -12, duracion: 312, huella: encodeFingerprint(tuya) } as unknown as Revision
    const control = new ControlCalidad({ trabajo, carpeta, calidad: 'buena', revisar: async () => r, tuya: () => lista.tracks[0].reemplaza ?? null, huellaTuya: () => encodeFingerprint(tuya), buscaEstudio: () => !!fila.estudio })
    const t: TrackProgress = { artist: fila.artist, title: fila.title, state: 'bajado', percent: 100, detail: null, path: f, format: 'flac', fuente: 'ana', archivo: '@@a\\Soda Stereo\\El Último Concierto\\03 - De Musica Ligera (Live).flac' }
    control.ver([t]); await control.vacio()
    expect(t.calidad).toMatchObject({ estado: 'buena', motivo: null })
    expect(path.dirname(t.path!)).toBe(carpeta)
  })
})
