// Cuando NAPIA termina una lista, PAILA dice la verdad sobre dónde quedó lo bajado, en los tres casos (core/llegada.ts,
// `destinoDe`): la carpeta la vigila la Bandeja («está en la Bandeja»), está adentro de tu música y nadie la vigila («PAILA lo
// está sumando a Tu música», y escanea) o quedó afuera («quedó en <carpeta>»). En castellano y en inglés, en el aviso de Windows
// (enlacenapia.ts) y en la banda de Sonido (NapiaBanda.tsx), y el clic lleva al lugar que corresponde. Si al terminar hay un
// análisis corriendo, el escaneo queda pedido y se hace al liberarse (core/escaneo-pedido.ts).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ponerIdioma } from '@paila/shared/idioma'
import type { DestinoLlegada, EstadoNapia } from '@paila/shared/types'
import type { EntradaHistorial } from '@paila/shared/napia'
import type { EnlaceNapia } from '@paila/core/sockseek/enlace'
import { destinoDe } from '@paila/core/llegada'
import { EscaneoPedido } from '@paila/core/escaneo-pedido'
import NapiaBanda from '../apps/paila/ui/src/NapiaBanda'
import { sinLlegadas } from '../apps/paila/ui/src/Sonido.textos'

type Aviso = { title: string; body: string; clic: () => void }
const mundo = vi.hoisted(() => ({ avisos: [] as Aviso[], abiertas: [] as string[], alFrente: 0 }))
vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir(), getVersion: () => '0.0.0' },
  BrowserWindow: { getAllWindows: () => [{ show: () => { mundo.alFrente++ }, focus: () => {} }] },
  shell: { openPath: (p: string) => { mundo.abiertas.push(p); return Promise.resolve('') } },
  Notification: class {
    static isSupported = () => true
    private alClic = () => {}
    constructor(private o: { title: string; body: string }) {}
    on(_e: string, f: () => void) { this.alClic = f }
    show() { mundo.avisos.push({ ...this.o, clic: this.alClic }) }
  },
}))
vi.mock('../apps/paila/electron/pedidos', () => ({ pedido: () => {} }))
vi.mock('../apps/paila/electron/abrirnapia', () => ({ abrirNapia: () => {} }))
const { vigilarNapia, SIGUE_NAPIA } = await import('../apps/paila/electron/enlacenapia')
const { estadoDe, claveDeEstado } = await import('../apps/paila/electron/ipc/sonido')
const { escribirEnlace } = await import('@paila/core/sockseek/enlace')
const { finDe } = await import('@paila/core/sockseek/fines')
const { openDb } = await import('@paila/core/db')
const { Jobs } = await import('@paila/core/jobs')

const X = (...p: string[]) => path.join('X:', ...p)
const NAPIA = X('M', 'NAPIA')
afterEach(() => { vi.useRealTimers(); ponerIdioma('es'); mundo.avisos = []; mundo.abiertas = []; mundo.alFrente = 0 })

/** NAPIA termina una lista de 2 temas en `carpeta` y PAILA lo ve. Devuelve lo que pasó. */
function termina(o: { donde?: DestinoLlegada; q?: { sumando?: boolean }; carpeta?: string | null; bajados?: number; mas?: object; ajustes?: Record<string, string>; raices?: string[] }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-avisos-')), db = openDb(path.join(dir, 'paila.db'))
  const carpeta = o.carpeta === undefined ? NAPIA : o.carpeta, bajados = o.bajados ?? 2
  escribirEnlace(dir, { hora: Date.now(), corriendo: false, lista: 'Rock', hechos: 2, total: 2, bajados, carpeta, fin: { hora: 1000, lista: 'Rock', bajados, noConseguidos: [], cortada: false, ...o.mas } } as unknown as EnlaceNapia)
  const ajustes = new Map(Object.entries(o.ajustes ?? {}))
  const paso = { escaneos: 0, idas: [] as string[], bandejas: [] as string[], conocidas: [] as string[] }
  vi.useFakeTimers()
  const parar = vigilarNapia({
    jobs: new Jobs(() => {}), db, carpetasNapia: () => [dir], raices: () => o.raices ?? [X('M')], cambioLista: () => {},
    setting: (k) => ajustes.get(k) ?? null, setSetting: (k, v) => { ajustes.set(k, v) },
    cambiarBandeja: (d) => { paso.bandejas.push(d); ajustes.set('inbox_dir', d) }, conocer: (d) => { paso.conocidas.push(d) },
    ...(o.donde ? { quedo: () => ({ carpeta: null, donde: o.donde!, ...o.q }) } : {}), pedirEscaneo: () => { paso.escaneos++ }, ir: (f) => { paso.idas.push(f) },
  })
  try { vi.advanceTimersByTime(10_000) } finally { parar(); vi.useRealTimers(); db.close(); fs.rmSync(dir, { recursive: true, force: true }) }
  return paso
}

