// NAPIA, cómo termina una lista (E211, 23/12), con el proceso principal entero (apps/napia/electron/ipc.ts) y el sockseek de mentira:
// - una lista que se frenó por un problema sigue ahí al volver a abrir NAPIA, con lo que le falta y sin bajar de nuevo lo que llegó; si
//   era la conexión, prueba de nuevo sola; la que cortaste no vuelve;
// - un error al cerrar la lista no la deja «en curso» para siempre: queda cerrada, con el problema a la vista, y sigue la próxima;
// - tampoco un error al arrancarla (arranque.ts): queda frenada, y se puede bajar otra vez o sacar;
// - cerrar la ventana con NAPIA en la bandeja para la bajada, pero la tanda se sigue guardando y al reabrirla sigue sola;
// - si los ajustes están tomados por otro programa no baja con los de fábrica: los espera.
// Sin red ni ventanas: electron, el router, las notas y los ajustes van inventados.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EntradaHistorial, NapiaList, NapiaOptions, RunStatus, TandaEstado } from '@paila/shared/napia'

const guion = vi.hoisted(() => ({ datos: '', env: {} as Record<string, string>, pedidos: new Map<string, (...a: unknown[]) => unknown>(), corridas: 0, romper: { tropiezos: false, limpiar: false }, fallas: [] as string[], ajustes: { leidos: true, cuando: [] as (() => void)[] } }))
const FALSO = path.join(__dirname, 'fixtures', 'sockseek-falso.mjs')
vi.mock('electron', () => ({ app: { getVersion: () => '0.0.0', getPath: () => guion.datos, on: () => {} }, BrowserWindow: { getAllWindows: () => [] }, dialog: {}, shell: {}, ipcMain: { handle: () => {} }, utilityProcess: {} }))
vi.mock('../apps/napia/electron/pedidos', () => ({ pedido: (canal: string, fn: (...a: unknown[]) => unknown) => { guion.pedidos.set(canal, fn) } }))
vi.mock('../apps/napia/electron/notas', () => ({ registerNotas: () => {}, tropiezoNapia: () => {}, tropiezosDeLista: () => { if (guion.romper.tropiezos) throw new Error('no se pudo escribir') } }))
vi.mock('../apps/napia/electron/calidad', () => ({ revisorDeCalidad: () => ({ revisar: null, cerrar: async () => {} }) }))
vi.mock('../apps/napia/electron/enlace', () => ({ enlazarConPaila: () => ({ mirarDeNuevo: () => {}, termino: () => {} }) }))
vi.mock('../apps/napia/electron/huellas', () => ({ huellaTuya: () => null, reconocer: async () => null }))
vi.mock('../apps/napia/electron/puerto', () => ({ routerInfo: () => null, puertoDe: () => ({ abrir: async () => ({ a: { ok: false, motivo: 'sinRouter', detalle: '-', router: null }, red: { gateway: null, ipLocal: null }, compartida: false }), afuera: () => {} }) }))
vi.mock('../apps/napia/electron/red', async () => { const { Presupuesto } = await import('@paila/core/sockseek/presupuesto'); return { miradoPara: () => null, registerRed: () => new Presupuesto() } })
vi.mock('@paila/core/sockseek/firewall-sistema', async (orig) => ({ ...await orig<object>(), leerFirewall: async () => null }))
vi.mock('@paila/core/sockseek/router', async (orig) => ({ ...await orig<object>(), hayConexion: async () => true, probarDesdeAfuera: async () => null }))
vi.mock('@paila/core/fallas', async (orig) => ({ ...await orig<object>(), anotarFalla: (donde: string) => { guion.fallas.push(donde) } }))
vi.mock('@paila/core/sockseek/carpetas', async (orig) => { const m = await orig<typeof import('@paila/core/sockseek/carpetas')>(); return { ...m, limpiarAMedias: (d: string[]) => { if (guion.romper.limpiar) throw Object.assign(new Error("EPERM: operation not permitted, unlink 'C:\\Users\\x'"), { code: 'EPERM' }); m.limpiarAMedias(d) } } })
vi.mock('../apps/napia/electron/ajustes', () => ({
  registerAjustes: () => {
    const info = () => ({ exe: 'sockseek', exeFrom: null, version: null, freno: true, config: null, hasUser: true, hasPass: true, listenPort: 50_000 })
    const OPC = { calidad: 'cualquiera', sacarRemaster: true, primeros: null, saltearTenes: false, arreglarNombres: false, otraVuelta: false } as unknown as NapiaOptions
    return { load: () => ({}), cambiar: () => {}, guardarOpciones: () => {}, leidos: (f: () => void) => { if (!guion.ajustes.leidos) guion.ajustes.cuando.push(f); return guion.ajustes.leidos }, datos: () => ({ datos: [], ajustes: 0 }), info, destino: () => ({ folder: path.join(guion.datos, 'NAPIA'), confirmado: true }), pailaLib: () => null, opciones: () => OPC }
  },
}))
vi.mock('../apps/napia/electron/correr', async () => {
  const { SockseekRun } = await import('@paila/core/sockseek/run'), { RegistroFlujo } = await import('@paila/core/sockseek/registro-flujo'), { LENTITUD } = await import('@paila/core/sockseek/lentitud')
  return {
    correr: (_exe: string, args: string[], filas: never[], avisar: () => void) => { guion.corridas++; return new SockseekRun({ command: process.execPath, args: [FALSO, ...args], env: { ...process.env, ...guion.env } }, filas, avisar) },
    extraArgs: () => [], motorDe: () => ({}), ventanaDe: () => undefined, muestrasDe: () => null, lentitud: () => LENTITUD, atasco: () => ({ espera: 60_000 }), servidorSockseek: () => ({ conexion: async () => 'sinServidor' }),
    registroDe: (lista: string) => new RegistroFlujo(path.join(guion.datos, 'registro-bajadas'), lista),
  }
})

