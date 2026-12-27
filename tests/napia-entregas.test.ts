// NAPIA, cómo se sabe qué se entregó de la carpeta entera de un disco cuando algo sale mal (E205, revisión del 26/12): un pendiente viejo no
// se queda con el archivo de otro disco, un índice dañado conserva lo que se lee, uno tomado por otro programa se espera (y si sigue
// tomado, no se baja), y siempre se confirma antes de seguir tema por tema. Con el sockseek de mentira y uno contado a mano.
// La lógica: packages/core/sockseek/indice-anotar.ts y entregas.ts. Los cortes de golpe, uno por uno: tests/napia-carpeta-corte.test.ts.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { anotarEnLista, rutasTrabajo, yaEntregados } from '@paila/core/sockseek/carpetas'
import { bajarCarpetaEntera, bajarCarpetasDeLista, discosDeLista, listaDeDisco, type CarpetaDeps } from '@paila/core/sockseek/disco-correr'
import { entregarEnLista } from '@paila/core/sockseek/entregas'
import { confirmarEntregas } from '@paila/core/sockseek/indice-anotar'
import type { NapiaList } from '@paila/shared/napia'
import { Carpeta, listaTemaPorTema, tema } from './napia-disco-ayuda'

const TITULOS = ['Uno', 'Dos', 'Tres'], ARCHIVOS = TITULOS.map((t, i) => `0${i + 1} - ${t}.flac`)
const DISCO = listaDeDisco({ artista: 'Virus', titulo: 'Locura', edicion: { fuente: 'musicbrainz', id: 'v', artista: 'Virus', titulo: 'Locura', anio: '1985', pais: 'AR', formato: 'CD', temas: 3, tipo: 'Album' } }, TITULOS.map((t, i) => tema(i + 1, t, 'Virus')))
let base = ''
beforeEach(() => { base = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-entregas-')) })
afterEach(() => { vi.restoreAllMocks(); fs.rmSync(base, { recursive: true, force: true }) })
const datos = () => path.join(base, 'datos'), salida = () => path.join(base, 'NAPIA'), indiceDe = (n = DISCO.name) => rutasTrabajo(datos(), n).indice
const enLista = () => (fs.existsSync(salida()) ? fs.readdirSync(salida()).sort() : [])
const ya = (n?: string) => [...yaEntregados(indiceDe(n), TITULOS.map((t, i) => tema(i + 1, t, 'Virus')))]
const falla = (code: string) => Object.assign(new Error(`${code}: tomado`), { code })
const poner = (f: string, x = 'x') => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, x); return f }
/** Lo que deja un corte justo antes o justo después de mover: anotado como pendiente, con el archivo o sin él. */
const pendiente = (t: string, i: number, esta: boolean) => { const f = path.join(salida(), ARCHIVOS[i]); if (esta) poner(f); anotarEnLista(indiceDe(), { artist: 'Virus', title: t, path: f, porEntregar: true }) }

/** Manda la carpeta de ese disco, o ninguna si nadie la tiene. */
const manda = (de: (csv: string) => string[] | null, pedidas: string[] = []): CarpetaDeps['correr'] => (csv, trabajo, _i, avance) => {
  const c = new Carpeta('x'), dir = path.join(trabajo, path.basename(csv, '.csv')), archivos = de(path.basename(csv))
  pedidas.push(path.basename(csv, '.csv'))
  const done = (async () => {
    await null
    if (!archivos) return { cancelled: false }
    c.pide(...archivos.map((f, i): [string, number] => [f, 1000 + i]))
    for (const [i, f] of archivos.entries()) { c.llega(1000 + i, 50); poner(path.join(dir, f), `${path.basename(csv)} ${f}`); c.termina(f); avance?.(c.p) }
    return { cancelled: false }
  })()
  return { done, progress: c.p, cancel: async () => {} }
}
const deps = (correr: CarpetaDeps['correr'], mas: Partial<CarpetaDeps> = {}): CarpetaDeps => ({ datos: datos(), carpeta: salida(), correr, ...mas })

