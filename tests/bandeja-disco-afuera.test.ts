// La Bandeja en un disco externo que se expulsa: lo que dice la pantalla sale de si la carpeta está, no de un error del sistema.
// En Mac el vigilante no da error al expulsar el disco, y PAILA seguía diciendo «Vigilando» y «No hay archivos nuevos» hasta la
// revisión de los 3 minutos (prueba en la Mac, 26/12). Al volver el disco se vigila de nuevo, con una revisión completa.
// Y la Música en un disco externo, sin Bandeja: lo que NAPIA bajó ahí no se pierde de vista si el disco se saca antes de que PAILA
// vea el fin (no quedaba pedido el escaneo, y al volver el disco el tema no aparecía).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { InboxWatcher } from '@paila/core/inboxwatch'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { EscaneoPedido } from '@paila/core/escaneo-pedido'
import { Llegadas, raizDe } from '@paila/core/llegada'
import { guardarAjuste, leerAjuste } from '@paila/core/datos/ajustes'
import { sinNadaNuevo } from '../apps/paila/ui/src/inbox-elegir'
import NapiaBanda from '../apps/paila/ui/src/NapiaBanda'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'

vi.mock('electron', () => ({ app: { getPath: () => os.tmpdir(), getVersion: () => '0.0.0' }, BrowserWindow: { getAllWindows: () => [] }, shell: {}, Notification: class { static isSupported = () => false } }))
const { quedoDe, vigilarNapia } = await import('../apps/paila/electron/enlacenapia')
const { estadoDe } = await import('../apps/paila/electron/ipc/sonido')
const { escribirEnlace } = await import('@paila/core/sockseek/enlace')
const { Jobs } = await import('@paila/core/jobs')

let dir = '', lib: Library | null = null
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); lib?.close(); lib = null; if (dir) fs.rmSync(dir, { recursive: true, force: true }); dir = '' })
/** Los audios de una carpeta, como `Inbox.expand`. */
const audios = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? audios(path.join(d, e.name)) : e.name.endsWith('.mp3') ? [path.join(d, e.name)] : []))

describe('la carpeta de la Bandeja deja de estar', () => {
  it('sin que el sistema avise nada (Mac), la pantalla deja de decir «Vigilando» y dice que la carpeta no está; cuando vuelve, se vigila de nuevo y lo que llegó se revisa', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-afuera-'))
    const bandeja = path.join(dir, 'disco', 'Bandeja'), aparte = path.join(dir, 'expulsado')
    fs.mkdirSync(bandeja, { recursive: true })
    // un vigilante que no avisa de nada, como el de Mac cuando se expulsa el disco (el de Windows además no dejaría mover la carpeta)
    vi.spyOn(fs, 'watch').mockImplementation((() => ({ on: () => {}, close: () => {} })) as never)
    const vistos: string[] = []
    let avisos = 0
    const w = new InboxWatcher({ handle: async (f) => { vistos.push(path.basename(f)) }, list: async (p) => p.flatMap(audios), canWork: () => true, onState: () => { avisos++ } },
      { stableMs: 0, pollMs: 20, debounceMs: 10, rescanMs: 3 * 60_000, presenteMs: 40 })
    try {
      w.start(bandeja)
      await w.idle()
      expect([w.watching, w.error]).toEqual([true, null])
      fs.renameSync(path.join(dir, 'disco'), aparte) // se expulsa el disco
      const antes = avisos
      await vi.waitFor(() => expect(w.watching).toBe(false), { timeout: 3000, interval: 20 })
      expect(w.error).toMatch(/no está|isn't there/)
      expect(avisos).toBeGreaterThan(antes) // y la pantalla se entera sola
      fs.writeFileSync(path.join(aparte, 'Bandeja', 'nuevo.mp3'), 'x'); fs.utimesSync(path.join(aparte, 'Bandeja', 'nuevo.mp3'), new Date(Date.now() - 60_000), new Date(Date.now() - 60_000))
      fs.renameSync(aparte, path.join(dir, 'disco')) // vuelve
      await vi.waitFor(() => expect([w.watching, w.error, vistos]).toEqual([true, null, ['nuevo.mp3']]), { timeout: 3000, interval: 20 })
    } finally { w.stop() }
    // y mientras tanto la pantalla no dice «No hay archivos nuevos en la carpeta» debajo del aviso: no se pudo mirar
    expect([sinNadaNuevo({ folder: bandeja, error: 'La carpeta de la Bandeja no está (¿el disco está desconectado?)' }, 0), sinNadaNuevo({ folder: bandeja, error: null }, 0), sinNadaNuevo({ folder: bandeja, error: null }, 2), sinNadaNuevo({ folder: null }, 0)]).toEqual([false, true, false, false])
    expect(fs.readFileSync(path.join(__dirname, '..', 'apps/paila/ui/src/Inbox.tsx'), 'utf8')).toMatch(/\{sinNadaNuevo\(st, shown\.length \+ comparando\.length\) && <p className="muted">\{T\.sinArchivos\}<\/p>\}/)
  })
})