describe('dónde queda lo que NAPIA baja', () => {
  const musica = [{ id: 1, real: X('M') }]
  it('los tres casos, y sin biblioteca', () => {
    const vigilada = { vigilada: NAPIA, conocidas: [NAPIA] }, sin = { vigilada: null, conocidas: [] }
    expect(destinoDe(vigilada, musica, NAPIA)).toBe('bandeja')
    expect(destinoDe(vigilada, musica, path.join(NAPIA, 'Rock'))).toBe('bandeja') // la Bandeja vigila también sus subcarpetas
    expect(destinoDe(sin, musica, NAPIA)).toBe('musica')
    expect(destinoDe({ vigilada: X('Descargas'), conocidas: [] }, musica, NAPIA)).toBe('musica') // hay Bandeja, pero vigila otra carpeta
    expect(destinoDe(sin, musica, X('Descargas', 'NAPIA'))).toBe('afuera')
    expect(destinoDe(sin, [], NAPIA)).toBe('afuera') // sin biblioteca
    expect(destinoDe(sin, musica, X('M'))).toBe('musica') // justo la carpeta de tu música: ahí no hay Bandeja, se escanea
    expect([destinoDe(vigilada, musica, null), destinoDe(sin, musica, null)]).toEqual(['bandeja', 'afuera']) // NAPIA no dijo dónde guarda
  })
})

