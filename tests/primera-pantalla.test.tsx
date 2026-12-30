// La primera pantalla de PAILA (Wizard.tsx, D239): encuentra la música sola, propone con cuál empezar y supone qué es cada carpeta. Quien no tiene
// música, viene de otra compu o quiere solo NAPIA tiene por dónde seguir (el autor, 25/12). Con React de verdad sobre un DOM mínimo
// (tests/dom-minimo.ts) y un programa de mentira que contesta datos inventados.
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { analyzeFolder } from '@paila/core/collections'
import { ponerIdioma } from '@paila/shared/idioma'
import type { LibraryStats } from '@paila/shared/tableview'
import type { LugarConMusica, MusicaEncontrada } from '@paila/shared/musica-encontrada'
import type { CarpetasRecien, FolderAnalysis, RootInfo, ScanStatus } from '@paila/shared/types'
import { pideMusica } from '../apps/paila/ui/src/marco'
import { Nodo, apretar, nodos, pagina, ventanaDe } from './dom-minimo'

const MUSICA = 'C:\\Users\\ana\\Music', TOSHIBA = 'E:\\Música vieja', disco = { ruta: 'E:\\', nombre: 'TOSHIBA', externo: true }
const lugar = (o: Partial<LugarConMusica>): LugarConMusica => ({ ruta: MUSICA, tipo: 'musica', temas: 2140, mas: false, disco: null, rekordbox: false, ...o })
const encontrada = (lugares: LugarConMusica[], o: Partial<MusicaEncontrada> = {}): MusicaEncontrada => ({ lugares, hayMas: false, sinMirar: [], discosVistos: true, ...o })
const DOS = encontrada([lugar({}), lugar({ ruta: TOSHIBA, tipo: 'carpeta', temas: 11_480, mas: true, disco })])
const analisis = (ruta: string, audio: number, o: Partial<FolderAnalysis> = {}): FolderAnalysis => ({ path: ruta, volumeLabel: '', volumeSerial: '', totals: { audio, files: audio, bytes: 1 }, suggestions: [], dudas: [], joins: [], ...o })
const stats = { counts: { todo: { n: 0 } }, discos: 0, artistas: 0, music: { problems: { no_tags: { count: 0 } } } } as unknown as LibraryStats

const paila = {
  encontrarMusica: vi.fn(async (): Promise<MusicaEncontrada> => DOS),
  analyzeFolder: vi.fn(async (p: string) => analisis(p, 10)),
  addRoot: vi.fn(async (p: string) => ({ id: p === MUSICA ? 1 : 2 })),
  recienAgregada: vi.fn(async () => {}), scanStart: vi.fn(async (): Promise<string | null> => null),
  pickFolder: vi.fn(async (): Promise<string | null> => null), carpetaNueva: vi.fn(async () => `${MUSICA}\\PAILA`), traerNapia: vi.fn(async () => {}),
  carpetasRecien: vi.fn(async (): Promise<CarpetasRecien | null> => null), contestarDuda: vi.fn(async (): Promise<CarpetasRecien | null> => null), recienVisto: vi.fn(async () => {}),
  getState: vi.fn(async () => ({ scan: { running: false, job: null } })), onScanStatus: () => () => {}, setEstilo: async () => {},
}
let doc: ReturnType<typeof pagina>
beforeAll(() => {
  doc = pagina(); (doc.documentElement as Nodo & { dataset: object }).dataset = {}
  vi.stubGlobal('window', ventanaDe(doc, paila)); vi.stubGlobal('document', doc); vi.stubGlobal('HTMLElement', Nodo); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('CustomEvent', class { constructor(public type: string, public o: object) {} })
})
afterAll(() => vi.unstubAllGlobals())
beforeEach(() => { for (const f of Object.values(paila)) if (vi.isMockFunction(f)) f.mockClear() })
let desmontar = async () => {}
afterEach(async () => { await desmontar(); ponerIdioma('es') })

