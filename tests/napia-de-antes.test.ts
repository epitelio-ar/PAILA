// «Llegado» es que está en la carpeta y nunca se avisó (core/sockseek/de-antes.ts), no que lo bajó esta pasada: después de un apagón, o
// cuando un archivo que estaba en uso pasa recién al pedir la lista de nuevo. Y lo que llegó buscado solo por el título queda anotado con
// su artista: pedido otra vez no se baja dos veces. Con NAPIA entera (tests/napia-entera.ts) y el sockseek de mentira: sin red ni sonido.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EntradaHistorial, NapiaList, TandaItem, TrackProgress } from '@paila/shared/napia'
import { contarTanda, contarTemas } from '@paila/shared/napia-cuantos'
import { rutasTrabajo } from '@paila/core/sockseek/carpetas'
import { llegadosSinAvisar } from '@paila/core/sockseek/de-antes'
import { contarFines, faltaSuFin, finDe, finesGuardados } from '@paila/core/sockseek/fines'
import { conSuArchivo, ponerComoSePidio } from '@paila/core/sockseek/indice-anotar'
import { parseIndex } from '@paila/core/sockseek/indexcsv'
import { abrir, bajados, guion, hasta, lista } from './napia-entera'

type Napia = Awaited<ReturnType<typeof abrir>>
const termino = (n: Napia) => hasta(() => { const it = n.tanda().items.at(-1); return it?.estado === 'terminada' && !n.estado().running }, 25_000)
const pedir = async (n: Napia, l: NapiaList) => { n.pide('sumarATanda', l); n.pide('start'); await termino(n) }
/** Quién tiene cada tema. */
const gente = (f: Record<string, [string, string?][]>) => {
  const src = path.join(guion.datos, 'gente'); fs.mkdirSync(src, { recursive: true })
  guion.env.FALSO_FUENTES = JSON.stringify(Object.fromEntries(Object.entries(f).map(([t, us]) => [t, us.map(([u, que]) => { const a = path.join(src, `${t}-${u}.flac`); fs.writeFileSync(a, `${t} ${u}`); return [u, a, ...(que ? [que] : [])] })])))
  guion.env.FALSO_JOBS = '1'
}
/** Lo que dice cada uno: el fin que lee PAILA, el Historial y la barra. Tienen que decir lo mismo. */
const dicen = (n: Napia) => {
  const h = n.historial(), c = contarTemas(h), b = contarTanda(n.tanda().items, h)
  expect([b.bajados, b.noConseguidos]).toEqual([c.bajados, c.noConseguidos])
  const f = finDe(h[0]); return { bajados: c.bajados, faltan: c.noConseguidos, fin: [f.bajados, f.deAntes ?? 0, !!f.porCorte, f.sinConseguir] }
}
afterEach(() => { vi.restoreAllMocks() })