describe('el aviso de Windows al terminar una lista', () => {
  it('en la Bandeja: lo dice, el clic lleva a la Bandeja y no se escanea (esperan ahí)', () => {
    const p = termina({ donde: 'bandeja' })
    expect(mundo.avisos.map((a) => [a.title, a.body])).toEqual([['NAPIA terminó «Rock»', '2 bajados. Lo bajado está en la Bandeja.']])
    mundo.avisos[0].clic()
    expect([p.idas, p.escaneos, mundo.abiertas, mundo.alFrente]).toEqual([[''], 0, [], 1])
  })
  it('adentro de tu música y sin Bandeja: dice que PAILA lo está sumando, escanea sin esperar el clic, y el clic lleva a Tu música', () => {
    const p = termina({ donde: 'musica' })
    expect(mundo.avisos[0].body).toBe('2 bajados. PAILA lo está sumando a Tu música.')
    expect(p.escaneos).toBe(1)
    mundo.avisos[0].clic()
    expect([p.idas, mundo.abiertas]).toEqual([['?'], []])
  })
  it('adentro de tu música y ya escaneado (PAILA estuvo cerrada y al abrir ya eran temas): dice que ya está y no pide otro escaneo', () => {
    const p = termina({ donde: 'musica', q: { sumando: false } })
    expect(mundo.avisos[0].body).toBe('2 bajados. Lo bajado ya está en Tu música.')
    expect(p.escaneos).toBe(0)
    ponerIdioma('en')
    termina({ donde: 'musica', q: { sumando: false } })
    expect(mundo.avisos[1].body).toBe('2 downloaded. What was downloaded is in Your music now.')
  })
  // hasta el 26/12 decía «0 bajados, 1 no se consiguió» y no pedía el escaneo: los que habían llegado antes del corte no aparecían nunca
  it('después de un apagón cuenta lo que ya había llegado y pide el escaneo; el corte se nombra solo si se sabe', () => {
    const fin = (porCorte?: boolean) => { const { lista: _, ...f } = finDe({ id: 'a', lista: 'Rock', bajados: 0, llegaron: [], faltan: [{ artist: 'A', title: 'Tres', estado: 'fallo', detalle: null }], noSePudieron: 1, noEncontrados: 0, deAntes: [{ artist: 'A', title: 'Uno', path: null }, { artist: 'A', title: 'Dos', path: null }], ...(porCorte ? { porCorte } : {}) } as unknown as EntradaHistorial); return f }
    expect(termina({ donde: 'musica', mas: fin(true) }).escaneos).toBe(1)
    expect(termina({ donde: 'musica', mas: { ...fin(), bajados: 5 } }).escaneos).toBe(1)
    ponerIdioma('en'); termina({ donde: 'bandeja', mas: { ...fin(true), bajados: 5 } })
    expect(mundo.avisos.map((a) => a.body)).toEqual([
      '2 bajados (ya habían llegado antes del corte), 1 no se consiguió. PAILA lo está sumando a Tu música.',
      '5 bajados (2 ya habían llegado antes), 1 no se consiguió. PAILA lo está sumando a Tu música.',
      "5 downloaded (2 had already arrived before it was cut off), 1 couldn't be obtained. What was downloaded is in the Inbox."])
  })
  it('afuera: dice en qué carpeta quedó y el clic la abre (no lleva a una pantalla donde no hay nada)', () => {
    const p = termina({ donde: 'afuera', carpeta: X('Descargas', 'NAPIA') })
    expect(mundo.avisos[0].body).toBe(`2 bajados. Lo bajado quedó en ${X('Descargas', 'NAPIA')}.`)
    mundo.avisos[0].clic()
    expect([p.idas, p.escaneos, mundo.abiertas, mundo.alFrente]).toEqual([[], 0, [X('Descargas', 'NAPIA')], 0])
  })
  it('afuera y sin saber en qué carpeta: el clic trae la ventana de PAILA (no puede no hacer nada)', () => {
    const p = termina({ donde: 'afuera', carpeta: null })
    expect(mundo.avisos[0].body).toBe('2 bajados.')
    mundo.avisos[0].clic()
    expect([p.idas, mundo.abiertas, mundo.alFrente]).toEqual([[], [], 1])
  })
  it('en inglés, los tres', () => {
    ponerIdioma('en')
    for (const donde of ['bandeja', 'musica', 'afuera'] as const) termina({ donde })
    expect(mundo.avisos.map((a) => a.body)).toEqual(['2 downloaded. What was downloaded is in the Inbox.', '2 downloaded. PAILA is adding it to Your music.', `2 downloaded. What was downloaded is in ${NAPIA}.`])
  })
  it('si no bajó nada, o no se sabe dónde, no promete ningún lugar ni escanea', () => {
    const nada = termina({ donde: 'musica', bajados: 0 }), sinSaber = termina({})
    expect(mundo.avisos.map((a) => a.body)).toEqual(['0 bajados.', '2 bajados.'])
    expect([nada.escaneos, sinSaber.escaneos]).toEqual([0, 0])
  })
})

describe('la Bandeja sigue a la carpeta de NAPIA también adentro de tu música', () => {
  const sigue = { [SIGUE_NAPIA]: '1', inbox_dir: X('Descargas') }
  it('adentro: la sigue y la anota como carpeta de llegada', () => {
    const p = termina({ ajustes: { ...sigue }, carpeta: NAPIA })
    expect([p.bandejas, p.conocidas]).toEqual([[NAPIA], [NAPIA]])
  })
  it('la única que no puede ser Bandeja es la carpeta de tu música, o una que la contiene', () => {
    expect(termina({ ajustes: { ...sigue }, carpeta: X('M') }).bandejas).toEqual([])
    expect(termina({ ajustes: { ...sigue }, carpeta: 'X:\\' }).bandejas).toEqual([])
    expect(termina({ ajustes: { ...sigue }, carpeta: X('M'), raices: [] }).bandejas).toEqual([X('M')]) // sin biblioteca no tapa nada
  })
  it('una Bandeja elegida a mano no se toca, y la que ya la cubre tampoco', () => {
    expect(termina({ ajustes: { inbox_dir: X('Descargas') }, carpeta: NAPIA }).bandejas).toEqual([])
    expect(termina({ ajustes: { ...sigue, inbox_dir: X('M', 'NAPIA') }, carpeta: path.join(NAPIA, 'Rock') }).bandejas).toEqual([])
  })
})