async function montar(cual: 'Wizard' | 'InicioRecien', props: Record<string, unknown> = {}) {
  const { act, createElement } = await import('react')
  const { createRoot } = await import('react-dom/client')
  const Pantalla = (cual === 'Wizard' ? await import('../apps/paila/ui/src/Wizard') : await import('../apps/paila/ui/src/InicioRecien')).default as React.ComponentType<Record<string, unknown>>
  const caja = (doc.createElement as (t: string) => Nodo)('div'), raiz = createRoot(caja as unknown as HTMLElement)
  desmontar = async () => { await act(async () => { raiz.unmount() }); desmontar = async () => {} }
  const boton = (texto: string) => { const b = nodos(caja).find((n) => n.nodeName === 'BUTTON' && n.textContent.trim().startsWith(texto)); if (!b) throw new Error(`no hay un botón «${texto}» en: ${caja.textContent}`); return b }
  await act(async () => { raiz.render(createElement(Pantalla, props)) })
  return {
    texto: () => caja.textContent,
    tocar: (texto: string) => act(async () => { apretar(boton(texto)) }),
    dosVeces: (texto: string) => act(async () => { const b = boton(texto); apretar(b); apretar(b) }),
    tildar: (i: number, si: boolean) => act(async () => { apretar(nodos(caja).filter((n) => n.nodeName === 'INPUT')[i], 'onChange', { checked: si }) }),
  }
}
const primera = (mas: Record<string, unknown> = {}) => montar('Wizard', { primera: true, stats, scan: null, onDone: vi.fn(), onEmpezar: vi.fn(), ...mas })

describe('la primera pantalla', () => {
  it('muestra lo que encontró, con la carpeta Música elegida, y las tres salidas', async () => {
    const p = await primera()
    for (const x of ['Sacale la cera a tu música.', 'Encontré música en esta compu', '2.140 temas', 'Disco «TOSHIBA»', 'más de 11.000', 'disco externo', 'Empezar con Música', 'Está en otra carpeta…', 'Empezar no cambia ningún archivo tuyo.', 'Todavía no tengo música', 'Ya uso PAILA en otra compu', 'Solo quiero buscar y bajar música']) expect(p.texto()).toContain(x)
  })
  it('mientras busca se puede usar todo lo demás', async () => {
    paila.encontrarMusica.mockImplementationOnce(() => new Promise(() => {}))
    const p = await primera()
    for (const x of ['Buscando tu música', 'Está en otra carpeta…', 'Todavía no tengo música']) expect(p.texto()).toContain(x)
  })
  it('sin música lo dice y ofrece las cuatro salidas; si un disco no contestó, también lo dice y se puede buscar de nuevo', async () => {
    paila.encontrarMusica.mockImplementationOnce(async () => encontrada([], { sinMirar: ['E:\\'] }))
    const p = await primera()
    for (const x of ['No encontré música en esta compu', 'Está en otra carpeta', 'Todavía no tengo música', 'Ya uso PAILA en otra compu', 'Eso lo hace NAPIA.', 'No pude mirar E:\\']) expect(p.texto()).toContain(x)
    await p.tocar('Buscar de nuevo')
    expect(p.texto()).toContain('2.140 temas')
  })
  it('si no se pudo ver qué discos hay, no dice que los miró', async () => {
    paila.encontrarMusica.mockImplementationOnce(async () => encontrada([], { discosVistos: false }))
    const p = await primera()
    expect(p.texto()).toContain('No pude ver qué discos hay enchufados.')
    expect(p.texto()).not.toContain('y en los discos enchufados')
  })
  it('se eligen varias, o ninguna: el botón dice con cuál empieza', async () => {
    const p = await primera()
    await p.tildar(1, true); expect(p.texto()).toContain('Empezar con las 2')
    await p.tildar(0, false); expect(p.texto()).toContain('Empezar con el disco TOSHIBA')
    await p.tildar(1, false); expect(p.texto()).toContain('Elegí una carpeta')
    await expect(p.tocar('Elegí una carpeta')).rejects.toThrow('no se puede apretar')
  })
})

