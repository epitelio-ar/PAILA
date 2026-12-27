// El escaneo que se debe y lo que se dice de él (core/escaneo-pedido.ts, core/llegada-fin.ts). La revisión del 25/12 encontró:
// - «Ya está en Tu música» se deducía de «no hay un pedido pendiente»: si el escaneo no arrancaba en tres intentos, o PAILA se
//   cerraba antes, lo decía sin que fuera cierto; y en ese tercer intento se perdía en silencio la playlist pedida con «Pasar a
//   tu Música». Ahora el pedido y la playlist quedan en la base hasta que un escaneo termina entero, y «ya está» sale de que los
//   archivos de la lista son temas.
// - el lugar se calculaba con la carpeta de NAPIA de ahora: tras cambiar la Bandeja decía «Está en la Bandeja» de algo que ya
//   era de Tu música. Ahora sale de dónde están esos archivos (la carpeta de la lista la manda NAPIA con el fin).
// Carpetas y archivos de mentira, con una biblioteca de verdad.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { quedoFin, quedoFinGuardado, type EscaneoVisto } from '@paila/core/llegada-fin'
import { Llegadas, carpetasDe, ponerBandeja } from '@paila/core/llegada'
import { guardarAjuste, leerAjuste } from '@paila/core/datos/ajustes'
import type { FinLista } from '@paila/core/sockseek/enlace'

vi.mock('electron', () => ({ app: { getPath: () => os.tmpdir(), getVersion: () => '0.0.0' }, BrowserWindow: { getAllWindows: () => [] }, shell: {}, Notification: class { static isSupported = () => false } }))
const { quedoDe, vigilarNapia } = await import('../apps/paila/electron/enlacenapia')
const { escribirEnlace } = await import('@paila/core/sockseek/enlace')
const { Jobs } = await import('@paila/core/jobs')

afterEach(() => { vi.useRealTimers() })