const temaPorTema = (alCorrer = () => {}) => listaTemaPorTema(DISCO, datos(), alCorrer)

describe('un pendiente viejo no se queda con el archivo de otro', () => {
  it('se cortó entregando el Intro de A, y al retomar nadie tiene A: B y C llegan con su Intro, y el de A sigue faltando', async () => {
    const lista: NapiaList = { name: 'Mi lista', source: 'x', skipped: [], tracks: ['A', 'B', 'C'].flatMap((d) => ['Intro', `Dos ${d}`, `Tres ${d}`].map((t) => ({ artist: `Banda ${d}`, title: t, album: `Disco ${d}`, duration: null }))) }
    const ind = indiceDe(lista.name), destino = path.join(salida(), '01 - Intro.flac'), pedidas: string[] = []
    fs.mkdirSync(salida(), { recursive: true })
    anotarEnLista(ind, { artist: 'Banda A', title: 'Intro', path: destino, porEntregar: true })
    const archivos = (csv: string) => { const d = /Disco (.)/.exec(csv)![1]; return d === 'A' ? null : ['01 - Intro.flac', `02 - Dos ${d}.flac`, `03 - Tres ${d}.flac`] }
    await bajarCarpetasDeLista(lista, discosDeLista(lista.tracks, 3), deps(manda(archivos, pedidas)))
    expect(pedidas.some((p) => p.includes('Disco C'))).toBe(true)
    const llego = (d: string) => [...yaEntregados(ind, [tema(1, 'Intro', `Banda ${d}`)])].length
    expect([llego('A'), llego('B'), llego('C')]).toEqual([0, 1, 1])
  })
  it('en ese lugar había llegado otro tema que ya no está (PAILA lo llevó): el que se corta ahí se cuenta como llegado', () => {
    const f = path.join(salida(), ARCHIVOS[0])
    anotarEnLista(indiceDe(), { artist: 'Otro', title: 'Viejo', path: f })
    pendiente('Uno', 0, true)
    confirmarEntregas(indiceDe())
    expect(ya()).toEqual([1])
    expect([...yaEntregados(indiceDe(), [tema(1, 'Viejo', 'Otro')])]).toEqual([])
  })
  it('el pendiente cuyo archivo no está se olvida; con el disco desenchufado, no', async () => {
    pendiente('Uno', 0, false)
    expect((await temaPorTema()).Uno).toBe('bajado')
    fs.rmSync(indiceDe()); pendiente('Uno', 0, true)
    fs.renameSync(salida(), `${salida()}-desenchufado`) // al reabrir NAPIA no estaba
    await expect(bajarCarpetaEntera(DISCO, deps(manda(() => null)))).resolves.toMatchObject({ llegaron: 0 })
    fs.renameSync(`${salida()}-desenchufado`, salida()) // y se enchufó antes de seguir tema por tema
    expect(await temaPorTema()).toEqual({ Uno: 'yaEstaba', Dos: 'bajado', Tres: 'bajado' })
  }, 30_000)
})

