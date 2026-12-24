// PAILA y NAPIA se actualizan con el mismo instalador: las dos buscan versiones nuevas, pero sin pisarse (un turno compartido en la
// carpeta de datos de PAILA), respetando «buscar al abrir» de PAILA, y al instalar se cierran las dos. Sin reloj ni red: el tiempo,
// los procesos vivos y las respuestas del servidor entran por parámetro; los «dos programas» son dos actualizadores con otro pid.
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { crearActualizador, type DepsActualizador } from '@paila/core/actualizador'
import { DURA_TURNO, avisarInstalacion, bajandoOtro, guardarAjustes, instalacionPedida, leerAjustes, ocupacionDe, publicarEstado, soltarTurno, tomarTurno, vigilar } from '@paila/core/actualizar-compartido'
import type { UpdateState } from '@paila/shared/types'

const FEED = 'https://ejemplo.test/releases/latest/download'
const instalador = crypto.randomBytes(5000)
const sha = crypto.createHash('sha512').update(instalador).digest('base64')
const yml = `version: 9.9.9\nfiles:\n  - url: PAILA-9.9.9.exe\n    sha512: ${sha}\n    size: ${instalador.length}\npath: PAILA-9.9.9.exe\nsha512: ${sha}\nreleaseDate: '2026-12-14T10:00:00.000Z'\n`
let tmp = '', pedidos: string[] = [], frenarInstalador: Promise<void> | null = null

/** Un servidor de mentira: lo que se pidió queda anotado; el instalador puede quedar esperando hasta soltarlo. */
const fetchFalso = (async (url: string) => {
  pedidos.push(String(url).split('/').pop()!)
  if (String(url).endsWith('latest.yml')) return new Response(yml)
  if (String(url).endsWith('PAILA-9.9.9.exe')) { await frenarInstalador; return new Response(instalador, { headers: { 'content-length': String(instalador.length) } }) }
  return new Response('', { status: 404 }) // lo que trae la versión: no hay
}) as unknown as typeof fetch

/** Un «programa» (PAILA o NAPIA) con su pid: lo que pasó con el instalador y con salir queda anotado. */
function programa(quien: 'PAILA' | 'NAPIA', pid: number, o: { auto?: boolean; ocupada?: string | null; skip?: string | null } = {}) {
  const hecho = { instalado: [] as { file: string; reabrir: boolean }[], salio: 0, estados: [] as UpdateState[] }
  const deps: DepsActualizador = {
    quien, feed: FEED, current: '1.1.4', dir: path.join(tmp, 'actualizaciones'), compartida: tmp, pid, vivo: () => true, ahora: 1_000_000,
    why: () => null, portable: false, mac: false, idioma: () => 'es',
    ajustes: { auto: () => o.auto ?? leerAjustes(tmp).auto, skip: () => o.skip ?? null, ponerSkip: () => {}, ponerAuto: () => {}, ultima: () => null, ponerUltima: () => {} },
    enviar: (s) => hecho.estados.push(s), ocupada: () => o.ocupada ?? null,
    instalador: (file, reabrir) => hecho.instalado.push({ file, reabrir }), salir: () => { hecho.salio++ }, abrirPagina: () => {},
    fetch: fetchFalso, programar: (f) => f(),
  }
  return { act: crearActualizador(deps), hecho }
}

beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-actualizador-')); pedidos = []; frenarInstalador = null })
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