describe('empezar', () => {
  it('agrega la carpeta con lo que PAILA supone, protege lo dudoso, lo deja anotado para el Inicio y mira', async () => {
    const dudas = [{ rel: 'Golpes', name: 'Golpes', depth: 1, kind: 'produccion' as const, porque: 'cortos' as const, audio: 9, files: 9, bytes: 1, adentro: [] }]
    const carpeta = (rel: string, kind: 'musica' | 'produccion', reason = '') => ({ rel, name: rel, depth: 1, kind, reason, audio: 9, files: 9, bytes: 1 })
    paila.analyzeFolder.mockImplementationOnce(async (p) => analisis(p, 27, { suggestions: [carpeta('Golpes', 'musica'), carpeta('Rock', 'musica'), carpeta('Sample Packs', 'produccion', 'por el nombre')], dudas }))
    const onEmpezar = vi.fn(), p = await primera({ onEmpezar })
    await p.tocar('Empezar con Música')
    expect(paila.addRoot.mock.calls).toEqual([[MUSICA, [{ rel: 'Golpes', kind: 'produccion' }, { rel: 'Rock', kind: 'musica' }, { rel: 'Sample Packs', kind: 'produccion' }]]])
    expect(paila.recienAgregada).toHaveBeenCalledWith(1, dudas)
    expect(onEmpezar.mock.invocationCallOrder[0]).toBeLessThan(paila.addRoot.mock.invocationCallOrder[0]) // App tiene que saberlo antes: si no, saca la pantalla
    expect(paila.scanStart).toHaveBeenCalledTimes(1)
    expect(p.texto()).toContain('Mirando tu música')
    expect(p.texto()).toContain('de 27 temas')
  })
  it('doble clic no la agrega dos veces', async () => {
    const p = await primera()
    await p.dosVeces('Empezar con Música')
    expect(paila.addRoot).toHaveBeenCalledTimes(1)
    expect(paila.scanStart).toHaveBeenCalledTimes(1)
  })
  it('si una de las dos no se deja leer, entra la otra y dice cuál quedó afuera; si no entra ninguna, vuelve con el error', async () => {
    const roto = async (r: string) => { if (r === TOSHIBA) throw new Error("Error invoking remote method 'analyzeFolder': Error: el disco no está"); return analisis(r, 10) }
    paila.analyzeFolder.mockImplementationOnce(roto).mockImplementationOnce(roto)
    const p = await primera()
    await p.tildar(1, true); await p.tocar('Empezar con las 2')
    expect(paila.addRoot.mock.calls.map((c) => c[0])).toEqual([MUSICA])
    expect(p.texto()).toContain(`${TOSHIBA} quedó afuera: el disco no está`)
    await desmontar(); paila.addRoot.mockClear()
    paila.analyzeFolder.mockImplementationOnce(roto)
    const q = await primera()
    await q.tildar(0, false); await q.tildar(1, true); await q.tocar('Empezar con el disco TOSHIBA')
    expect(paila.addRoot).not.toHaveBeenCalled()
    expect(q.texto()).toContain('Encontré música en esta compu')
    expect(q.texto()).toContain('el disco no está')
  })
  it('la carpeta que elige la persona entra tildada, con su cuenta; la de adentro de otra no se suma a esa', async () => {
    paila.pickFolder.mockImplementationOnce(async () => `${MUSICA}\\Vinilos`)
    const p = await primera()
    await p.tocar('Está en otra carpeta')
    for (const x of ['Vinilos', '10 temas', 'la elegiste vos', 'Empezar con Vinilos']) expect(p.texto()).toContain(x)
    await p.tildar(1, true) // Música entera: Vinilos ya está adentro
    expect(p.texto()).toContain('Empezar con Música')
  })
  it('mientras mira cuenta lo que encuentra, y al terminar lo dice', async () => {
    const contado = { ...stats, counts: { todo: { n: 2140 }, produccion: { n: 300 } }, discos: 41, artistas: 130 } as unknown as LibraryStats
    const scan = { job: 'scan', running: true, toProbe: 2140, probed: 1312, found: 2140, outcome: null } as ScanStatus, onDone = vi.fn()
    const p = await primera({ stats: contado, scan, onDone })
    await p.tocar('Empezar con Música')
    for (const x of ['1.312', 'de 2.140 temas', '41 discos', '130 artistas', '300 samples y pistas sueltas']) expect(p.texto()).toContain(x)
    await p.tocar('Entrar a PAILA')
    expect(onDone).toHaveBeenCalledTimes(1)
    await desmontar()
    const q = await primera({ stats: contado, scan: { ...scan, running: false, outcome: 'ok' } })
    await q.tocar('Empezar con Música')
    expect(q.texto()).toContain('Ya miré tu música')
  })
})