describe('un índice dañado conserva lo que se lee', () => {
  const tres = () => { for (const [i, t] of TITULOS.entries()) anotarEnLista(indiceDe(), { artist: 'Virus', title: t, path: poner(path.join(salida(), ARCHIVOS[i])) }) }
  it('con ceros al final (un corte de luz): los tres siguen anotados, y el que se suma también', () => {
    tres(); fs.appendFileSync(indiceDe(), '\0'.repeat(300))
    expect(ya()).toEqual([1, 2, 3])
    anotarEnLista(indiceDe(), { artist: 'Virus', title: 'Cuatro', path: poner(path.join(salida(), '04.flac')) })
    expect(ya()).toEqual([1, 2, 3])
    expect([...yaEntregados(indiceDe(), [tema(4, 'Cuatro', 'Virus')])]).toEqual([4])
    expect(fs.readFileSync(indiceDe(), 'utf8')).not.toContain('\0')
  })
  it('con el último renglón cortado y ceros: ese se pierde, los otros no', () => {
    tres()
    const t = fs.readFileSync(indiceDe(), 'utf8'); fs.writeFileSync(indiceDe(), t.slice(0, t.lastIndexOf('Tres') + 2) + '\0'.repeat(50))
    anotarEnLista(indiceDe(), { artist: 'Virus', title: 'Cuatro', path: poner(path.join(salida(), '04.flac')) })
    expect(ya()).toEqual([1, 2])
  })
  it('con la cabeza cortada no se puede leer: queda aparte y se empieza de nuevo, con el tema anotado', () => {
    fs.mkdirSync(path.dirname(indiceDe()), { recursive: true }); fs.writeFileSync(indiceDe(), 'filepath,artist,alb')
    anotarEnLista(indiceDe(), { artist: 'Virus', title: 'Uno', path: poner(path.join(salida(), ARCHIVOS[0])) })
    expect(ya()).toEqual([1])
    const aparte = fs.readdirSync(path.dirname(indiceDe())).filter((f) => f.includes('.roto-'))
    expect(aparte.map((f) => fs.readFileSync(path.join(path.dirname(indiceDe()), f), 'utf8'))).toEqual(['filepath,artist,alb'])
  })
})

/** El índice no se deja abrir las primeras `veces` veces: para leerlo (`r`) o para escribirlo (`w`). */
function tomado(modo: 'r' | 'w', veces: number) {
  let n = 0
  const mio = (p: unknown) => String(p).startsWith(indiceDe()), leer = fs.readFileSync, abrir = fs.openSync
  if (modo === 'r') vi.spyOn(fs, 'readFileSync').mockImplementation(((p: string, ...r: unknown[]) => { if (mio(p) && n++ < veces) throw falla('EBUSY'); return (leer as (...x: unknown[]) => unknown)(p, ...r) }) as never)
  else vi.spyOn(fs, 'openSync').mockImplementation(((p: string, ...r: unknown[]) => { if (mio(p) && r[0] === 'w' && n++ < veces) throw falla('EPERM'); return (abrir as (...x: unknown[]) => number)(p, ...r) }) as never)
}

describe('el índice tomado por otro programa', () => {
  it.each([['r', 'leer'], ['w', 'escribir']] as const)('un rato (%s, no se deja %s): espera, y la carpeta sigue sin repetir nada', async (modo, _que) => {
    pendiente('Uno', 0, true)
    tomado(modo, 5)
    expect(await bajarCarpetaEntera(DISCO, deps(manda(() => ARCHIVOS)))).toMatchObject({ llegaron: 2, yaEstaban: ['virus|uno'] })
    expect(enLista()).toEqual(ARCHIVOS)
  }, 30_000)
  it.each([['r'], ['w']] as const)('todo el tiempo (%s): no baja nada, ni la carpeta ni tema por tema, y el error sale', async (modo) => {
    pendiente('Uno', 0, true)
    tomado(modo, Infinity)
    const pedidas: string[] = []
    let corridas = 0
    await expect(bajarCarpetaEntera(DISCO, deps(manda(() => ARCHIVOS, pedidas)))).rejects.toThrow('tomado')
    await expect(temaPorTema(() => { corridas++ })).rejects.toThrow('tomado')
    expect([pedidas, corridas, enLista()]).toEqual([[], 0, [ARCHIVOS[0]]])
  }, 30_000)
})

