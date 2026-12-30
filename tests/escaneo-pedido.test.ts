// El escaneo que se debe (core/escaneo-pedido.ts): el pedido y la playlist de «Pasar a tu Música» quedan en la base hasta que un
// escaneo deja entera la carpeta de música de ese pedido. Antes vivía en la memoria: al tercer intento fallido o al cerrar PAILA se
// perdía con la playlist adentro (revisión del 25/12). Un escaneo que terminó bien sin el disco de ese pedido, o con archivos sin
// leer, no lo cumple; uno frenado por la persona frena también lo pedido. Lo que se dice de él: tests/escaneo-debido.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EscaneoPedido } from '@paila/core/escaneo-pedido'

afterEach(() => { vi.useRealTimers() })
const falla = () => Promise.reject(new Error('Ya hay una tarea en curso'))
/** Un escaneo que dejó enteras todas las carpetas de música. */
const TODO = { enteras: [1], todas: true }

describe('el escaneo pedido no se pierde', () => {
  /** Un ajuste de mentira, que dura entre una PAILA y la siguiente. */
  const guardado = () => { let v: string | null = null; return { leer: () => v, guardar: (x: string) => { v = x } } }

  it('PAILA se cierra antes de escanear: al abrir de nuevo sigue debido, se retoma, y la playlist de «Pasar a tu Música» se arma', async () => {
    vi.useFakeTimers()
    const g = guardado(), hechos: unknown[] = []
    const antes = new EscaneoPedido<{ tanda: number; lista: string }>({ ocupado: () => true, escanear: falla, hacer: (t) => { hechos.push(t) }, ...g, cadaMs: 1000 })
    antes.pedir({ tanda: 7, lista: 'Lo que llegó' })
    await vi.advanceTimersByTimeAsync(3000)
    antes.dejar() // se cierra PAILA con un análisis corriendo
    expect(hechos).toEqual([])
    let escaneos = 0
    const despues = new EscaneoPedido<{ tanda: number; lista: string }>({ ocupado: () => false, escanear: () => { escaneos++; return Promise.resolve(true) }, hacer: (t) => { hechos.push(t) }, ...g, cadaMs: 1000 })
    expect([despues.pendiente, escaneos]).toEqual([true, 0])
    despues.retomar()
    await vi.advanceTimersByTimeAsync(0)
    expect([escaneos, hechos, despues.pendiente]).toEqual([1, [{ tanda: 7, lista: 'Lo que llegó' }], false])
    // y no se repite la próxima vez que abre
    const otra = new EscaneoPedido<{ tanda: number; lista: string }>({ ocupado: () => false, escanear: () => { escaneos++; return Promise.resolve(true) }, hacer: (t) => { hechos.push(t) }, ...g })
    otra.retomar()
    await vi.advanceTimersByTimeAsync(0)
    expect([escaneos, hechos.length, otra.pendiente]).toEqual([1, 1, false])
  })

  it('tres intentos fallidos: la playlist sigue pedida, PAILA prueba cada vez más espaciado, y se arma una sola vez cuando el escaneo anda', async () => {
    vi.useFakeTimers()
    let anda = false, intentos = 0
    const hechos: string[] = []
    const e = new EscaneoPedido<string>({ ocupado: () => false, escanear: () => { intentos++; return anda ? Promise.resolve(true) : falla() }, hacer: (t) => { hechos.push(t) }, cadaMs: 1000, lentoMs: 60_000 })
    e.pedir('lista')
    await vi.advanceTimersByTimeAsync(30_000)
    expect([intentos, hechos, e.pendiente, e.activo]).toEqual([3, [], true, false]) // no viene pudiendo: no se dice «lo está sumando»
    await vi.advanceTimersByTimeAsync(60_000)
    expect(intentos).toBe(4)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(intentos).toBe(4) // el siguiente, a los 2 minutos; después 4, 8… hasta una hora
    await vi.advanceTimersByTimeAsync(60_000)
    expect(intentos).toBe(5)
    await vi.advanceTimersByTimeAsync(24 * 3_600_000)
    expect(intentos).toBeGreaterThanOrEqual(5 + 23) // nunca deja de probar: como mucho espera una hora
    expect(intentos).toBeLessThan(5 + 40)
    intentos = 4; anda = true
    await vi.advanceTimersByTimeAsync(3_600_000)
    expect([intentos, hechos, e.pendiente]).toEqual([5, ['lista'], false])
    await vi.advanceTimersByTimeAsync(600_000)
    expect([intentos, hechos]).toEqual([5, ['lista']])
  })

  it('un escaneo que la persona frenó no cumple nada y PAILA no lo arranca de nuevo sola; lo cumple el próximo que termina entero', async () => {
    vi.useFakeTimers()
    let intentos = 0
    const hechos: string[] = []
    const e = new EscaneoPedido<string>({ ocupado: () => false, escanear: () => { intentos++; return Promise.resolve('cortado' as const) }, hacer: (t) => { hechos.push(t) }, cadaMs: 1000, lentoMs: 5000 })
    e.pedir('lista')
    await vi.advanceTimersByTimeAsync(600_000)
    expect([intentos, hechos, e.pendiente, e.activo]).toEqual([1, [], true, false])
    // un escaneo frenado o con error avisa que terminó, pero no entero
    e.termino(e.empezo(), null)
    expect([hechos, e.pendiente, e.enteroDesde(1)]).toEqual([[], true, false])
    // la persona toca Escanear y termina
    const turno = e.empezo()
    e.termino(turno, TODO)
    expect([hechos, e.pendiente, e.enteroDesde(turno.hora), e.enteroDesde(turno.hora + 1)]).toEqual([['lista'], false, true, false])
    e.termino(turno, TODO) // avisar dos veces del mismo no repite nada
    expect(hechos).toEqual(['lista'])
  })

  it('lo que se pide mientras un escaneo ya corre no lo cumple ese escaneo (pudo pasar de largo): necesita otro', async () => {
    vi.useFakeTimers()
    const hechos: string[] = []
    const e = new EscaneoPedido<string>({ ocupado: () => true, escanear: falla, hacer: (t) => { hechos.push(t) } })
    e.pedir('antes')
    const turno = e.empezo()
    e.pedir('durante')
    e.termino(turno, TODO)
    expect([hechos, e.pendiente]).toEqual([['antes'], true])
    e.termino(e.empezo(), TODO)
    expect([hechos, e.pendiente]).toEqual([['antes', 'durante'], false])
    e.dejar()
  })

  it('«entero» es de la carpeta de música de ese pedido: un escaneo que terminó bien sin ella (disco desenchufado) o con archivos sin leer no lo cumple, y otra carpeta desenchufada no lo frena', async () => {
    vi.useFakeTimers()
    const hechos: string[] = []
    let escaneos = 0
    // en la app el escaneo avisa él mismo cómo terminó (main.ts): acá, con el disco 2 desenchufado
    const e: EscaneoPedido<string> = new EscaneoPedido<string>({ ocupado: () => false, hacer: (t) => { hechos.push(t) }, cadaMs: 1000, lentoMs: 60_000,
      escanear: () => { escaneos++; e.termino(e.empezo(), { enteras: [1], todas: true }); return Promise.resolve(true) } })
    e.pedir('playlist del disco 2', 2)
    await vi.advanceTimersByTimeAsync(0)
    expect([escaneos, hechos, e.pendiente]).toEqual([1, [], true]) // terminó «ok», pero no escaneó donde están esos temas
    await vi.advanceTimersByTimeAsync(500)
    expect(escaneos).toBe(1) // y no arranca otro enseguida, uno atrás del otro
    e.pedir('playlist del disco 1', 1)
    await vi.advanceTimersByTimeAsync(0)
    expect([hechos, e.pendiente]).toEqual([['playlist del disco 1'], true]) // el disco 2 desenchufado no frena lo del 1
    // quedaron archivos sin leer en el disco 2 (ya enchufado): tampoco
    e.termino(e.empezo(), { enteras: [1], todas: false })
    expect(hechos).toEqual(['playlist del disco 1'])
    e.termino(e.empezo(), { enteras: [1, 2], todas: true })
    expect([hechos, e.pendiente]).toEqual([['playlist del disco 1', 'playlist del disco 2'], false])
    // un pedido que no dice dónde necesita todo entero
    e.pedir('sin lugar')
    await vi.advanceTimersByTimeAsync(0)
    expect(e.pendiente).toBe(false) // todas: true
    e.dejar()
  })

  it('la persona frena su escaneo y había uno pedido esperando: PAILA no arranca otro en esa sesión; al abrir de nuevo, sí', async () => {
    vi.useFakeTimers()
    let ocupado = true, escaneos = 0
    const g = guardado()
    const e = new EscaneoPedido<string>({ ocupado: () => ocupado, escanear: () => { escaneos++; return Promise.resolve(true) }, ...g, cadaMs: 5000 })
    const turno = e.empezo() // el escaneo de la persona
    e.pedir('lista') // NAPIA termina una lista mientras tanto
    await vi.advanceTimersByTimeAsync(20_000)
    e.termino(turno, 'cortado'); ocupado = false // lo frena
    await vi.advanceTimersByTimeAsync(3_600_000)
    expect([escaneos, e.pendiente, e.activo]).toEqual([0, true, false])
    const otraVez = new EscaneoPedido<string>({ ocupado: () => false, escanear: () => { escaneos++; return Promise.resolve(true) }, ...g })
    otraVez.retomar()
    await vi.advanceTimersByTimeAsync(0)
    expect([escaneos, otraVez.pendiente]).toEqual([1, false])
  })

  it('un pedido de una carpeta de música que se sacó se salda sin escanear, y no queda guardado; el de un disco que no está espera a que vuelva sin escanear por reloj', async () => {
    vi.useFakeTimers()
    const g = guardado(), hechos: unknown[] = []
    const como: Record<number, 'esta' | 'ausente' | 'sacada'> = { 1: 'esta', 2: 'ausente', 3: 'esta' }
    let escaneos = 0, p: EscaneoPedido<string>
    const nuevo = () => new EscaneoPedido<string>({ ocupado: () => false, raiz: (id) => como[id], hacer: (t) => { hechos.push(t) }, ...g, cadaMs: 1000, lentoMs: 60_000,
      escanear: () => { escaneos++; const t = p.empezo(); p.termino(t, { enteras: [1, 2, 3].filter((r) => como[r] === 'esta'), todas: true }); return Promise.resolve(true) } })
    p = nuevo()
    p.pedir('del disco de afuera', 2); p.pedir('de la que se va a sacar', 3)
    await vi.advanceTimersByTimeAsync(0)
    expect([escaneos, hechos, p.pendiente, p.activo]).toEqual([1, ['de la que se va a sacar'], true, false]) // lo del disco que no está no es «lo está sumando»
    await vi.advanceTimersByTimeAsync(6 * 3_600_000) // seis horas con el disco afuera: ni un escaneo más (antes, uno por hora)
    expect(escaneos).toBe(1)
    como[2] = 'esta' // vuelve el disco: se escanea solo, sin que nadie lo pida
    await vi.advanceTimersByTimeAsync(60_000)
    expect([escaneos, hechos.at(-1), p.pendiente]).toEqual([2, 'del disco de afuera', false])
    // una carpeta de música que se sacó de la biblioteca: se salda, tampoco al abrir de nuevo
    como[3] = 'ausente'; p.pedir('nunca', 3)
    await vi.advanceTimersByTimeAsync(0)
    p.dejar(); como[3] = 'sacada'
    p = nuevo()
    expect(JSON.parse(g.leer()!).deudas).toHaveLength(1)
    p.retomar()
    await vi.advanceTimersByTimeAsync(6 * 3_600_000)
    expect([escaneos, p.pendiente, JSON.parse(g.leer()!).deudas, hechos.includes('nunca')]).toEqual([2, false, [], false])
    p.dejar()
    expect(fs.readFileSync(path.join(__dirname, '..', 'apps/paila/electron/main.ts'), 'utf8')).toMatch(/raiz: \(id\) => \{ const r = lib\.roots\(\)\.find\(\(x\) => x\.id === id\); return !r \? 'sacada' : r\.available \? 'esta' : 'ausente' \}/)
  })

  it('en la app: todo escaneo avisa cómo terminó, lo debido se retoma al abrir y «Pasar a tu Música» deja la playlist pedida con su tanda', () => {
    const leer = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')
    const main = leer('apps/paila/electron/main.ts')
    expect(main).toMatch(/const turno = escaneoPedido\.empezo\(\)\s+let s[^\n]+\n\s+try \{ s = await lib\.scan\(\) \}/)
    expect(main).toMatch(/escaneoPedido\.termino\(turno, s\.outcome === 'ok' \? \{ enteras: lib\.enteras\.raices, todas: lib\.enteras\.todas \} : s\.outcome === 'stopped' \? 'cortado' : null\)/)
    expect(main).toMatch(/pedirEscaneo: \(t, carpeta\) => escaneoPedido\.pedir\(t, raizDe\(lib\.roots\(\), carpeta\)\)/)
    expect(main).toMatch(/leer: \(\) => leerAjuste\(lib\.db, 'escaneo_pedido'\), guardar: \(v\) => guardarAjuste\(lib\.db, 'escaneo_pedido', v\)/)
    expect(main).toMatch(/despuesDeAbrir\.push\(\(\) => escaneoPedido\.retomar\(\)\)/)
    expect(main).toMatch(/listaDeTanda = \(t\) => \{ if \(services\.inboxAdd\.listaDeTanda\(t\.tanda, t\.lista, services\.playlists\)\)/)
    expect(leer('apps/paila/electron/ipc/inbox-pasar.ts')).toMatch(/c\.pedirEscaneo\(lista\?\.trim\(\) \? \{ tanda: r\.batch, lista \} : undefined, r\.folder\)/)
    // y NAPIA manda con cada fin la carpeta de esa lista
    expect(leer('apps/napia/electron/historial.ts')).toMatch(/enlace\.termino\(\{ \.\.\.finDe\(e\), \.\.\.\(carpeta \? \{ carpeta \} : \{\}\) \}\)/)
  })
})
