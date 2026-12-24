// Los datos de NAPIA no se pierden porque una vez no se dejaron leer (E211, 23/12; packages/core/datos/archivo-cuidado.ts), archivo por
// archivo: las listas, lo que aprendió de cada usuario, lo que nadie tenía y la sal de los apuntes. Los ajustes, con las piezas de NAPIA,
// en napia-ajustes-tomados.test.ts; el historial, en napia-historial-cuidado.test.ts. Todo en una carpeta temporal.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ArchivoCuidado, REINTENTO_MS, avisosDeDatos, guardarLoQueEspera, type Definicion } from '@paila/core/datos/archivo-cuidado'
import { Tanda, leerNadie, recordarNadie } from '@paila/core/sockseek/tanda'
import { TandaGuardada } from '@paila/core/sockseek/tanda-guardada'
import { Apuntes } from '@paila/core/sockseek/apuntes'
import type { NapiaList } from '@paila/shared/napia'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ponerIdioma } from '@paila/shared/idioma'
import { AvisosDeDatos } from '../apps/napia/ui/src/AvisosDeDatos'
import { fuentesDe } from '../apps/napia/electron/fuentes'
import { tomar } from './archivo-tomado'

let dir = ''
beforeEach(() => { vi.useFakeTimers(); dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archivo-cuidado-')) })
afterEach(() => { vi.restoreAllMocks(); guardarLoQueEspera(); vi.useRealTimers(); fs.rmSync(dir, { recursive: true, force: true }) })
const json = (f: string) => JSON.parse(fs.readFileSync(f, 'utf8'))
const reintento = (veces = 1) => vi.advanceTimersByTime(REINTENTO_MS * veces)

const CUENTAS: Definicion<Record<string, number>, Record<string, number>> = { que: 'ajustes', vacio: () => ({}), valido: (v) => !!v && typeof v === 'object', aplicar: (a, c) => ({ ...a, ...c }) }

describe('un archivo tomado por otro programa', () => {
  it('no se pisa: lo nuevo espera al lado, se ve igual y se guarda solo cuando se puede', () => {
    const f = path.join(dir, 'x.json'), a = new ArchivoCuidado(f, CUENTAS)
    expect(a.cambiar({ uno: 1 })).toBe(true)
    const soltar = tomar((x) => x === f)
    expect(a.cambiar({ dos: 2 })).toBe(false)
    expect(a.leer()).toEqual({ uno: 1, dos: 2 })
    expect(avisosDeDatos()).toEqual([]) // un instante no es noticia
    reintento()
    expect(avisosDeDatos()).toEqual([{ que: 'ajustes', pasa: 'espera' }])
    soltar()
    expect(json(f)).toEqual({ uno: 1 })
    reintento()
    expect(json(f)).toEqual({ uno: 1, dos: 2 })
    expect(fs.readdirSync(dir)).toEqual(['x.json'])
    expect(avisosDeDatos()).toEqual([])
  })
  it('si NAPIA se cierra así, la próxima vez lo que esperaba se junta con lo de antes', () => {
    const f = path.join(dir, 'x.json')
    new ArchivoCuidado(f, CUENTAS).cambiar({ uno: 1 })
    const soltar = tomar((x) => x === f)
    new ArchivoCuidado(f, CUENTAS).cambiar({ dos: 2 })
    soltar()
    const otra = new ArchivoCuidado(f, CUENTAS)
    expect(otra.leer()).toEqual({ uno: 1, dos: 2 })
    otra.cambiar({ tres: 3 })
    expect(json(f)).toEqual({ uno: 1, dos: 2, tres: 3 })
    expect(fs.readdirSync(dir)).toEqual(['x.json'])
  })
  it('si tampoco se deja leer lo que esperaba, no se pisa ninguno de los dos', () => {
    const f = path.join(dir, 'x.json')
    new ArchivoCuidado(f, CUENTAS).cambiar({ uno: 1 })
    let soltar = tomar((x) => x === f)
    new ArchivoCuidado(f, CUENTAS).cambiar({ dos: 2 })
    soltar(); soltar = tomar((x) => x.startsWith(f))
    const otra = new ArchivoCuidado(f, CUENTAS)
    otra.cambiar({ tres: 3 }); reintento()
    expect(avisosDeDatos()).toEqual([{ que: 'ajustes', pasa: 'sinGuardar' }])
    soltar(); reintento()
    expect(json(f)).toEqual({ uno: 1, dos: 2, tres: 3 })
  })
  it('no se puede escribir en ningún lado (el disco lleno): no se da por guardado, se avisa y se sigue probando', () => {
    const f = path.join(dir, 'x.json'), a = new ArchivoCuidado(f, CUENTAS)
    a.cambiar({ uno: 1 })
    const lleno = vi.spyOn(fs, 'openSync').mockImplementation(() => { throw Object.assign(new Error('sin lugar'), { code: 'ENOSPC' }) })
    expect(a.cambiar({ dos: 2 })).toBe(false)
    reintento(3)
    expect(avisosDeDatos()).toEqual([{ que: 'ajustes', pasa: 'sinGuardar' }])
    expect(json(f)).toEqual({ uno: 1 })
    lleno.mockRestore(); reintento()
    expect(json(f)).toEqual({ uno: 1, dos: 2 })
    expect(avisosDeDatos()).toEqual([])
  })
})

const lista = (name: string, n = 1): NapiaList => ({ name, source: 'x', skipped: [], tracks: Array.from({ length: n }, (_, i) => ({ artist: 'A', title: `T${i}`, album: null, duration: null })) }) as unknown as NapiaList
const nombres = (x: { items: { list: { name: string } }[] }) => x.items.map((i) => i.list.name)
describe('las listas (tanda.json)', () => {
  const armar = (f: string) => { const t = new Tanda(); t.sumar(lista('Larga', 300)); t.sumar(lista('Otra', 40)); t.empezar(t.items[0].id, 'x'); new TandaGuardada(f, t).guardar() }
  it('tomado al abrir: las tres siguen ahí, con la nueva, y sigue sola cuando se deja leer', () => {
    const f = path.join(dir, 'tanda.json'), t = new Tanda(), sigue: boolean[] = []
    armar(f)
    const antes = fs.readFileSync(f, 'utf8'), soltar = tomar((x) => x === f), g = new TandaGuardada(f, t, (s) => sigue.push(s))
    expect(g.retomar()).toBe(false)
    t.sumar(lista('Nueva')); g.guardar(); reintento()
    expect(avisosDeDatos()).toEqual([{ que: 'listas', pasa: 'espera' }])
    soltar()
    expect(fs.readFileSync(f, 'utf8')).toBe(antes)
    reintento()
    expect([nombres(t), sigue]).toEqual([['Larga', 'Otra', 'Nueva'], [true]])
    expect(nombres(json(f)).sort()).toEqual(['Larga', 'Nueva', 'Otra'])
    // desde acá manda lo que hay en pantalla: sacar una de las de antes la saca
    t.sacar(t.items[1].id); g.guardar()
    expect(nombres(json(f))).toEqual(['Larga', 'Nueva'])
  })
  it('tomado todo el rato y NAPIA se cierra: la próxima vez están todas', () => {
    const f = path.join(dir, 'tanda.json'), t = new Tanda()
    armar(f)
    const soltar = tomar((x) => x === f), g = new TandaGuardada(f, t)
    g.retomar(); t.sumar(lista('Nueva')); g.congelar(); guardarLoQueEspera()
    soltar()
    const otra = new Tanda()
    expect(new TandaGuardada(f, otra).retomar()).toBe(true)
    expect(nombres(otra)).toEqual(['Larga', 'Otra', 'Nueva'])
  })
  it('con ceros por un corte de luz: queda aparte, se avisa y se empieza otro', () => {
    const f = path.join(dir, 'tanda.json'), t = new Tanda()
    fs.writeFileSync(f, Buffer.alloc(200))
    const g = new TandaGuardada(f, t)
    g.retomar(); t.sumar(lista('Nueva')); g.guardar()
    const aparte = fs.readdirSync(dir).filter((x) => x.startsWith('tanda.json.roto-'))
    expect(aparte).toHaveLength(1)
    expect(fs.readFileSync(path.join(dir, aparte[0]))).toEqual(Buffer.alloc(200))
    expect(avisosDeDatos()).toContainEqual({ que: 'listas', pasa: 'roto', aparte: aparte[0] })
    expect(nombres(json(f))).toEqual(['Nueva'])
  })
})

describe('lo que NAPIA aprende', () => {
  it('fuentes.json tomado al abrir: lo nuevo se suma a lo de antes, también en lo que lee sockseek', () => {
    const f = path.join(dir, 'fuentes.json'), a = fuentesDe(dir)
    for (const u of ['ana', 'ana', 'beto']) a.anotar(u, { tipo: 'trucha', archivo: `${u}.flac` })
    a.cerrar()
    const soltar = tomar((x) => x === f), b = fuentesDe(dir)
    b.anotar('ana', { tipo: 'buena' }); b.anotar('dora', { tipo: 'buena' }); b.cerrar()
    soltar()
    expect(Object.keys(json(f).usuarios)).toEqual(['ana', 'beto'])
    reintento()
    expect(json(f).usuarios).toMatchObject({ ana: { truchas: 2, buenas: 1 }, beto: { truchas: 1 }, dora: { buenas: 1 } })
    b.anotar('dora', { tipo: 'buena' }); b.cerrar()
    expect(json(f).usuarios).toMatchObject({ ana: { truchas: 2, buenas: 1 }, dora: { buenas: 2 } }) // sin contar dos veces
    expect(fs.readFileSync(b.notas, 'utf8')).toContain('ana')
  })
  it('nadie-lo-tiene.json tomado: la memoria de 14 días se conserva y se suma lo de esta lista', () => {
    const f = path.join(dir, 'nadie-lo-tiene.json'), ahora = Date.now(), uno = (title: string, state: string) => ({ artist: 'A', title, state })
    recordarNadie(f, [uno('Uno', 'noEncontrado'), uno('Dos', 'noEncontrado')], ahora)
    const soltar = tomar((x) => x === f)
    expect(Object.keys(recordarNadie(f, [uno('Tres', 'noEncontrado'), uno('Uno', 'bajado')], ahora))).toEqual(['a|dos', 'a|tres'])
    soltar(); reintento()
    expect(Object.keys(json(f))).toEqual(['a|dos', 'a|tres'])
    expect(Object.keys(leerNadie(f, ahora))).toEqual(['a|dos', 'a|tres'])
  })
  it('sal.txt tomada: no se inventa otra; los apuntes esperan sin escribir ningún nombre y salen con el código de siempre', () => {
    const carpeta = path.join(dir, 'apuntes'), f = path.join(carpeta, 'sal.txt'), sal = Apuntes.sal(carpeta)
    expect(sal).toMatch(/^[0-9a-f]{32}$/)
    const codigo = new Apuntes({ carpeta }).codigo('ana'), soltar = tomar((x) => x === f), ap = new Apuntes({ carpeta })
    ap.calidad(null, 'ana', { tipo: 'buena' })
    expect(fs.readdirSync(carpeta)).toEqual(['sal.txt'])
    soltar()
    ap.calidad(null, 'beto', { tipo: 'buena' })
    expect(fs.readFileSync(f, 'utf8')).toBe(sal)
    const texto = fs.readFileSync(path.join(carpeta, fs.readdirSync(carpeta).find((x) => x.endsWith('.jsonl'))!), 'utf8')
    expect(texto.trim().split('\n').map((l) => JSON.parse(l).u)).toEqual([codigo, new Apuntes({ carpeta }).codigo('beto')])
    expect(texto).not.toMatch(/ana|beto|sin-codigo/)
  })
})

describe('lo que quedó al lado de otra vez, si al abrir también está tomado (24/12)', () => {
  /** Otra NAPIA, sin nada en memoria de la anterior (ni sus relojes). */
  const otraNapia = async () => { vi.clearAllTimers(); vi.resetModules(); const [c, g, f] = await Promise.all([import('@paila/core/datos/archivo-cuidado'), import('@paila/core/sockseek/tanda-guardada'), import('../apps/napia/electron/fuentes')]); return { ...c, ...g, ...f } }
  /** Una vez: el archivo estuvo tomado todo el rato, pasó `algo` y NAPIA se cerró. Queda `<archivo>.pendiente`. */
  const conTomado = async (f: string, algo: (n: Awaited<ReturnType<typeof otraNapia>>) => void) => { const n = await otraNapia(), soltar = tomar((x) => x === f); algo(n); soltar(); expect(fs.existsSync(`${f}.pendiente`)).toBe(true) }
  /** En qué orden se dejan leer los dos: cada paso dice cuál sigue tomado. */
  const ORDENES = [['solo el de al lado', ['.pendiente']], ['los dos, y primero se suelta el de al lado', ['*', '']], ['los dos, y primero se suelta el archivo', ['*', '.pendiente']]] as const
  const soltandoDeA = (f: string, pasos: readonly string[], alAbrir: () => void) => { for (const [i, p] of pasos.entries()) { const soltar = tomar((x) => (p === '*' ? x.startsWith(f) : x === f + p)); if (i) reintento(); else alAbrir(); soltar() } reintento() }

  it.each(ORDENES)('las listas: %s. Aparecen todas, y el guardado que sigue no borra ninguna', async (_n, pasos) => {
    const f = path.join(dir, 'tanda.json'), antes = new Tanda()
    antes.sumar(lista('Larga', 300)); antes.sumar(lista('Otra', 40)); new TandaGuardada(f, antes).guardar()
    await conTomado(f, (n) => { const t = new Tanda(), g = new n.TandaGuardada(f, t); g.retomar(); t.sumar(lista('Nueva')); g.congelar() })
    const n = await otraNapia(), t = new Tanda()
    let g!: TandaGuardada
    soltandoDeA(f, pasos, () => { g = new n.TandaGuardada(f, t) as never; g.retomar(); t.sumar(lista('De hoy')); g.guardar() })
    expect(nombres(t).sort()).toEqual(['De hoy', 'Larga', 'Nueva', 'Otra'])
    g.guardar()
    expect(nombres(json(f)).sort()).toEqual(['De hoy', 'Larga', 'Nueva', 'Otra'])
    t.sacar(t.items.find((i) => i.list.name === 'Nueva')!.id); g.guardar() // y si después la sacás, no vuelve
    expect(nombres(json(f)).sort()).toEqual(['De hoy', 'Larga', 'Otra'])
    expect(fs.readdirSync(dir)).toEqual(['tanda.json'])
  })
  it.each(ORDENES)('lo aprendido de cada usuario: %s. Está todo, contado una vez', async (_n, pasos) => {
    const f = path.join(dir, 'fuentes.json'), a = fuentesDe(dir)
    a.anotar('ana', { tipo: 'trucha', archivo: 'a.flac' }); a.cerrar()
    await conTomado(f, (n) => { const b = n.fuentesDe(dir); b.anotar('ana', { tipo: 'buena' }); b.anotar('beto', { tipo: 'buena' }); b.cerrar() })
    const n = await otraNapia()
    let c!: ReturnType<typeof fuentesDe>
    soltandoDeA(f, pasos, () => { c = n.fuentesDe(dir); c.anotar('dora', { tipo: 'buena' }); c.cerrar() })
    c.anotar('dora', { tipo: 'buena' }); c.cerrar()
    expect(json(f).usuarios).toMatchObject({ ana: { truchas: 1, buenas: 1 }, beto: { buenas: 1 }, dora: { buenas: 2 } })
    expect(fs.existsSync(`${f}.pendiente`)).toBe(false)
  })
})

it('la persona lo ve en palabras simples, en los dos idiomas; si todo anda, nada', () => {
  const dice = (...a: Parameters<typeof AvisosDeDatos>[0]['datos'] & object) => renderToStaticMarkup(createElement(AvisosDeDatos, { datos: a })).replace(/<[^>]+>/g, '')
  expect(dice()).toBe('')
  expect(dice({ que: 'listas', pasa: 'espera' })).toBe('NAPIA no puede abrir tus listas: otro programa está usando el archivo. Lo nuevo queda guardado aparte y NAPIA sigue probando sola.')
  expect(dice({ que: 'ajustes', pasa: 'sinGuardar' })).toBe('NAPIA no puede guardar tus ajustes. Sigue probando sola; si la cerrás ahora, lo último se pierde. Fijate que haya lugar en el disco.')
  expect(dice({ que: 'historial', pasa: 'roto', aparte: 'historial.json.roto-2026' })).toBe('El archivo con el historial estaba dañado. NAPIA lo dejó aparte (historial.json.roto-2026) y empezó otro.')
  ponerIdioma('en')
  try { expect(dice({ que: 'listas', pasa: 'espera' })).toContain('another program is using the file') } finally { ponerIdioma('es') }
})