describe('llegó y nadie lo había dicho', () => {
  it('se deja leer pero no mover, y pasa al pedir la lista de nuevo: es un bajado y ya no falta', async () => {
    const n = await abrir(); gente({ Uno: [['ana']] })
    let tomado = true
    const mover = fs.renameSync
    vi.spyOn(fs, 'renameSync').mockImplementation((a, b) => { if (tomado && String(a).endsWith('.flac')) throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' }); mover(a, b) })
    await pedir(n, lista('Rock', 'Uno'))
    expect([bajados('Rock'), dicen(n)]).toEqual([[], { bajados: 0, faltan: 1, fin: [0, 0, false, 1] }])
    tomado = false
    await pedir(n, lista('Rock', 'Uno'))
    expect(n.estado().tracks[0].state).toBe('yaEstaba')
    expect([bajados('Rock').length, dicen(n)]).toEqual([1, { bajados: 1, faltan: 0, fin: [1, 1, false, 0] }])
    // y una sola vez: la tercera no tiene nada para decir
    await pedir(n, lista('Rock', 'Uno'))
    expect(dicen(n)).toEqual({ bajados: 1, faltan: 0, fin: [0, 0, false, 0] })
    await n.napia.cancel()
  }, 60_000)

  it('con el Historial borrado cuenta otra vez, sin nombrar un corte', async () => {
    const n = await abrir(); gente({ Uno: [['ana']], Dos: [['ana']] })
    await pedir(n, lista('Rock', 'Uno')); n.pide('vaciarHistorial')
    await pedir(n, lista('Rock', 'Uno', 'Dos'))
    expect(dicen(n)).toEqual({ bajados: 2, faltan: 0, fin: [2, 1, false, 0] })
    await n.napia.cancel()
  }, 60_000)
})

describe('de dónde sale', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-de-antes-')), trabajo = path.join(dir, 'trabajo'), carpeta = path.join(dir, 'Rock'), indice = path.join(dir, 'rock.csv')
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }) })
  const armar = (filas: [string, string, string][]) => { for (const d of [trabajo, carpeta]) fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(indice, ['filepath,artist,album,title,length,tracktype,state,failurereason', ...filas.map(([f, a, t]) => `${f},${a},,${t},-1,0,1,0`)].join('\n') + '\n') }
  const archivo = (d: string, n: string) => { const f = path.join(d, n); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(f, n); return f.replace(/\\/g, '/') }
  const it_ = (mas: Partial<TandaItem> = {}) => ({ list: lista('Rock', 'Uno', 'Dos', 'Tres'), folder: carpeta, ...mas }) as TandaItem
  const fila = (title: string, mas: object = {}) => ({ artist: 'Virus', title, state: 'yaEstaba', path: null, detail: null, ...mas }) as unknown as TrackProgress
  const ver = (it: TandaItem, tracks: TrackProgress[], historial: EntradaHistorial[] | null = []) => { const r = llegadosSinAvisar(it, tracks, { indice, trabajo, historial }); return [r.temas.map((t) => t.title), r.porCorte] }

  it('lo que PAILA ya escaneó no tiene fila (NAPIA no lo pide de nuevo) y cuenta igual', () => {
    armar([[archivo(carpeta, 'uno.flac'), 'Virus', 'Uno'], [archivo(carpeta, 'dos.flac'), 'Virus', 'Dos']])
    expect(ver(it_({ retomada: true }), [fila('Tres', { state: 'noEncontrado' })])).toEqual([['Uno', 'Dos'], true])
  })
  it('sin corte, lo que ya no está en la carpeta o sigue en la de trabajo no llegó; con el corte vale lo que ya pasaste a tu música', () => {
    const uno = archivo(carpeta, 'uno.flac'), dos = path.join(carpeta, 'dos.flac'), tres = archivo(trabajo, 'tres.flac')
    armar([[uno, 'Virus', 'Uno'], [dos, 'Virus', 'Dos'], [tres, 'Virus', 'Tres']])
    const filas = [fila('Uno', { path: uno }), fila('Dos', { path: dos }), fila('Tres', { path: tres })]
    expect(ver(it_(), filas)).toEqual([['Uno'], false]); expect(ver(it_({ retomada: true }), filas)).toEqual([['Uno', 'Dos'], true])
  })
  it('el índice quedó diciendo la carpeta de trabajo de algo que ya había pasado: se lo encuentra en la carpeta', () => {
    archivo(carpeta, 'uno.flac'); const vieja = path.join(trabajo, 'uno.flac')
    armar([[vieja, 'Virus', 'Uno']])
    const r = llegadosSinAvisar(it_({ retomada: true, yaHabia: true }), [fila('Uno', { path: vieja })], { indice, trabajo, historial: [] })
    expect(r).toEqual({ temas: [{ artist: 'Virus', title: 'Uno', path: path.join(carpeta, 'uno.flac') }], porCorte: false })
  })
  it('lo ya avisado, como llegado o para escuchar, no se repite; y con el Historial tomado no se inventa', () => {
    const uno = archivo(carpeta, 'uno.flac'), dos = archivo(carpeta, 'dos.flac'); armar([])
    const filas = [fila('Uno', { path: uno }), fila('Dos', { path: dos })], t = (title: string) => ({ artist: 'Virus', title, path: null })
    const e = { lista: 'rock', bajados: 1, llegaron: [t('Uno')], faltan: [], paraEscuchar: [t('Dos')] } as unknown as EntradaHistorial
    expect(ver(it_(), filas, [e])).toEqual([[], false]); expect(ver(it_(), filas, null)).toEqual([[], false])
    expect(ver(it_(), filas, [{ ...e, lista: 'Otra' }])).toEqual([['Uno', 'Dos'], false])
  })
  it('una fila sin artista se anota como se pidió solo si se sabe, por la ruta, de quién es ese archivo', () => {
    const f = archivo(carpeta, 'x.flac'), T = (artist: string, path?: string) => ({ artist, title: 'Uno', path }), arts = () => parseIndex(fs.readFileSync(indice, 'utf8')).map((r) => r.artist)
    armar([[f, '', 'Uno']]); expect([ponerComoSePidio(indice, [T('Virus')]), arts()]).toEqual([0, ['']]) // el título solo no alcanza
    expect([ponerComoSePidio(indice, [T('Virus'), T('Soda', f)]), arts()]).toEqual([1, ['Soda']])
    // si el tema ya está anotado con su archivo, esa fila no se toca
    armar([[f, '', 'Uno'], [archivo(carpeta, 'y.flac'), 'Virus', 'Uno']]); expect([ponerComoSePidio(indice, [T('Virus', f)]), arts()]).toEqual([0, ['', 'Virus']])
  })
  it('de quién es cada archivo lo dice el Historial: el último que llegó ahí, y si sigue estando', () => {
    const f = archivo(carpeta, 'x.flac'), g = archivo(carpeta, 'g.flac'), t = (artist: string) => ({ artist, title: 'Uno' }), l = (artist: string, path: string | null) => ({ artist, title: 'uno ', path })
    expect(conSuArchivo([t('Virus'), t('Soda')], [l('virus', f), l('Virus', null)])).toEqual([{ ...t('Virus'), path: f }])
    expect(conSuArchivo([t('Virus')], [l('Soda', f), l('Virus', f), l('Virus', g)])).toEqual([{ ...t('Virus'), path: g }])
    expect(conSuArchivo([t('Virus')], [l('Virus', path.join(carpeta, 'no está.flac'))])).toEqual([])
  })
})