afterEach(() => {
  if (guion.datos) fs.rmSync(guion.datos, { recursive: true, force: true })
  Object.assign(guion, { datos: '', env: {}, corridas: 0, romper: { tropiezos: false, limpiar: false }, fallas: [], ajustes: { leidos: true, cuando: [] } })
})
const lista = (name: string, ...titulos: string[]): NapiaList => ({ name, source: 'x', skipped: [], tracks: titulos.map((title) => ({ artist: 'Virus', title, album: null, duration: null })) }) as unknown as NapiaList
/** Abre NAPIA (otra vez, con lo que haya quedado en sus datos). */
async function abrir() {
  guion.datos ||= fs.mkdtempSync(path.join(os.tmpdir(), 'napia-cierre-'))
  vi.resetModules(); guion.pedidos.clear()
  const { registerNapia } = await import('../apps/napia/electron/ipc')
  const napia = registerNapia({ win: () => null, initialList: null })
  const pide = <R,>(canal: string, ...a: unknown[]) => guion.pedidos.get(`napia:${canal}`)!(null, ...a) as R
  return { napia, pide, tanda: () => pide<TandaEstado>('tanda'), estado: () => pide<RunStatus>('status'), historial: () => pide<EntradaHistorial[]>('historial'), como: () => pide<TandaEstado>('tanda').items.map((i) => `${i.list.name}: ${i.estado}`) }
}
const hasta = (f: () => boolean, ms = 12_000) => vi.waitFor(() => { if (!f()) throw new Error('todavía no') }, { timeout: ms, interval: 40 })
const bajados = (n: string) => { const d = path.join(guion.datos, 'NAPIA', n); return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => /\.(mp3|flac)$/.test(f)).sort() : [] }