describe('un disco con el mismo tema dos veces', () => {
  it.each([['01 - Taxman (Mono).flac', '03 - Taxman (Stereo).flac'], ...['Taxman (Remastered 2009)', 'Taxman - Remastered 2009', 'Taxman Stereo', 'Virus - Taxman', 'Taxman (Stereo) (Remastered)'].map((t) => ['01 - Taxman.flac', `03 - ${t}.flac`]), ['Virus - Locura - 01 - Taxman.flac', 'Virus - Locura - 03 - Taxman.flac']])('%s y %s: bajarlo otra vez no repite ninguno', async (uno, tres) => {
    const lista: NapiaList = { ...DISCO, tracks: ['Taxman', 'Dosis', 'Taxman'].map((title, i) => ({ ...DISCO.tracks[i], title })) }, archivos = [uno, '02 - Dosis.flac', tres]
    expect(await bajarCarpetaEntera(lista, deps(manda(() => archivos)))).toMatchObject({ llegaron: 3 })
    await bajarCarpetaEntera(lista, deps(manda(() => archivos)))
    expect(enLista()).toEqual([...archivos].sort())
  }, 30_000)
  const anotado = (artist: string, title: string, f: string) => anotarEnLista(indiceDe(), { artist, title, path: poner(path.join(salida(), f)) })
  it('si falta uno de los dos, el archivo de otro título o de otro artista no lo tapa', () => {
    anotado('Virus', 'Taxman', '01 - Taxman.flac'); anotado('Virus', 'Taxman (Mono)', '04 - Taxman (Mono).flac'); anotado('Banda B', 'Taxman', '05 - Taxman (Remastered).flac')
    for (const f of ['._01 - Taxman.flac', '01 - Taxman.lrc']) poner(path.join(salida(), f)) // lo que deja la Mac en un disco ExFAT, y una letra
    expect([...yaEntregados(indiceDe(), ['Taxman', 'Dosis', 'Taxman', 'Taxman (Mono)'].map((t, i) => tema(i + 1, t, 'Virus')))]).toEqual([1, 4])
  })
})

describe('entregar un tema', () => {
  const entregar = (nombre = ARCHIVOS[0]) => entregarEnLista(indiceDe(), { artist: 'Virus', title: 'Uno' }, path.join(base, 'trabajo.flac'), salida(), nombre)
  const mio = (p: unknown) => String(p).startsWith(salida())
  /** La música en otro disco. `alRenombrar`: lo que pasa al darle el nombre final a la copia. */
  const otroDisco = (alRenombrar = () => {}) => { const real = fs.renameSync; vi.spyOn(fs, 'renameSync').mockImplementation((a, b) => { if (mio(a) !== mio(b)) throw falla('EXDEV'); if (mio(b)) alRenombrar(); real(a, b) }) }
  it('no se pudo confirmar ni devolver: el archivo quedó en su lugar, y se cuenta como llegado', async () => {
    poner(path.join(base, 'trabajo.flac'))
    let movido = false
    const mover = fs.renameSync, abrir = fs.openSync
    vi.spyOn(fs, 'renameSync').mockImplementation((a, b) => { if (mio(a)) throw falla('EBUSY'); mover(a, b); if (mio(b)) movido = true })
    vi.spyOn(fs, 'openSync').mockImplementation(((p: string, ...r: unknown[]) => { if (movido && String(p).startsWith(indiceDe())) throw falla('EPERM'); return (abrir as (...x: unknown[]) => number)(p, ...r) }) as never)
    expect(entregar()).toBe(path.join(salida(), ARCHIVOS[0]))
    vi.restoreAllMocks()
    expect(await temaPorTema()).toEqual({ Uno: 'yaEstaba', Dos: 'bajado', Tres: 'bajado' })
  }, 30_000)
  it('a otro disco, con el antivirus un instante encima de la copia: prueba de nuevo', () => {
    poner(path.join(base, 'trabajo.flac'))
    let n = 0
    otroDisco(() => { if (n++ < 2) throw falla('EBUSY') })
    entregar()
    expect(enLista()).toEqual([ARCHIVOS[0]])
  })
  it('a otro disco, un nombre de 250 letras entra igual', () => {
    poner(path.join(base, 'trabajo.flac'))
    otroDisco()
    const largo = `${'a'.repeat(245)}.flac`
    entregar(largo)
    expect(enLista()).toEqual([largo])
  })
})