describe('dónde quedó lo que bajó una lista sale de sus archivos', () => {
  const ffprobe = findFfprobe()!
  let dir = '', lib: Library, llegadas: Llegadas
  const M = (rel = '') => path.join(dir, 'M', ...rel.split('/').filter(Boolean))
  const poner = (ruta: string, texto: string) => { fs.mkdirSync(path.dirname(ruta), { recursive: true }); fs.writeFileSync(ruta, texto) }
  const escaneo = (o: Partial<EscaneoVisto> = {}): EscaneoVisto => ({ activo: false, corriendo: false, enteroDesde: () => false, ...o })
  const fin = (o: Partial<FinLista> = {}) => ({ lista: 'Rock', hora: 1000, bajados: 2, noConseguidos: [], cortada: false, ...o })
  const bandeja = (d: string | null) => { ponerBandeja(lib.db, d, carpetasDe(lib.roots())); llegadas.olvidar() }
  const quedo = (f: Partial<FinLista>, napia: string | null, e: Partial<EscaneoVisto> = {}) => { const { carpeta: _c, ...r } = quedoFin(lib.db, llegadas.conCarpetas(), fin(f), napia, escaneo(e)); return r }
  async function armar() {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-debido-'))
    poner(M('Rock viejo/uno.mp3'), 'uno')
    lib = new Library(path.join(dir, 'paila.db'), ffprobe)
    await lib.addRoot(M(), [{ rel: '', kind: 'musica' }])
    await lib.scan()
    llegadas = new Llegadas(lib.db, () => (rid) => lib.roots().find((r) => r.id === rid)?.path ?? null)
  }
  afterEach(() => { lib?.close(); if (dir) fs.rmSync(dir, { recursive: true, force: true }); dir = '' })

  it('adentro de tu música y sin Bandeja: «ya está» solo cuando los archivos son temas, no porque no haya un pedido pendiente', async () => {
    await armar()
    poner(M('NAPIA/Rock/a.mp3'), 'a'); poner(M('NAPIA/Rock/b.mp3'), 'b')
    expect(quedo({}, M('NAPIA'), { activo: true })).toEqual({ donde: 'musica', sumando: true })
    expect(quedo({}, M('NAPIA'), { corriendo: true })).toEqual({ donde: 'musica', sumando: true })
    // el escaneo no arrancó en tres intentos, o PAILA se cerró antes: no hay pedido andando y los temas no entraron
    expect(quedo({}, M('NAPIA'))).toEqual({ donde: 'musica', faltaEscanear: true })
    await lib.scan(); llegadas.olvidar()
    expect(quedo({}, M('NAPIA'))).toEqual({ donde: 'musica', sumando: false })
    poner(M('NAPIA/Rock/c.mp3'), 'c') // llegó uno más después: ese todavía no
    expect(quedo({}, M('NAPIA'))).toEqual({ donde: 'musica', faltaEscanear: true })
  })

  it('un tema desaparecido que vuelve a bajar con el mismo nombre no es «ya está»: falta escanear, y el escaneo queda pedido', async () => {
    await armar()
    poner(M('NAPIA/Rock/a.mp3'), 'a')
    await lib.scan()
    fs.rmSync(M('NAPIA/Rock/a.mp3'))
    await lib.scan() // figura como desaparecido
    poner(M('NAPIA/Rock/a.mp3'), 'a') // NAPIA lo baja de nuevo, mismo nombre
    llegadas.olvidar()
    expect(quedo({}, M('NAPIA'))).toEqual({ donde: 'musica', faltaEscanear: true })
    expect(quedo({}, M('NAPIA'), { activo: true })).toEqual({ donde: 'musica', sumando: true })
    await lib.scan(); llegadas.olvidar()
    expect(quedo({}, M('NAPIA'))).toEqual({ donde: 'musica', sumando: false })
  })

  it('tras cambiar la Bandeja no dice «Está en la Bandeja» de lo que ya es de Tu música; lo nuevo que llega ahí, sí espera', async () => {
    await armar()
    poner(M('NAPIA/Rock/a.mp3'), 'a'); poner(M('NAPIA/Rock/b.mp3'), 'b')
    await lib.scan() // sin Bandeja: entraron solos
    bandeja(M('NAPIA')) // y ahora la Bandeja vigila esa carpeta
    expect(llegadas.destino(M('NAPIA'))).toBe('bandeja') // lo que decía antes: la regla de la carpeta de ahora
    expect(quedo({}, M('NAPIA'))).toEqual({ donde: 'musica', sumando: false })
    poner(M('NAPIA/Rock/c.mp3'), 'c')
    expect(quedo({}, M('NAPIA'))).toEqual({ donde: 'bandeja' })
    // lo apartado no cuenta: una copia que no sirvió no hace decir que algo espera
    fs.rmSync(M('NAPIA/Rock/c.mp3')); poner(M('NAPIA/Rock/descartados/x.mp3'), 'x')
    expect(quedo({}, M('NAPIA'))).toEqual({ donde: 'musica', sumando: false })
    // al revés: esperaba en la Bandeja, se saca la Bandeja y todavía no se escaneó
    poner(M('NAPIA/Pop/p.mp3'), 'p')
    expect(quedo({ lista: 'Pop' }, M('NAPIA'))).toEqual({ donde: 'bandeja' })
    bandeja(null)
    expect(quedo({ lista: 'Pop' }, M('NAPIA'), { activo: true })).toEqual({ donde: 'musica', sumando: true })
  })

  it('la carpeta es la de cuando bajó esa lista: la que manda NAPIA con el fin, aunque NAPIA ahora baje en otro lado o el nombre no sea el de la carpeta', async () => {
    await armar()
    const afuera = path.join(dir, 'Descargas', 'NAPIA')
    poner(M('NAPIA/AC DC/a.mp3'), 'a'); fs.mkdirSync(afuera, { recursive: true })
    await lib.scan(); llegadas.olvidar()
    // la lista se llama «AC/DC»: su carpeta no es la de NAPIA más ese nombre
    expect(quedo({ lista: 'AC/DC', carpeta: M('NAPIA/AC DC') }, afuera)).toEqual({ donde: 'musica', sumando: false })
    // una NAPIA de antes no manda la carpeta: sin poder mirar los archivos, vale la regla de la carpeta y no se inventa un «ya está»
    expect(quedo({ lista: 'No existe' }, M('NAPIA'))).toEqual({ donde: 'musica', faltaEscanear: true })
    expect(quedo({ lista: 'No existe' }, M('NAPIA'), { enteroDesde: (h) => h <= 1000 })).toEqual({ donde: 'musica', sumando: false }) // un escaneo posterior al fin terminó entero
    bandeja(M('NAPIA'))
    expect(quedo({ lista: 'No existe' }, M('NAPIA'))).toEqual({}) // en la Bandeja y su carpeta no está: ahí no espera nada, no se dice
    // afuera de tu música: quedó en su carpeta
    poner(path.join(afuera, 'Rock', 'z.mp3'), 'z')
    expect(quedoFin(lib.db, llegadas.conCarpetas(), fin(), afuera, escaneo())).toEqual({ carpeta: path.join(afuera, 'Rock'), donde: 'afuera' })
    // la lista ya no tiene nada ahí (pasó a tu Música): no se dice dónde
    fs.rmSync(path.join(afuera, 'Rock', 'z.mp3'))
    expect(quedo({}, afuera)).toEqual({})
  })

  it('PAILA anota con cada fin dónde bajaba NAPIA: si después NAPIA cambia de carpeta, lo de esa lista se busca en la de antes', async () => {
    await armar()
    poner(M('NAPIA/Rock/a.mp3'), 'a')
    const datos = path.join(dir, 'datos-napia'), otra = path.join(dir, 'Otra'); fs.mkdirSync(datos); fs.mkdirSync(otra)
    const enlace = (carpeta: string) => escribirEnlace(datos, { hora: Date.now(), corriendo: false, lista: 'Rock', hechos: 1, total: 1, bajados: 1, carpeta, fin: fin({ bajados: 1 }) } as never)
    const lugares: unknown[] = []
    const q = quedoDe({ db: lib.db, vista: () => llegadas.conCarpetas(), setting: (k) => leerAjuste(lib.db, k), escaneo: () => escaneo({ activo: true }) })
    enlace(M('NAPIA'))
    vi.useFakeTimers()
    const parar = vigilarNapia({ jobs: new Jobs(() => {}), db: lib.db, carpetasNapia: () => [datos], raices: () => [M()], cambiarBandeja: () => {}, cambioLista: () => {},
      setting: (k) => leerAjuste(lib.db, k), setSetting: (k, v) => guardarAjuste(lib.db, k, v), quedo: q, alMirar: (e) => { if (e?.fin) lugares.push(q(e.fin, e.carpeta).donde) } })
    try {
      vi.advanceTimersByTime(2000)
      enlace(otra) // NAPIA pasa a bajar afuera de tu música
      vi.setSystemTime(Date.now() + 60_000); vi.advanceTimersByTime(4000)
    } finally { parar(); vi.useRealTimers() }
    expect(JSON.parse(leerAjuste(lib.db, 'napia_fin_carpeta')!)).toEqual({ hora: 1000, carpeta: M('NAPIA') })
    expect(lugares.at(-1)).toBe('musica') // con la carpeta de ahora diría que no sabe (ahí no hay «Rock»)
    expect(quedoFin(lib.db, llegadas.conCarpetas(), fin(), otra, escaneo({ activo: true })).donde).toBeUndefined()
  })

  it('Sonido lo pregunta cada 3 s: la carpeta se lee una vez; de nuevo cuando cambia un escaneo o la Bandeja y, sin cambios, cada tanto según lo que costó mirar', async () => {
    await armar()
    let lecturas = 0, ahora = 0, costo = 0
    const q = quedoFinGuardado((...a) => { lecturas++; ahora += costo; return quedoFin(...a) }, 10_000, () => ahora)
    const ver = (e: Partial<EscaneoVisto> = {}) => q(lib.db, llegadas.conCarpetas(), fin(), M('NAPIA'), escaneo({ vez: 0, ...e }))
    poner(M('NAPIA/Rock/a.mp3'), 'a')
    for (let i = 0; i < 5; i++) { ver({ activo: true }); ahora += 1900 }
    expect(lecturas).toBe(1)
    ahora += 600; ver({ activo: true }) // pasaron 10 s sin cambios: se mira de nuevo
    expect(lecturas).toBe(2)
    ver({ corriendo: true }); ver({ corriendo: true }) // arrancó un escaneo
    expect(lecturas).toBe(3)
    ver({ corriendo: true, vez: 1 }) // terminó uno: pudo cambiar las filas
    expect(lecturas).toBe(4)
    bandeja(M('NAPIA')); ver({ corriendo: true, vez: 1 })
    expect(lecturas).toBe(5)
    // una carpeta que cuesta 2 s mirar no se mira cada 10 s: cada 40 (mirar no pasa del 5 % del tiempo)
    costo = 2000; ver({ vez: 2 })
    expect(lecturas).toBe(6)
    costo = 0; ahora += 39_000; ver({ vez: 2 })
    expect(lecturas).toBe(6)
    ahora += 2000; ver({ vez: 2 })
    expect(lecturas).toBe(7)
  })

  it('con el sistema de verdad: mientras el aviso se muestra nadie tiene tomada la carpeta (se renombra la de arriba), y lo que llega se ve en la próxima mirada', async () => {
    await armar()
    poner(M('NAPIA/Rock/a.mp3'), 'a')
    await lib.scan(); llegadas.olvidar()
    let ahora = 0
    const q = quedoFinGuardado(quedoFin, 10_000, () => ahora)
    const ver = (napia = M('NAPIA')) => q(lib.db, llegadas.conCarpetas(), fin(), napia, escaneo()).sumando
    expect(ver()).toBe(false)
    poner(M('NAPIA/Rock/b.mp3'), 'b')
    expect(ver()).toBe(false) // todavía vale lo guardado
    ahora += 10_001
    expect(ver()).toBeUndefined() // ya no «ya está»: falta escanear
    await new Promise((r) => setTimeout(r, 300))
    fs.renameSync(M('NAPIA'), M('NAPIA movida')) // con el vigía del sistema, en Windows esto daba EPERM mientras PAILA siguiera abierta
    expect(fs.existsSync(M('NAPIA movida/Rock/b.mp3'))).toBe(true)
    expect(fs.readFileSync(path.join(__dirname, '..', 'packages/core/llegada-fin.ts'), 'utf8')).not.toMatch(/fs\.watch\(/)
  })
})