describe('una lista que se frenó sigue ahí al volver a abrir NAPIA', () => {
  it('por la conexión: vuelve y prueba de nuevo sola', async () => {
    const a = await abrir()
    guion.env = { FALSO_PUERTO_CERRADO: '1' }
    a.pide('sumarATanda', lista('Larga', 'Uno', 'Dos', 'Tres', 'Cuatro')); a.pide('sumarATanda', lista('Otra', 'Cinco')); a.pide('start')
    await hasta(() => a.como()[0] === 'Larga: frenada')
    expect(a.tanda().frenada?.motivo).toMatch(/Vuelvo a probar sola en 1 minuto/)
    await a.napia.cancel() // se cierra antes de ese minuto
    guion.env = {}
    const b = await abrir()
    expect(b.como()).toEqual(['Larga: espera', 'Otra: espera'])
    expect(b.tanda().frenada).toBeNull()
    await hasta(() => b.como().every((x) => x.endsWith('terminada')))
    expect(bajados('Larga')).toHaveLength(4)
    await b.napia.cancel()
  }, 40_000)

  it('por otra cosa (la cuenta abierta en otro lado): vuelve frenada, con su motivo y sin arrancar; al seguirla baja solo lo que faltaba', async () => {
    const a = await abrir()
    a.pide('sumarATanda', lista('Larga', 'Uno', 'Dos', 'Tres Cortada')); a.pide('start')
    await hasta(() => a.como()[0] === 'Larga: frenada')
    expect(bajados('Larga')).toHaveLength(2)
    await a.napia.cancel()
    const b = await abrir(), [it] = b.tanda().items
    expect(it).toMatchObject({ estado: 'frenada', resumen: { bajados: 2 } })
    expect(it.problema).toBeTruthy()
    expect(b.tanda().frenada?.motivo).toBe(it.problema)
    const antes = guion.corridas
    await new Promise((r) => setTimeout(r, 4500))
    expect(guion.corridas).toBe(antes) // no arranca sola: echaría al otro programa
    fs.writeFileSync(path.join(guion.datos, 'veces.txt'), '0'); guion.env = { FALSO_INCOMPLETA: path.join(guion.datos, 'veces.txt') }
    b.pide('deNuevoEnTanda', it.id); b.pide('start')
    await hasta(() => b.como()[0] === 'Larga: terminada')
    expect(bajados('Larga')).toHaveLength(3) // ninguno con «(2)»
    expect(b.tanda().items[0].resumen).toMatchObject({ bajados: 1, yaEstaban: 2 })
    await b.napia.cancel()
  }, 40_000)

  it('la que cortaste no vuelve; las que esperaban, sí, y sin arrancar', async () => {
    const a = await abrir()
    guion.env = { FALSO_PAUSA: '400' }
    a.pide('sumarATanda', lista('Larga', 'Uno', 'Dos', 'Tres')); a.pide('sumarATanda', lista('Otra', 'Cuatro')); a.pide('start')
    await hasta(() => a.estado().tracks.some((t) => t.state !== 'espera'))
    await a.pide<Promise<unknown>>('cancel')
    expect(a.como()).toEqual(['Larga: cortada', 'Otra: espera'])
    await a.napia.cancel()
    const b = await abrir()
    expect(b.como()).toEqual(['Otra: espera'])
    expect(b.tanda().frenada).not.toBeNull()
    await b.napia.cancel()
  }, 40_000)
})

describe('un error al cerrar la lista no la deja en curso para siempre', () => {
  // antes de darla por terminada (borrar lo que quedó a medias) y después (anotar lo que no se consiguió)
  it.each(['limpiar', 'tropiezos'] as const)('falla al %s: queda cerrada, con el problema a la vista y en el Historial, y sigue la próxima', async (donde) => {
    const a = await abrir()
    guion.romper[donde] = true
    a.pide('sumarATanda', lista('Primera', 'Uno', 'Dos')); a.pide('sumarATanda', lista('Segunda', 'Tres')); a.pide('start')
    await hasta(() => a.como()[0] !== 'Primera: bajando' && a.como()[0] !== 'Primera: espera')
    guion.romper[donde] = false
    await hasta(() => a.como()[1] === 'Segunda: terminada' && !a.estado().running)
    const [primera, segunda] = a.tanda().items
    expect(primera).toMatchObject({ estado: 'terminada', resumen: { bajados: 2 }, problema: donde === 'limpiar' ? 'Hubo un problema al cerrar la lista: Windows no deja escribir en la carpeta, o la tiene tomada otro programa. Si falta algo, volvé a bajarla.' : 'Hubo un problema al cerrar la lista. Si falta algo, volvé a bajarla.' })
    expect(segunda.problema).toBeNull()
    expect(a.historial().map((e) => [e.lista, e.bajados, !!e.problema])).toEqual([['Segunda', 1, false], ['Primera', 2, true]])
    expect(guion.fallas).toEqual(['cerrar una lista de NAPIA'])
    expect(bajados('Primera')).toHaveLength(2)
    await a.napia.cancel()
  }, 40_000)

  it('cortándola: contesta, queda cortada y se puede volver a arrancar', async () => {
    const a = await abrir()
    guion.env = { FALSO_PAUSA: '400' }; guion.romper.tropiezos = true
    a.pide('sumarATanda', lista('Primera', 'Uno', 'Dos', 'Tres')); a.pide('sumarATanda', lista('Segunda', 'Cuatro')); a.pide('start')
    await hasta(() => a.estado().tracks.some((t) => t.state !== 'espera'))
    await a.pide<Promise<unknown>>('cancel')
    expect(a.estado().running).toBe(false)
    expect(a.como()).toEqual(['Primera: cortada', 'Segunda: espera'])
    Object.assign(guion, { env: {}, romper: { tropiezos: false, limpiar: false } })
    a.pide('start')
    await hasta(() => a.como()[1] === 'Segunda: terminada')
    await a.napia.cancel()
  }, 40_000)
})