describe('la Música en un disco externo, sin Bandeja: NAPIA bajó ahí y el disco se sacó antes de que PAILA viera el fin', () => {
  it('lo que llegó no se pierde de vista: queda pedido el escaneo de esa carpeta de música, la franja dice dónde está, y al volver el disco el tema aparece solo', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-afuera-'))
    const M = (rel = '') => path.join(dir, 'disco', 'Musica', ...rel.split('/').filter(Boolean))
    const poner = (ruta: string, texto: string) => { fs.mkdirSync(path.dirname(ruta), { recursive: true }); fs.writeFileSync(ruta, texto) }
    poner(M('Viejo/uno.mp3'), 'uno')
    const b = lib = new Library(path.join(dir, 'paila.db'), findFfprobe()!)
    const raiz = (await b.addRoot(M(), [{ rel: '', kind: 'musica' }])).id
    await b.scan()
    // como la app (context.ts, `rootPath`): una carpeta de música que no está a mano no tiene ruta
    const llegadas = new Llegadas(b.db, () => (rid) => b.roots().find((r) => r.id === rid && r.available)?.path ?? null)
    const pedido = new EscaneoPedido({ ocupado: () => false, cadaMs: 20, lentoMs: 40, leer: () => leerAjuste(b.db, 'escaneo_pedido'), guardar: (v) => guardarAjuste(b.db, 'escaneo_pedido', v),
      raiz: (id) => { const r = b.roots().find((x) => x.id === id); return !r ? 'sacada' : r.available ? 'esta' : 'ausente' },
      escanear: async () => { const t = pedido.empezo(); const s = await b.scan(); pedido.termino(t, s.outcome === 'ok' ? { enteras: b.enteras.raices, todas: b.enteras.todas } : null); return s.outcome === 'ok' } })
    const visto = () => ({ activo: pedido.activo, corriendo: false, enteroDesde: (h: number) => pedido.enteroDesde(h) })
    const quedo = quedoDe({ db: b.db, vista: () => { llegadas.olvidar(); return llegadas.conCarpetas() }, setting: (k) => leerAjuste(b.db, k), escaneo: visto })
    const temas = () => (b.db.prepare('SELECT rel_path AS rel FROM files WHERE missing_at IS NULL ORDER BY rel_path').all() as { rel: string }[]).map((r) => r.rel)

    poner(M('NAPIA/Rock/nuevo.mp3'), 'nuevo') // NAPIA lo bajó
    const carpetaNapia = M('NAPIA'), carpetaLista = M('NAPIA/Rock')
    fs.renameSync(path.join(dir, 'disco'), path.join(dir, 'expulsado')) // se saca el disco
    await b.scan() // y PAILA escanea sin él: «todas las enchufadas» no puede valer por esa carpeta
    const datos = path.join(dir, 'datos-napia'); fs.mkdirSync(datos)
    const fin = { lista: 'Rock', hora: Date.now(), bajados: 1, noConseguidos: [], cortada: false, carpeta: carpetaLista }
    escribirEnlace(datos, { hora: Date.now(), corriendo: false, lista: 'Rock', hechos: 1, total: 1, bajados: 1, carpeta: carpetaNapia, fin } as never) // recién ahí NAPIA dice que terminó
    const pedidos: (string | null)[] = []
    const parar = vigilarNapia({ jobs: new Jobs(() => {}), db: b.db, carpetasNapia: () => [datos], raices: () => b.roots().map((r) => r.path), cambiarBandeja: () => {}, cambioLista: () => {},
      setting: (k) => leerAjuste(b.db, k), setSetting: (k, v) => guardarAjuste(b.db, k, v), quedo, pedirEscaneo: (c) => { pedidos.push(c); pedido.pedir(undefined, raizDe(b.roots(), c)) } })
    try {
      await vi.waitFor(() => expect(pedidos).toEqual([carpetaLista]), { timeout: 5000, interval: 50 })
      expect(JSON.parse(leerAjuste(b.db, 'escaneo_pedido')!).deudas).toEqual([{ raiz }]) // queda guardado, de esa carpeta de música
      const q = quedo(fin, carpetaNapia)
      expect([q.donde, q.discoAfuera, q.sumando, pedido.activo]).toEqual(['musica', true, undefined, false])
      // la franja de Sonido dice dónde está, en los dos idiomas de a uno (acá, castellano)
      const estado = estadoDe({ hora: Date.now(), corriendo: false, lista: 'Rock', hechos: 1, total: 1, bajados: 1, carpeta: carpetaNapia, fin } as never, Date.now(), () => q)!
      expect(estado.fin).toMatchObject({ donde: 'musica', discoAfuera: true })
      expect(renderToStaticMarkup(createElement(NapiaBanda, { e: estado } as never))).toMatch(/disco de tu música que ahora no está conectado: aparece en Tu música cuando lo conectes/)
      fs.renameSync(path.join(dir, 'expulsado'), path.join(dir, 'disco')) // vuelve el disco
      await vi.waitFor(() => expect(temas()).toEqual(['NAPIA/Rock/nuevo.mp3', 'Viejo/uno.mp3']), { timeout: 10_000, interval: 50 })
      await vi.waitFor(() => expect(pedido.pendiente).toBe(false), { timeout: 5000, interval: 50 })
      expect(quedo(fin, carpetaNapia)).toMatchObject({ donde: 'musica', sumando: false })
    } finally { parar(); pedido.dejar() }
  }, 40_000)

  it('con la Bandeja adentro de ese disco: al volver queda en la Bandeja, así que el aviso dice eso y no se pide un escaneo de más', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-afuera-'))
    const M = (rel = '') => path.join(dir, 'disco', 'Musica', ...rel.split('/').filter(Boolean))
    fs.mkdirSync(M('Viejo'), { recursive: true }); fs.writeFileSync(M('Viejo/uno.mp3'), 'uno')
    fs.mkdirSync(M('NAPIA/Rock'), { recursive: true }); fs.writeFileSync(M('NAPIA/Rock/nuevo.mp3'), 'nuevo')
    const b = lib = new Library(path.join(dir, 'paila.db'), findFfprobe()!)
    await b.addRoot(M(), [{ rel: '', kind: 'musica' }])
    const llegadas = new Llegadas(b.db, () => (rid) => b.roots().find((r) => r.id === rid && r.available)?.path ?? null)
    llegadas.elegir(M('NAPIA'), b.roots())
    await b.scan()
    const quedo = quedoDe({ db: b.db, vista: () => { llegadas.olvidar(); return llegadas.conCarpetas() }, setting: (k) => leerAjuste(b.db, k), escaneo: () => ({ activo: false, corriendo: false, enteroDesde: () => false }) })
    const fin = { lista: 'Rock', hora: Date.now(), bajados: 1, noConseguidos: [], cortada: false, carpeta: M('NAPIA/Rock') }
    expect(quedo(fin, M('NAPIA'))).toMatchObject({ donde: 'bandeja' })
    expect(quedo(fin, M('NAPIA')).discoAfuera).toBeUndefined()
    const carpetaNapia = M('NAPIA')
    fs.renameSync(path.join(dir, 'disco'), path.join(dir, 'expulsado'))
    const datos = path.join(dir, 'datos-napia'); fs.mkdirSync(datos)
    const fin2 = { ...fin, hora: fin.hora + 1 }
    escribirEnlace(datos, { hora: Date.now(), corriendo: false, lista: 'Rock', hechos: 1, total: 1, bajados: 1, carpeta: carpetaNapia, fin: fin2 } as never)
    const pedidos: unknown[] = []
    let mirado = 0
    const parar = vigilarNapia({ jobs: new Jobs(() => {}), db: b.db, carpetasNapia: () => [datos], raices: () => b.roots().map((r) => r.path), cambiarBandeja: () => {}, cambioLista: () => {},
      setting: (k) => leerAjuste(b.db, k), setSetting: (k, v) => guardarAjuste(b.db, k, v), quedo, pedirEscaneo: (c) => { pedidos.push(c) }, alMirar: () => { mirado++ } })
    try { await vi.waitFor(() => expect([leerAjuste(b.db, 'napia_fin_visto') !== null || mirado >= 2, mirado >= 2]).toEqual([true, true]), { timeout: 8000, interval: 50 }) } finally { parar() }
    const q = quedo(fin2, carpetaNapia)
    expect([q.donde, q.discoAfuera, pedidos]).toEqual(['bandeja', true, []])
    const estado = estadoDe({ hora: Date.now(), corriendo: false, lista: 'Rock', hechos: 1, total: 1, bajados: 1, carpeta: carpetaNapia, fin: fin2 } as never, Date.now(), () => q)!
    const dibujo = renderToStaticMarkup(createElement(NapiaBanda, { e: estado } as never))
    expect(dibujo).toMatch(/Quedó en la Bandeja, en un disco que ahora no está conectado/)
    expect(dibujo).not.toMatch(/Tu música cuando lo conectes/)
    fs.renameSync(path.join(dir, 'expulsado'), path.join(dir, 'disco')) // vuelve: lo nuevo espera en la Bandeja
    expect(quedo(fin2, carpetaNapia)).toMatchObject({ donde: 'bandeja' })
    expect(quedo(fin2, carpetaNapia).discoAfuera).toBeUndefined()
  }, 40_000)
})