describe('el turno compartido (sin reloj)', () => {
  const vivo = () => true
  it('uno solo busca o baja a la vez; el otro ve de quién es', () => {
    expect(tomarTurno(tmp, 'PAILA', 'bajando', { pid: 10, ahora: 1000, vivo }).ok).toBe(true)
    const r = tomarTurno(tmp, 'NAPIA', 'buscando', { pid: 20, ahora: 2000, vivo })
    expect(r.ok).toBe(false)
    expect(!r.ok && r.de.quien).toBe('PAILA')
    expect(bajandoOtro(tmp, { pid: 20, ahora: 2000, vivo })?.quien).toBe('PAILA')
    expect(bajandoOtro(tmp, { pid: 10, ahora: 2000, vivo })).toBeNull() // el que baja no es «otro» para sí mismo
    soltarTurno(tmp, 20) // soltar el turno de otro no hace nada
    expect(tomarTurno(tmp, 'NAPIA', 'buscando', { pid: 20, ahora: 2000, vivo }).ok).toBe(false)
    soltarTurno(tmp, 10)
    expect(tomarTurno(tmp, 'NAPIA', 'buscando', { pid: 20, ahora: 2000, vivo }).ok).toBe(true)
  })
  it('un turno vencido o de un proceso que ya no está se pasa', () => {
    tomarTurno(tmp, 'PAILA', 'bajando', { pid: 10, ahora: 1000, vivo })
    expect(tomarTurno(tmp, 'NAPIA', 'bajando', { pid: 20, ahora: 1000 + DURA_TURNO.bajando - 1, vivo }).ok).toBe(false)
    expect(tomarTurno(tmp, 'NAPIA', 'bajando', { pid: 20, ahora: 1000 + DURA_TURNO.bajando + 1, vivo }).ok).toBe(true)
    soltarTurno(tmp, 20)
    tomarTurno(tmp, 'PAILA', 'bajando', { pid: 10, ahora: 5000, vivo })
    expect(tomarTurno(tmp, 'NAPIA', 'bajando', { pid: 20, ahora: 5001, vivo: () => false }).ok).toBe(true) // PAILA se cayó sin soltarlo
  })
  it('sin archivo de ajustes, buscar al abrir está prendida; lo que decide PAILA queda para NAPIA', () => {
    expect(leerAjustes(tmp)).toEqual({ auto: true, skip: null })
    guardarAjustes(tmp, { auto: false, skip: '9.9.9' })
    expect(leerAjustes(tmp)).toEqual({ auto: false, skip: '9.9.9' })
  })
})

describe('NAPIA busca al abrir con ventana: ni en la bandeja ni bajando sola', () => {
  it('solo el modo «ventana» busca', async () => {
    for (const modo of ['bandeja', 'bajando'] as const) { await programa('NAPIA', 20).act.sola(modo) }
    expect(pedidos).toEqual([])
    const n = programa('NAPIA', 20)
    expect((await n.act.sola('ventana')).phase).toBe('hay')
    expect(n.hecho.estados.at(-1)?.available?.version).toBe('9.9.9')
    expect(pedidos.filter((p) => p === 'latest.yml')).toHaveLength(1)
  })
  it('busca una sola vez por apertura de programa', async () => {
    const n = programa('NAPIA', 20)
    await n.act.sola('ventana'); await n.act.sola('ventana')
    expect(pedidos.filter((p) => p === 'latest.yml')).toHaveLength(1)
  })
  it('si en PAILA se apagó la búsqueda automática, NAPIA no busca', async () => {
    guardarAjustes(tmp, { auto: false })
    const n = programa('NAPIA', 20)
    expect((await n.act.sola('ventana')).phase).toBe('quieta')
    expect(pedidos).toEqual([])
  })
  it('si PAILA está buscando justo ahora, NAPIA no busca a la vez', async () => {
    tomarTurno(tmp, 'PAILA', 'buscando', { pid: 10, ahora: 1_000_000, vivo: () => true })
    const n = programa('NAPIA', 20)
    await n.act.sola('ventana')
    expect(pedidos).toEqual([])
    soltarTurno(tmp, 10)
    await n.act.sola('ventana')
    expect(pedidos).toContain('latest.yml')
  })
  it('la versión que PAILA decidió saltear no se avisa', async () => {
    const n = programa('NAPIA', 20, { skip: '9.9.9' })
    expect((await n.act.sola('ventana')).phase).toBe('quieta')
  })
})

describe('el instalador no se baja dos veces', () => {
  it('si PAILA lo está bajando, NAPIA espera; cuando termina, NAPIA usa lo bajado sin pedirlo de nuevo', async () => {
    const paila = programa('PAILA', 10), napia = programa('NAPIA', 20)
    await paila.act.check(); await napia.act.check()
    let soltar!: () => void
    frenarInstalador = new Promise<void>((r) => { soltar = r })
    const bajaPaila = paila.act.download()
    await new Promise((r) => setTimeout(r, 20)) // PAILA ya pidió el instalador y está esperando
    expect((await napia.act.actualizar()).error).toMatch(/PAILA ya está bajando/)
    expect(pedidos.filter((p) => p.endsWith('.exe'))).toHaveLength(1)
    soltar()
    expect((await bajaPaila).phase).toBe('lista')
    // ahora NAPIA: el instalador ya está en la carpeta compartida, verificado: no lo vuelve a pedir
    const r = await napia.act.actualizar()
    expect(r.error ?? null).toBeNull()
    expect(pedidos.filter((p) => p.endsWith('.exe'))).toHaveLength(1)
    expect(napia.hecho.instalado).toHaveLength(1)
    expect(napia.hecho.instalado[0].reabrir).toBe(true)
    expect(path.dirname(napia.hecho.instalado[0].file)).toBe(path.join(tmp, 'actualizaciones'))
  })
})