describe('un fallo al arrancar una lista no la deja bajando para siempre', () => {
  it('no se puede crear una carpeta: queda frenada con un motivo que se entiende; arreglado, se baja otra vez y sigue la próxima', async () => {
    const a = await abrir(), traba = path.join(guion.datos, 'listas')
    fs.writeFileSync(traba, 'un archivo donde va la carpeta')
    a.pide('sumarATanda', lista('Primera', 'Uno', 'Dos')); a.pide('sumarATanda', lista('Segunda', 'Tres'))
    const motivo = 'La lista no pudo empezar: no se encuentra la carpeta o el disco. Probá de nuevo con «Otra vez».'
    expect(() => a.pide('start')).toThrow(motivo)
    expect(a.como()).toEqual(['Primera: frenada', 'Segunda: espera'])
    expect(a.estado()).toMatchObject({ running: false, finished: { cancelled: false } })
    expect([a.tanda().items[0].problema, a.tanda().frenada?.motivo]).toEqual([motivo, motivo])
    expect(await a.pide<Promise<RunStatus>>('cancel')).toMatchObject({ running: false }) // Cortar contesta
    fs.rmSync(traba)
    a.pide('deNuevoEnTanda', a.tanda().items[0].id); a.pide('start')
    await hasta(() => a.como().every((x) => x.endsWith('terminada')))
    expect(bajados('Primera')).toHaveLength(2)
    await a.napia.cancel()
  }, 40_000)
  it('o se saca de la tanda y sigue la otra', async () => {
    const a = await abrir(), traba = path.join(guion.datos, 'listas')
    fs.writeFileSync(traba, '')
    a.pide('sumarATanda', lista('Primera', 'Uno')); a.pide('sumarATanda', lista('Segunda', 'Tres'))
    expect(() => a.pide('start')).toThrow()
    fs.rmSync(traba)
    a.pide('sacarDeTanda', a.tanda().items[0].id); a.pide('start')
    await hasta(() => a.como()[0] === 'Segunda: terminada')
    await a.napia.cancel()
  }, 40_000)
  it('la carpeta entera de un disco se rompe: lo mismo', async () => {
    const { crearSeguir } = await import('../apps/napia/electron/arranque'), { Tanda } = await import('@paila/core/sockseek/tanda')
    const tanda = new Tanda(), it = tanda.sumar(lista('Un disco', 'Uno')), soltar = vi.fn(), avisar = vi.fn()
    crearSeguir({ tanda, soltar, avisar, ocupada: () => false, cerrada: () => false, leidos: () => true, bajar: () => {},
      disco: { pendiente: () => true, correr: async (_it, empezar) => { empezar('x'); throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }) } } }).seguir()
    await vi.waitFor(() => expect(it.estado).toBe('frenada'))
    expect(it.problema).toBe('La lista no pudo empezar: no queda lugar en el disco. Probá de nuevo con «Otra vez».')
    expect(soltar).toHaveBeenCalledWith(it)
  })
  it('los ajustes tomados: no baja con los de fábrica, lo dice y sigue sola cuando se dejan leer', async () => {
    const a = await abrir()
    guion.ajustes.leidos = false
    a.pide('sumarATanda', lista('Primera', 'Uno')); a.pide('start')
    expect(a.como()).toEqual(['Primera: espera'])
    expect(a.tanda().frenada?.motivo).toBe('Otro programa tiene tomados los ajustes de NAPIA. Apenas se puedan leer, sigue sola.')
    expect(guion.corridas).toBe(0)
    guion.ajustes.leidos = true
    for (const f of guion.ajustes.cuando.splice(0)) f()
    await hasta(() => a.como()[0] === 'Primera: terminada')
    await a.napia.cancel()
  }, 40_000)
})