describe('buscado solo por el título', () => {
  const Q: Record<string, object> = { ana: { nota: 'F', effKbps: 128, motivo: 'sinPerdidaFalso', es: 'un MP3 disfrazado' }, beto: { nota: 'A+', effKbps: 1411 } }
  const revisar = async (f: string) => ({ dice: '', es: '', motivo: null, marcas: [], recortes: 0, lufs: -10, duracion: 100, ms: 1, canales: 2, parecido: 1, ...Q[fs.readFileSync(f, 'utf8').split(' ')[1]] })
  const filas = () => parseIndex(fs.readFileSync(rutasTrabajo(guion.datos, 'Rock').indice, 'utf8'))

  it('la copia buena queda anotada con su artista: pedida de nuevo, «ya estaba» y no se baja otra vez', async () => {
    guion.revisar = revisar; const n = await abrir(); gente({ Uno: [['ana'], ['beto', 'titulo']] })
    await pedir(n, lista('Rock', 'Uno'))
    expect(n.estado().tracks[0]).toMatchObject({ state: 'bajado', fuente: 'beto' })
    expect(filas().filter((r) => r.path).map((r) => [r.artist, r.title])).toEqual([['Virus', 'Uno']])
    const una = bajados('Rock'); expect(una).toHaveLength(1)
    await pedir(n, lista('Rock', 'Uno'))
    expect([n.estado().tracks[0].state, bajados('Rock')]).toEqual(['yaEstaba', una])
    await n.napia.cancel()
  }, 60_000)

  it('un índice de antes, que ya la tenía sin artista, se arregla al pedirla', async () => {
    guion.revisar = revisar; const n = await abrir(); gente({ Uno: [['ana'], ['beto', 'titulo']] })
    await pedir(n, lista('Rock', 'Uno'))
    const f = rutasTrabajo(guion.datos, 'Rock').indice, una = bajados('Rock')
    fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replaceAll(',Virus,', ',,')); expect(filas().every((r) => !r.artist)).toBe(true)
    const antes = guion.corridas
    await pedir(n, lista('Rock', 'Uno'))
    expect([n.estado().tracks[0].state, bajados('Rock'), guion.corridas - antes]).toEqual(['yaEstaba', una, 1]) // en la primera: no buscó nada
    await n.napia.cancel()
  }, 60_000)

  it('la lista cambió: el mismo título de otro artista no se da por llegado, se baja', async () => {
    guion.revisar = revisar; const n = await abrir(); gente({ Uno: [['ana'], ['beto', 'titulo']] })
    await pedir(n, lista('Semanal', 'Uno'))
    const f = rutasTrabajo(guion.datos, 'Semanal').indice, una = bajados('Semanal')
    fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replaceAll(',Virus,', ',,'))
    const otra = lista('Semanal', 'Uno'); otra.tracks[0].artist = 'Soda'
    await pedir(n, otra)
    expect(n.estado().tracks[0]).toMatchObject({ artist: 'Soda', state: 'bajado' })
    expect([una.length, bajados('Semanal').length, n.historial()[0].llegaron.map((t) => t.artist)]).toEqual([1, 2, ['Soda']])
    await n.napia.cancel()
  }, 60_000)

  it('si ese índice se deja leer y no escribir, la lista sigue sin el arreglo', async () => {
    guion.revisar = revisar; const n = await abrir(); gente({ Uno: [['ana'], ['beto', 'titulo']] })
    await pedir(n, lista('Rock', 'Uno'))
    const f = rutasTrabajo(guion.datos, 'Rock').indice
    fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replaceAll(',Virus,', ',,'))
    const mover = fs.renameSync; let veces = 0
    vi.spyOn(fs, 'renameSync').mockImplementation((a, b) => { if (path.resolve(String(b)) === path.resolve(f) && guion.corridas < 1) { veces++; throw Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' }) } mover(a, b) })
    guion.corridas = 0
    await pedir(n, lista('Rock', 'Uno'))
    expect([veces > 0, guion.corridas > 0, n.estado().tracks[0].state]).toEqual([true, true, 'bajado'])
    await n.napia.cancel()
  }, 60_000)
})

