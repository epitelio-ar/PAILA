// napia.json tomado por otro programa al abrir NAPIA (E211, 23/12): antes, el primer guardado dejaba solo lo nuevo y se perdían la carpeta,
// las opciones, lo compartido y la clave de AcoustID. Con las piezas de verdad de los ajustes (apps/napia/electron/ajustes.ts,
// compartir.ts y huellas.ts) y del arranque de una lista (arranque.ts); Electron y los programas son de mentira.
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EstadoClaveAcoustid, EstadoCompartir, NapiaOptions } from '@paila/shared/napia'
import { escenario, type Datos } from './napia-cuenta-electron'
import { tomar } from './archivo-tomado'

const datos = vi.hoisted((): Datos => ({ carpeta: '', userData: null, empaquetada: true, listo: Promise.resolve(), canales: new Map(), lanzados: [], hijos: new Map() }))
vi.mock('electron', async () => (await import('./napia-cuenta-electron')).electron(datos))
vi.mock('node:child_process', async (original) => (await import('./napia-cuenta-electron')).procesos(datos, await original()))
const e = escenario(datos)
beforeEach(() => { e.empezar(); return () => e.terminar() })
afterEach(() => { vi.restoreAllMocks() })
afterAll(() => e.limpiar())

const archivo = () => path.join(datos.carpeta, 'NAPIA', 'napia.json')
const guardado = () => JSON.parse(fs.readFileSync(archivo(), 'utf8')) as Record<string, unknown>
const pide = <R,>(canal: string, ...a: unknown[]) => datos.canales.get(`napia:${canal}`)!(null, ...a) as R
async function abrir() {
  vi.resetModules(); datos.canales.clear()
  const { registerAjustes } = await import('../apps/napia/electron/ajustes')
  return registerAjustes({ win: () => null, initialList: null })
}
const options = { calidad: 'sinperdida', sacarRemaster: false, primeros: null, saltearTenes: false, arreglarNombres: false, preferirEstudio: true, notaMinima: 'A' } as NapiaOptions

describe('los ajustes tomados al abrir', () => {
  it('no se pierde nada de lo de antes, vale lo que se cambió mientras tanto y la pantalla los vuelve a pedir', async () => {
    const compartir = { carpeta: datos.carpeta, subidas: 4, velocidadKib: 900, pausarAlBajar: true }
    // la clave de AcoustID, sellada por NAPIA
    let n = await abrir()
    n.cambiar({ destino: 'D:/Bajadas', estudioApagado: true, options, compartir, acoustidUsuario: null })
    const { guardarSellado } = await import('@paila/core/datos/cofre'), { safeStorage } = await import('electron')
    await guardarSellado(safeStorage as never, { leer: () => null, guardar: (s) => n.cambiar({ acoustidUsuario: s }), sacar: () => {} }, 'miclave123')
    const antes = guardado()
    expect(antes.acoustidUsuario).toEqual(expect.any(String))

    const soltar = tomar((f) => f === archivo())
    n = await abrir()
    const seguir = vi.fn()
    expect(n.leidos(seguir)).toBe(false)
    expect(n.destino().confirmado).toBe(false)
    expect((await pide<Promise<EstadoClaveAcoustid>>('claveAcoustid')).propia).toBe(false)
    // la persona toca una sola cosa de cada lugar, viendo lo de fábrica
    n.guardarOpciones({ ...n.opciones(), sacarRemaster: false, primeros: 5 })
    await pide<Promise<EstadoCompartir>>('ajustarCompartir', { subidas: 7 })
    expect(n.opciones().primeros).toBe(5)
    soltar()
    expect(guardado()).toEqual(antes)

    await vi.waitFor(() => expect(seguir).toHaveBeenCalledTimes(1), { timeout: 5000 })
    expect(guardado()).toEqual({ ...antes, options: { ...options, primeros: 5 }, compartir: { ...compartir, subidas: 7 } })
    expect(n.datos()).toEqual({ datos: [], ajustes: 1 })
    expect(n.opciones()).toMatchObject({ calidad: 'sinperdida', notaMinima: 'A', primeros: 5, preferirEstudio: true })
    expect((await pide<Promise<EstadoClaveAcoustid>>('claveAcoustid')).propia).toBe(true)
    expect(fs.readdirSync(path.dirname(archivo())).filter((f) => f.startsWith('napia.json'))).toEqual(['napia.json'])
  }, 20_000)

  it('una lista que esperaba los ajustes sigue sola aunque NAPIA se cierre antes de poder leerlos; si la cortaste, no', async () => {
    const { crearSeguir } = await import('../apps/napia/electron/arranque'), { Tanda } = await import('@paila/core/sockseek/tanda'), { TandaGuardada } = await import('@paila/core/sockseek/tanda-guardada')
    fs.mkdirSync(path.dirname(archivo()), { recursive: true })
    const f = path.join(path.dirname(archivo()), 'tanda.json'), bajan: string[] = []
    /** NAPIA abierta de nuevo con lo que haya en tanda.json. */
    const napia = (seDejan: boolean) => {
      let leidos = seDejan
      const tanda = new Tanda(), g = new TandaGuardada(f, tanda), sigue = g.retomar(), alLeer: (() => void)[] = []
      const { seguirSolo } = crearSeguir({ tanda, ocupada: () => false, cerrada: () => false, leidos: (c) => { if (!leidos) alLeer.push(c); return leidos }, disco: { pendiente: () => false, correr: async () => 'sigue' }, bajar: (it) => { bajan.push(it.list.name) }, soltar: () => {}, avisar: () => g.guardar() })
      return { tanda, g, sigue, seguirSolo, seLeyeron: () => { leidos = true; for (const c of alLeer.splice(0)) c() } }
    }
    const a = napia(false)
    a.tanda.sumar({ name: 'Primera', source: 'x', skipped: [], tracks: [{ artist: 'A', title: 'T', album: null, duration: null }] })
    a.seguirSolo() // no se dejan leer, y NAPIA se cierra de golpe
    expect(a.tanda.frenada?.motivo).toBe('Otro programa tiene tomados los ajustes de NAPIA. Apenas se puedan leer, sigue sola.')
    const b = napia(true)
    expect([b.sigue, b.tanda.frenada]).toEqual([true, null])
    b.seguirSolo()
    expect(bajan).toEqual(['Primera'])

    const c = napia(false)
    c.seguirSolo(); c.tanda.noSigueSola(); c.g.guardar() // «No probar más»
    expect(c.tanda.frenada).toEqual({ motivo: 'Otro programa tiene tomados los ajustes de NAPIA. No vuelve a probar sola.' })
    c.seLeyeron()
    expect([napia(true).sigue, bajan]).toEqual([false, ['Primera']])
  })

  it('sacar la clave de AcoustID la saca del archivo, y dañado queda aparte y se avisa', async () => {
    let n = await abrir()
    n.cambiar({ destino: 'D:/Bajadas', acoustidUsuario: 'sellada' })
    n.cambiar({ acoustidUsuario: null })
    expect(guardado()).toEqual({ destino: 'D:/Bajadas', estudioApagado: true })
    fs.writeFileSync(archivo(), '{"destino":"D:/Baj')
    n = await abrir()
    const [aviso] = n.datos().datos
    expect(aviso).toMatchObject({ que: 'ajustes', pasa: 'roto' })
    expect(fs.readFileSync(path.join(path.dirname(archivo()), aviso.aparte!), 'utf8')).toBe('{"destino":"D:/Baj')
  })
})