describe('cortar una lista que esperaba para seguir sola', () => {
  it('queda guardado en el momento y se ve: aunque NAPIA se cierre de golpe, no revive', async () => {
    const a = await abrir()
    guion.env = { FALSO_PUERTO_CERRADO: '1' }
    a.pide('sumarATanda', lista('Larga', 'Uno', 'Dos')); a.pide('start')
    await hasta(() => a.como()[0] === 'Larga: frenada' && !!a.tanda().frenada?.sigue)
    await a.pide<Promise<unknown>>('cancel')
    expect(a.tanda().frenada).toEqual({ motivo: expect.stringMatching(/No vuelve a probar sola\.$/) })
    expect(a.tanda().frenada?.motivo).not.toContain('Vuelvo a probar')
    expect(JSON.parse(fs.readFileSync(path.join(guion.datos, 'tanda.json'), 'utf8')).frenada).toEqual(a.tanda().frenada)
    // de golpe: se abre de nuevo sin haber pasado por el cierre
    guion.env = {}
    const antes = guion.corridas, b = await abrir()
    await new Promise((r) => setTimeout(r, 4500))
    expect([b.como(), guion.corridas]).toEqual([['Larga: frenada'], antes])
    await b.napia.cancel()
  }, 40_000)
})

describe('cerrar la ventana y que NAPIA siga en la bandeja, compartiendo', () => {
  type Napia = Awaited<ReturnType<typeof abrir>>['napia']
  /** Lo que hace main.ts al aceptar «Parar y cerrar» si se comparte (con el código de antes, lo mismo que para salir del todo). */
  const cerrarVentana = (n: Napia) => (n.pausar ?? n.cancel)()
  const enDisco = () => (JSON.parse(fs.readFileSync(path.join(guion.datos, 'tanda.json'), 'utf8')) as TandaEstado).items.map((i) => i.list.name)
  /** Baja una lista de tres temas, de a uno, y cierra la ventana cuando llegó el primero. */
  async function aMedias() {
    const a = await abrir()
    guion.env = { FALSO_PAUSA: '700' }
    a.pide('sumarATanda', lista('Larga', 'Uno', 'Dos', 'Tres')); a.pide('sumarATanda', lista('Otra', 'Cuatro')); a.pide('start')
    await hasta(() => a.estado().counts.bajado === 1)
    await cerrarVentana(a.napia)
    guion.env = {}
    expect(a.estado().running).toBe(false)
    return a
  }
  it('al reabrirla sigue sola donde quedó, y lo que se cambia después se guarda', async () => {
    const a = await aMedias(), antes = guion.corridas
    expect(enDisco()).toEqual(['Larga', 'Otra'])
    a.pide('sumarATanda', lista('Nueva', 'Cinco'))
    expect(enDisco()).toEqual(['Larga', 'Otra', 'Nueva'])
    await new Promise((r) => setTimeout(r, 300))
    expect(guion.corridas).toBe(antes) // en la bandeja no baja nada
    a.napia.alAbrirVentana()
    await hasta(() => a.como().join() === 'Larga: terminada,Otra: terminada,Nueva: terminada')
    expect(bajados('Larga')).toHaveLength(3)
    expect(enDisco()).toEqual([])
    a.pide('sumarATanda', lista('Última', 'Seis'))
    // salir del todo: queda como estaba, y ahora sí no se toca más
    a.napia.killNow()
    expect(enDisco()).toEqual(['Última'])
  }, 40_000)
  it('salir del todo sin reabrirla: la próxima vez sigue sola', async () => {
    const a = await aMedias()
    a.napia.killNow()
    const b = await abrir()
    expect([b.como(), b.tanda().frenada]).toEqual([['Larga: espera', 'Otra: espera'], null])
    await hasta(() => b.como().every((x) => x.endsWith('terminada')))
    expect(bajados('Larga')).toHaveLength(3)
    await b.napia.cancel()
  }, 40_000)
  it('una lista que manda PAILA mientras se está parando no se pierde, ni la que bajaba', async () => {
    const a = await abrir()
    guion.env = { FALSO_PAUSA: '700' }
    a.pide('sumarATanda', lista('Larga', 'Uno', 'Dos', 'Tres')); a.pide('start')
    await hasta(() => a.estado().counts.bajado === 1)
    const parada = cerrarVentana(a.napia)
    guion.env = {}
    a.napia.desdePaila(lista('De PAILA', 'Cuatro'))
    await parada
    await hasta(() => a.como().length === 2 && a.como().every((x) => x.endsWith('terminada')))
    expect(bajados('Larga')).toHaveLength(3)
    await a.napia.cancel()
  }, 40_000)
  it('la carpeta entera de un disco también se para, queda en el Historial y sigue al reabrir', async () => {
    const a = await abrir(), de = path.join(guion.datos, 'de-ana')
    fs.mkdirSync(de)
    const archivos = ['01 - Uno.flac', '02 - Dos.flac', '03 - Tres.flac'].map((f) => { fs.writeFileSync(path.join(de, f), `audio de ${f} `.repeat(50)); return path.join(de, f) })
    guion.env = { FALSO_DISCOS: JSON.stringify({ Imágenes: archivos }), FALSO_DISCO_PASOS: '4', FALSO_PAUSA_PASO: '300' }
    const disco = lista('Virus - Imágenes', 'Uno', 'Dos', 'Tres')
    for (const t of disco.tracks) t.album = 'Imágenes'
    a.pide('sumarATanda', disco); a.pide('start')
    await hasta(() => a.estado().running && a.estado().counts.bajando > 0)
    await cerrarVentana(a.napia)
    expect(a.estado().running).toBe(false)
    expect(a.historial().map((h) => [h.lista, h.cortada])).toEqual([['Virus - Imágenes', true]])
    expect(enDisco()).toEqual(['Virus - Imágenes'])
    a.napia.alAbrirVentana()
    await hasta(() => a.estado().running)
    await hasta(() => a.como()[0].endsWith('terminada'), 25_000)
    await a.napia.cancel()
  }, 60_000)
})