describe('se corta justo entre el Historial y el aviso', () => {
  const fines = () => finesGuardados(guion.datos).leer().map((f) => [f.lista, f.bajados])
  it('al abrir NAPIA el aviso sale, con lo que llegó y una sola vez', async () => {
    let n = await abrir(); gente({ Uno: [['ana']], Dos: [['ana']] })
    const foto = guion.fotoAlAvisar = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-foto-'))
    await pedir(n, lista('Rock', 'Uno', 'Dos')); await n.napia.cancel()
    expect(fines()).toEqual([['Rock', 2]])
    fs.rmSync(guion.datos, { recursive: true, force: true }); fs.renameSync(foto, guion.datos) // así quedó el disco
    expect([finesGuardados(guion.datos).leer(), n.historial().length]).toEqual([[], 1])
    n = await abrir(); expect(fines()).toEqual([['Rock', 2]])
    // la lista había quedado bajando: sigue, no baja nada y no lo cuenta otra vez
    await termino(n)
    expect(fines()).toEqual([['Rock', 2], ['Rock', 0]]); expect(contarFines(finesGuardados(guion.datos).leer(), n.historial)).toMatchObject({ bajados: 2, sinConseguir: 0 })
    await n.napia.cancel(); n = await abrir(); expect(fines()).toHaveLength(2); await n.napia.cancel()
  }, 60_000)
  it('no inventa avisos: ni de una entrada de antes, ni de una vieja cuyo aviso ya no se guarda', () => {
    const e = { id: 'a', fin: new Date(5000).toISOString(), conFin: true } as EntradaHistorial, f = (entrada: string, hora: number) => ({ lista: 'x', entrada, hora }) as never
    expect([faltaSuFin([], e), faltaSuFin([f('z', 4000)], e)]).toEqual([true, true])
    expect([faltaSuFin([f('a', 5000)], e), faltaSuFin([f('z', 9000)], e), faltaSuFin([], { ...e, conFin: undefined }), faltaSuFin([], undefined)]).toEqual([false, false, false, false])
  })
})