describe('las salidas', () => {
  it('sin música: dice qué carpeta crea antes de crearla, y vacía entra directo', async () => {
    paila.analyzeFolder.mockImplementationOnce(async (r) => analisis(r, 0))
    const onDone = vi.fn(), p = await primera({ onDone })
    await p.tocar('Todavía no tengo música')
    expect(p.texto()).toContain('Se va a llamar PAILA y va adentro de tu carpeta Música.')
    expect(paila.carpetaNueva).not.toHaveBeenCalled()
    await p.tocar('Crear la carpeta y entrar')
    expect(paila.addRoot).toHaveBeenCalledTimes(1)
    expect(onDone).toHaveBeenCalledTimes(1)
  })
  it('si esa carpeta ya tenía música, no entra callada: la muestra', async () => {
    const onDone = vi.fn(), p = await primera({ onDone })
    await p.tocar('Todavía no tengo música'); await p.tocar('Crear la carpeta y entrar')
    expect(p.texto()).toContain('Empezar con PAILA')
    expect(onDone).not.toHaveBeenCalled()
  })
  it('de otra compu y NAPIA, con su explicación y la vuelta', async () => {
    const p = await primera()
    await p.tocar('Ya uso PAILA en otra compu')
    for (const x of ['Exportar todo', 'Elegir el archivo .paila…']) expect(p.texto()).toContain(x)
    await p.tocar('Volver'); await p.tocar('Solo quiero buscar y bajar música'); await p.tocar('Abrir NAPIA')
    expect(paila.traerNapia).toHaveBeenCalledTimes(1)
    await p.tocar('Volver')
    expect(p.texto()).toContain('Encontré música en esta compu')
  })
})

describe('agregar otra carpeta y ajustar una que ya está', () => {
  it('con PAILA ya andando no ofrece las salidas de la primera vez, se puede cancelar y pregunta qué es cada carpeta', async () => {
    const onCancel = vi.fn(), p = await montar('Wizard', { onDone: vi.fn(), onCancel })
    for (const x of ['Agregar otra carpeta', 'Elegir carpeta…', '¿Venís de otra compu?']) expect(p.texto()).toContain(x)
    expect(p.texto()).not.toMatch(/Todavía no tengo música|bajar música|Empezar con/)
    await p.tildar(1, true); await p.tocar('Seguir con el disco TOSHIBA')
    expect(p.texto()).toContain('Decime qué es cada carpeta')
    expect(paila.addRoot).not.toHaveBeenCalled()
    await p.tocar('Cancelar')
    expect(onCancel).toHaveBeenCalledTimes(1)
  })
  it('al ajustar va directo a la lista, con lo que ya había elegido; si no se deja leer, lo dice y se vuelve', async () => {
    const existing = { id: 1, path: MUSICA, rules: [{ rel: 'Golpes', kind: 'musica' }] } as unknown as RootInfo, onCancel = vi.fn()
    paila.analyzeFolder.mockImplementationOnce(async (r) => analisis(r, 9, { suggestions: [{ rel: 'Golpes', name: 'Golpes', depth: 1, kind: 'musica', reason: '', audio: 9, files: 9, bytes: 1 }], dudas: [{ rel: 'Golpes', name: 'Golpes', depth: 1, kind: 'produccion', porque: 'cortos', audio: 9, files: 9, bytes: 1, adentro: [] }] }))
    const p = await montar('Wizard', { existing, onDone: vi.fn(), onCancel })
    expect(paila.encontrarMusica).not.toHaveBeenCalled()
    await p.tocar('Guardar y volver a escanear')
    expect(paila.addRoot).toHaveBeenCalledWith(MUSICA, [{ rel: 'Golpes', kind: 'musica' }])
    await desmontar()
    paila.analyzeFolder.mockImplementationOnce(async () => { throw new Error('el disco no está') })
    const q = await montar('Wizard', { existing, onDone: vi.fn(), onCancel })
    expect(q.texto()).toContain('el disco no está')
    await q.tocar('Cancelar')
    expect(onCancel).toHaveBeenCalledTimes(1)
  })
})