it('el mismo tema de dos discos (el de estudio y el del vivo, con el mismo título) se baja las dos veces', async () => {
  const a = await abrir(), t = (title: string, album: string | null) => ({ artist: 'Soda Stereo', title, album, duration: null })
  const pedida = { ...lista('Sonido'), tracks: [t('De Música Ligera', 'Canción Animal'), t('Zoom', 'Sueño Stereo'), t('De Música Ligera', 'El Último Concierto'), t('Zoom', 'Sueño Stereo')] } as NapiaList
  a.napia.desdePaila(pedida)
  await hasta(() => a.como().length > 0 && a.como().every((x) => x.endsWith('terminada')))
  expect(a.como()).toEqual(['Sonido: terminada', 'Sonido (otro disco): terminada'])
  expect([bajados('Sonido').length, bajados('Sonido (otro disco)').length]).toEqual([2, 1])
  expect(a.historial().reduce((n, h) => n + h.sinTerminar, 0)).toBe(0) // ninguno queda esperando para siempre (E178)
  // la misma lista otra vez, desde PAILA: las mismas dos, no cuatro
  a.napia.desdePaila(pedida)
  expect(a.como()).toHaveLength(2)
  await hasta(() => a.como().every((x) => x.endsWith('terminada')))
  await a.napia.cancel()
}, 40_000)