describe('el escaneo pedido', () => {
  it('con un análisis corriendo no se pierde: queda pedido y se hace al liberarse, una sola vez', async () => {
    vi.useFakeTimers()
    let analizando = true, escaneos = 0
    const e = new EscaneoPedido({ ocupado: () => analizando, escanear: () => { escaneos++; return Promise.resolve(true) }, cadaMs: 1000 })
    e.pedir(); e.pedir() // terminan dos listas seguidas
    await vi.advanceTimersByTimeAsync(60_000)
    expect([escaneos, e.pendiente]).toEqual([0, true])
    analizando = false
    await vi.advanceTimersByTimeAsync(1000)
    expect([escaneos, e.pendiente]).toEqual([1, false])
    await vi.advanceTimersByTimeAsync(60_000)
    expect(escaneos).toBe(1)
    e.pedir() // libre: ya
    await vi.advanceTimersByTimeAsync(0)
    expect(escaneos).toBe(2)
  })
  it('si el escaneo no llegó a arrancar (se ocupó justo), se prueba de nuevo; si viene fallando, sigue debido y se prueba más espaciado', async () => {
    vi.useFakeTimers()
    let intentos = 0, anda = false
    const e = new EscaneoPedido({ ocupado: () => false, escanear: () => { intentos++; return anda ? Promise.resolve(true) : Promise.reject(new Error('Ya hay una tarea en curso')) }, cadaMs: 1000 })
    e.pedir()
    await vi.advanceTimersByTimeAsync(0)
    expect([intentos, e.pendiente]).toEqual([1, true])
    anda = true
    await vi.advanceTimersByTimeAsync(1000)
    expect([intentos, e.pendiente]).toEqual([2, false])
    anda = false; intentos = 0
    e.pedir()
    await vi.advanceTimersByTimeAsync(60_000)
    expect([intentos, e.pendiente, e.activo]).toEqual([3, true, false]) // no se olvida (antes se dejaba, con la playlist adentro): prueba una vez por minuto
    anda = true
    await vi.advanceTimersByTimeAsync(60_000)
    expect([intentos, e.pendiente]).toEqual([4, false])
  })
  it('lo que un pedido deja para después de escanear (la playlist de lo que pasó de la Bandeja) se hace una vez, aunque el primer intento no arranque', async () => {
    vi.useFakeTimers()
    let anda = false
    const hechos: string[] = []
    const e = new EscaneoPedido<string>({ ocupado: () => false, escanear: () => anda ? Promise.resolve(true) : Promise.reject(new Error('Ya hay una tarea en curso')), hacer: (t) => { hechos.push(t) }, cadaMs: 1000 })
    e.pedir('a'); e.pedir('b')
    await vi.advanceTimersByTimeAsync(0)
    expect(hechos).toEqual([])
    anda = true
    await vi.advanceTimersByTimeAsync(1000)
    expect(hechos).toEqual(['a', 'b'])
    e.pedir()
    await vi.advanceTimersByTimeAsync(0)
    expect(hechos).toEqual(['a', 'b'])
  })
  it('en la app: la Bandeja se cambia en un solo lugar, que pide el escaneo si la anterior estaba adentro de tu música; y «Pasar a tu Música» también lo pide', () => {
    const ipc = fs.readFileSync(path.join(__dirname, '..', 'apps/paila/electron/ipc/inbox.ts'), 'utf8')
    expect(ipc.match(/llegadas\.elegir\(/g)).toHaveLength(1)
    expect(ipc).toMatch(/const era = c\.setting\('inbox_dir'\); if \(inbox\.llegadas\.elegir\(d, lib\.roots\(\)\)\) c\.pedirEscaneo\(undefined, era\)/)
    expect(ipc).not.toMatch(/setSetting\('inbox_dir'/)
    expect(fs.readFileSync(path.join(__dirname, '..', 'apps/paila/electron/ipc/inbox-pasar.ts'), 'utf8')).toMatch(/if \(r\.added\) c\.pedirEscaneo\(lista\?\.trim\(\) \? \{ tanda: r\.batch, lista \} : undefined, r\.folder\)/)
    expect(ipc).toMatch(/alMudarBandeja\(lib\.db, \(\) => setImmediate\(restart\)\)/) // y el vigilante sigue a la Bandeja si se muda
  })
  it('pedido mientras su propio escaneo (y el análisis que le sigue) corre: se hace otro al terminar', async () => {
    vi.useFakeTimers()
    let escaneos = 0, soltar = () => {}
    const e = new EscaneoPedido({ ocupado: () => false, escanear: () => { escaneos++; return new Promise<boolean>((r) => { soltar = () => r(true) }) }, cadaMs: 1000 })
    e.pedir()
    await vi.advanceTimersByTimeAsync(0)
    e.pedir()
    await vi.advanceTimersByTimeAsync(5000)
    expect(escaneos).toBe(1)
    soltar()
    await vi.advanceTimersByTimeAsync(1000)
    expect(escaneos).toBe(2)
    e.dejar()
  })
})

describe('la banda de Sonido cuando NAPIA terminó', () => {
  const enlace = (carpeta: string | null) => ({ hora: Date.now(), corriendo: false, lista: 'Rock', hechos: 2, total: 2, bajados: 2, carpeta, fin: { hora: 1000, lista: 'Rock', bajados: 2, noConseguidos: [], cortada: false } }) as unknown as EnlaceNapia
  const dibujo = (e: EstadoNapia | null) => renderToStaticMarkup(<NapiaBanda e={e} />)
  const texto = (e: EstadoNapia | null) => dibujo(e).replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'")
  it('dice dónde quedó en los tres casos, y el botón explica adónde lleva', () => {
    const en = (donde: DestinoLlegada) => estadoDe(enlace(NAPIA), Date.now(), () => ({ carpeta: null, donde }))!
    expect(en('bandeja').fin).toMatchObject({ donde: 'bandeja', carpetaNapia: NAPIA })
    expect(texto(en('bandeja'))).toContain('NAPIA terminó «Rock»: 2 temas llegaron. Está en la Bandeja.')
    expect(dibujo(en('bandeja'))).toContain('title="Ver en la Bandeja lo que llegó de esta lista"')
    expect(texto(en('musica'))).toContain('2 temas llegaron. PAILA lo está sumando a Tu música.')
    expect(dibujo(en('musica'))).toContain('title="Ver Tu música: lo que llegó aparece ahí cuando PAILA termina de escanear"')
    expect(texto(en('afuera'))).toContain(`2 temas llegaron. Quedó en ${NAPIA}.`)
    expect(dibujo(en('afuera'))).toContain('title="Abrir la carpeta donde quedó lo que llegó"')
    ponerIdioma('en')
    expect([texto(en('bandeja')), texto(en('musica')), texto(en('afuera'))].map((t) => t.split('arrived.')[1].trim().replace(/\.[^.]*$/, '.')))
      .toEqual(["It's in the Inbox.", 'PAILA is adding it to Your music.', `It's in ${NAPIA}.`])
  })
  it('«PAILA lo está sumando» no queda para siempre: cuando el escaneo terminó dice que ya está, y la pantalla se entera del cambio', () => {
    const con = (sumando: boolean) => estadoDe(enlace(NAPIA), Date.now(), () => ({ carpeta: null, donde: 'musica', sumando }))!
    expect([con(true).fin!.sumando, con(false).fin!.sumando]).toEqual([true, false])
    expect(texto(con(true))).toContain('2 temas llegaron. PAILA lo está sumando a Tu música.')
    expect(texto(con(false))).toContain('2 temas llegaron. Ya está en Tu música.')
    expect(texto(con(false))).not.toContain('sumando')
    // ni lo uno ni lo otro: no entraron y PAILA no lo está por hacer sola (lo frenaste, viene fallando, se cerró antes)
    const falta = estadoDe(enlace(NAPIA), Date.now(), () => ({ carpeta: null, donde: 'musica', faltaEscanear: true }))!
    expect(texto(falta)).toContain('2 temas llegaron. Todavía no está en Tu música: escaneá para que aparezca.')
    // el botón para hacerlo, ahí mismo (y solo en ese caso)
    expect([falta, con(true), con(false)].map((e) => /<button[^>]*>Escanear<\/button>/.test(dibujo(e)))).toEqual([true, false, false])
    // y lo que dice al pasar el mouse no contradice al renglón, en ninguno de los tres
    expect(dibujo(falta)).toContain('title="Ver Tu música: lo que llegó aparece ahí después de tocar Escanear"')
    expect(dibujo(con(false))).toContain('title="Ver Tu música: lo que llegó ya está ahí"')
    expect(dibujo(con(true))).toContain('title="Ver Tu música: lo que llegó aparece ahí cuando PAILA termina de escanear"')
    expect(texto(falta)).not.toMatch(/sumando|Ya está/)
    expect(new Set([claveDeEstado(con(true)), claveDeEstado(con(false)), claveDeEstado(falta)]).size).toBe(3)
    // la clave con la que Sonido decide si le avisa a la pantalla cambia con el lugar y con el escaneo
    const bandeja = estadoDe(enlace(NAPIA), Date.now(), () => ({ carpeta: null, donde: 'bandeja' }))!
    expect(new Set([claveDeEstado(con(true)), claveDeEstado(con(false)), claveDeEstado(bandeja)]).size).toBe(3)
    expect(claveDeEstado(con(true))).toBe(claveDeEstado(con(true)))
    ponerIdioma('en')
    expect(texto(con(false))).toContain("2 arrived. It's in Your music now.")
    expect(texto(falta)).toContain("2 arrived. It isn't in Your music yet: scan to see it there.")
    expect(dibujo(falta)).toContain('title="See Your music: what arrived shows up there after you press Scan"')
  })
  it('sin Bandeja, «Llegaron» dice dónde va a aparecer lo que baje NAPIA: acá, o en Tu música si baja adentro de tu música', () => {
    expect([sinLlegadas(null), sinLlegadas('afuera'), sinLlegadas('bandeja')]).toEqual(Array(3).fill('Todavía no llegó nada. Lo que baje NAPIA aparece acá solo.'))
    expect(sinLlegadas('musica')).toBe('Todavía no llegó nada. NAPIA baja adentro de tu música: lo que baje aparece solo en Tu música.')
    ponerIdioma('en')
    expect(sinLlegadas('musica')).toBe('Nothing has arrived yet. NAPIA downloads inside your music: what it downloads shows up in Your music on its own.')
    const fuente = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')
    expect(fuente('apps/paila/ui/src/Sonido.tsx')).toContain('{sinLlegadas(r.napiaBaja)}')
    expect(fuente('apps/paila/electron/ipc/sonido.ts')).toMatch(/napiaBaja: b\.folder \? null : d\.dondeBaja\?\.\(\) \?\? null/)
  })
  it('si no llegó nada no dice ningún lugar; y un estado de antes (sin el dato) se dibuja como siempre', () => {
    const e = estadoDe(enlace(NAPIA), Date.now(), () => ({ carpeta: null, donde: 'musica', sumando: true }))!
    expect(texto({ ...e, fin: { ...e.fin!, bajados: 0 } })).not.toMatch(/Tu música|Bandeja\./)
    const viejo = estadoDe(enlace(NAPIA))!
    expect(viejo.fin!.donde).toBeUndefined()
    expect(texto(viejo)).toContain('2 temas llegaron.')
    expect(texto(viejo)).not.toMatch(/Quedó en|sumando/)
    expect(dibujo(viejo)).toContain('title="Ver en la Bandeja lo que llegó de esta lista"')
  })
})