describe('el Inicio, después de la primera vez (InicioRecien.tsx)', () => {
  const duda = { rootId: 1, rel: 'Golpes', nombre: 'Golpes', ruta: `${MUSICA}\\Golpes`, kind: 'produccion' as const, porque: 'cortos' as const, temas: 64 }
  const recien: CarpetasRecien = { tipos: [{ kind: 'musica', temas: 1820 }, { kind: 'produccion', temas: 300 }], dudas: [duda], afuera: [`${MUSICA}\\PIONEER`], carpetas: [{ id: 1 } as RootInfo] }
  it('si no es la primera vez, no se dibuja nada', async () => {
    expect((await montar('InicioRecien')).texto()).toBe('')
  })
  it('muestra cómo separó las carpetas, lo dudoso y lo que no mira; «Es música» lo cambia y «Listo» lo saca', async () => {
    paila.carpetasRecien.mockImplementationOnce(async () => recien); paila.contestarDuda.mockImplementationOnce(async () => ({ ...recien, dudas: [] }))
    const p = await montar('InicioRecien')
    for (const x of ['Música 1.820', 'Producción (samples y packs) 300', 'nunca se renombran', '¿Qué es «Golpes»?', '64 archivos', 'No mira «PIONEER»', 'Cambiar qué es cada una', 'Probar la']) expect(p.texto()).toContain(x)
    await p.tocar('Es música')
    expect(paila.contestarDuda).toHaveBeenCalledWith(1, 'Golpes', 'musica')
    expect(p.texto()).not.toContain('Golpes')
    await p.tocar('Listo')
    expect(paila.recienVisto).toHaveBeenCalledTimes(1)
    expect(p.texto()).toBe('')
  })
  it('el Inicio la muestra con un solo renglón', () => {
    expect(fs.readFileSync(path.join(__dirname, '..', 'apps/paila/ui/src/Home.tsx'), 'utf8').match(/<InicioRecien \/>/g)).toHaveLength(1)
  })
})

describe('lo que ya andaba', () => {
  it('una carpeta que no se deja leer da un error que se entiende: no se toma por vacía', async () => {
    await expect(analyzeFolder(path.join(__dirname, 'no-existe-esta-carpeta'))).rejects.toThrow(/^No se pudo leer esa carpeta: (?!.*ENOENT)/)
  })
  it('sin ningún tema, la Bandeja se ve igual: por ahí entra el primero que baja NAPIA', () => {
    expect(pideMusica('inbox')).toBe(false)
    expect(pideMusica('sonido')).toBe(true)
  })
  it('ningún texto manda a agregar carpetas abajo a la izquierda: el «+» está abajo a la derecha', () => {
    const dir = path.join(__dirname, '..', 'apps', 'paila', 'ui', 'src')
    const malos = fs.readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f) && /otra carpeta \(abajo a la izquierda|another folder \(bottom left|«Tus discos», abajo/.test(fs.readFileSync(path.join(dir, f), 'utf8')))
    expect(malos).toEqual([])
  })
})