describe('instalar cierra los dos programas', () => {
  it('avisa al otro (también a NAPIA en la bandeja), que se cierra solo; uno de antes del arranque no cuenta', async () => {
    const n = programa('NAPIA', 20)
    await n.act.check(); await n.act.actualizar()
    expect(n.hecho.salio).toBe(1)
    // PAILA, abierta antes del aviso, lo ve en su vigilancia y se cierra; el aviso de una instalación anterior no cuenta
    let cerro = 0, reloj = 2_000_000
    const v = vigilar(tmp, 'PAILA', { ocupada: () => null, cerrar: () => { cerro++ }, sinReloj: true, ahora: () => reloj })
    expect(cerro).toBe(0) // el aviso de arriba (1_000_000) es de antes de que arrancara esta PAILA
    reloj = 2_000_500; avisarInstalacion(tmp, 'NAPIA', { pid: 20, ahora: reloj })
    v.tic()
    expect(cerro).toBe(1)
    v.parar()
    expect(instalacionPedida(tmp, 3_000_000, { ahora: 3_000_100 })).toBe(false) // un programa que arranca después no se cierra por el aviso viejo
    expect(instalacionPedida(tmp, 0, { ahora: 2_000_500 + 10 * 60_000 })).toBe(false) // vencido
  })
  it('no instala si el otro programa está haciendo algo que no se puede cortar', async () => {
    const paila = programa('PAILA', 10)
    await paila.act.check(); await paila.act.download()
    publicarEstado(tmp, 'NAPIA', { pid: 20, ocupada: 'bajando música' })
    expect(ocupacionDe(tmp, 'NAPIA', () => true)).toBe('bajando música')
    const r = await paila.act.actualizar()
    expect(r.error).toMatch(/NAPIA está bajando música/)
    expect(paila.hecho.instalado).toHaveLength(0)
    publicarEstado(tmp, 'NAPIA', { pid: 20, ocupada: null })
    expect((await paila.act.instalar('ahora')).error ?? null).toBeNull()
    expect(paila.hecho.instalado).toHaveLength(1)
  })
  it('no instala si este mismo programa está ocupado', async () => {
    const n = programa('NAPIA', 20, { ocupada: 'bajando música' })
    await n.act.check(); await n.act.download()
    expect((await n.act.instalar('ahora')).error).toMatch(/NAPIA está bajando música/)
    expect(n.hecho.instalado).toHaveLength(0)
  })
})

describe('cableado de NAPIA', () => {
  const leer = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8')
  it('la búsqueda al abrir solo está en crearVentana, y no en pruebas, oculta ni bajando sola', () => {
    const main = leer('apps/napia/electron/main.ts')
    expect(main.match(/actualizaciones\.alAbrirVentana\(\)/g)).toHaveLength(1)
    expect(main).toMatch(/if \(!snapshot && !oculta && !bajarSola\(process\.argv\)\) actualizaciones\.alAbrirVentana\(\)/)
    // el arranque en la bandeja no pasa por crearVentana: sale antes. La única vez que abre la ventana es para avisar que la
    // cuenta de Soulseek no abrió (E153): ahí la persona la ve, y buscar una versión nueva es lo de siempre
    expect(main).toMatch(/enBandeja\(process\.argv\) && !snapshot\) \{\n      if \(segundo\.alArrancarOculta\(\) === 'salir'\) \{ app\.quit\(\); return \}\n[^\n]*\n      void cuentaNoAbrio\(\(\) => napia\.ajustes\.info\(\)\)\.then\(\(no\) => \{ if \(no && !win\) crearVentana\(\) \}\)\n      return\n    \}\n    crearVentana/)
  })
})
