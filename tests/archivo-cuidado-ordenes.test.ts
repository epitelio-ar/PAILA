// Los archivos de datos de NAPIA cuando otro programa los toma y los suelta (core/datos/archivo-cuidado.ts): con algo que quedó al lado de
// otra vez (`.pendiente`), se prueban TODOS los órdenes de hasta 2 pasos de tomar, soltar, reintentar, sumar y sacar, desde los 4 arranques.
// Pase lo que pase en el medio, al final está todo: en pantalla, en el disco y para la próxima vez. Es la prueba de la revisión del 24/12
// (E208); con `ORDENES_LARGO=4` corre todos los de hasta 4 pasos (unos minutos).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { avisosDeDatos, guardarLoQueEspera } from '@paila/core/datos/archivo-cuidado'
import { Tanda } from '@paila/core/sockseek/tanda'
import { TandaGuardada } from '@paila/core/sockseek/tanda-guardada'
import type { NapiaList } from '@paila/shared/napia'
import { fuentesDe } from '../apps/napia/electron/fuentes'

const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-ordenes-'))
const json = (f: string) => JSON.parse(fs.readFileSync(f, 'utf8'))
const lista = (name: string): NapiaList => ({ name, source: 'x', skipped: [], tracks: [{ artist: 'A', title: `${name} uno`, album: null, duration: null }] }) as unknown as NapiaList
const nombres = (t: { items: { list: { name: string } }[] }) => t.items.map((i) => i.list.name).sort()

/** Tomados del todo (ni leer ni reemplazar ni borrar) y tomados «solo para escribir» (se leen, no se reemplazan ni se borran). */
const tomados = new Set<string>(), sinEscribir = new Set<string>()
const error = (code: string, a: string) => Object.assign(new Error(`${code}: tomado, '${a}'`), { code })
beforeAll(() => {
  const leer = fs.readFileSync, ren = fs.renameSync, rm = fs.rmSync
  vi.spyOn(fs, 'readFileSync').mockImplementation(((a: string, ...x: never[]) => { if (typeof a === 'string' && tomados.has(a)) throw error('EBUSY', a); return leer(a, ...x) }) as never)
  vi.spyOn(fs, 'renameSync').mockImplementation(((de: string, a: string) => { for (const x of [de, a]) if (tomados.has(x) || sinEscribir.has(x)) throw error('EPERM', x); return ren(de, a) }) as never)
  vi.spyOn(fs, 'rmSync').mockImplementation(((a: string, o: never) => { if (tomados.has(a) || sinEscribir.has(a)) throw error('EPERM', a); return rm(a, o) }) as never)
  vi.spyOn(fs, 'fsyncSync').mockImplementation(() => {})
  vi.spyOn(Atomics, 'wait').mockReturnValue('timed-out')
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})
afterAll(() => { vi.useRealTimers(); vi.restoreAllMocks(); tomados.clear(); sinEscribir.clear(); guardarLoQueEspera(); fs.rmSync(BASE, { recursive: true, force: true }) })

type Paso = 'Tm' | 'Sm' | 'Tp' | 'Sp' | 'Tw' | 'Sw' | 'R' | 'A' | 'X'
const PASOS: Paso[] = ['Tm', 'Sm', 'Tp', 'Sp', 'Tw', 'Sw', 'R', 'A', 'X']
const INICIOS = ['', 'm', 'p', 'mp'] as const
const LARGO = Number(process.env.ORDENES_LARGO ?? 2)
function* todos(largo: number): Generator<Paso[]> { if (!largo) { yield []; return } for (const r of todos(largo - 1)) for (const p of PASOS) yield [...r, p] }
describe('las listas: quedó «Nueva» al lado de otra vez; se abre con algo tomado y pasa de todo en el medio', () => {
  const dir = path.join(BASE, 'ordenes-tanda'), f = path.join(dir, 'tanda.json'), p = `${f}.pendiente`
  let principal = '', alLado = ''
  beforeAll(() => {
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true })
    const t0 = new Tanda(); for (const n of ['Larga', 'Otra', 'Chica']) t0.sumar(lista(n)); new TandaGuardada(f, t0).guardar()
    tomados.add(f)
    const t1 = new Tanda(), g1 = new TandaGuardada(f, t1); g1.retomar(); t1.sumar(lista('Nueva')); g1.congelar()
    tomados.clear()
    principal = fs.readFileSync(f, 'utf8'); alLado = fs.readFileSync(p, 'utf8')
    expect([nombres(json(f)), nombres(json(p)[0])]).toEqual([['Chica', 'Larga', 'Otra'], ['Nueva']])
    guardarLoQueEspera() // la de la «vez anterior» ya no existe: que no toque más el archivo
    fs.writeFileSync(f, principal); fs.writeFileSync(p, alLado)
  })

  /** Corre un orden. Devuelve '' si al final está todo (en pantalla, en el disco y para la próxima vez), o qué falló. */
  function correr(inicio: string, pasos: Paso[]): string {
    tomados.clear(); sinEscribir.clear()
    for (const x of fs.readdirSync(dir)) fs.rmSync(path.join(dir, x), { force: true })
    fs.writeFileSync(f, principal); fs.writeFileSync(p, alLado)
    if (inicio.includes('m')) tomados.add(f)
    if (inicio.includes('p')) tomados.add(p)
    const t = new Tanda(), g = new TandaGuardada(f, t), reintento = () => (g as unknown as { disco: { reintentar: () => void } }).disco.reintentar()
    const esperado = new Set(['Larga', 'Otra', 'Chica', 'Nueva'])
    let k = 0
    g.retomar()
    for (const paso of pasos) {
      if (paso === 'Tm') tomados.add(f); else if (paso === 'Sm') tomados.delete(f)
      else if (paso === 'Tp') tomados.add(p); else if (paso === 'Sp') tomados.delete(p)
      else if (paso === 'Tw') sinEscribir.add(f); else if (paso === 'Sw') sinEscribir.delete(f)
      else if (paso === 'R') reintento()
      else if (paso === 'A') { const n = `Sumada ${k++}`; t.sumar(lista(n)); esperado.add(n); g.guardar() }
      else if (t.items.length) { const it = t.items[0]; t.sacar(it.id); esperado.delete(it.list.name); g.guardar() } // la persona saca la primera que ve
    }
    tomados.clear(); sinEscribir.clear()
    reintento(); reintento(); reintento()
    const quiero = [...esperado].sort().join(', ')
    if (nombres(t).join(', ') !== quiero) return `en pantalla: [${nombres(t).join(', ')}], tenía que haber [${quiero}]`
    g.guardar(); reintento()
    if (nombres(json(f)).join(', ') !== quiero) return `en el disco: [${nombres(json(f)).join(', ')}], tenía que haber [${quiero}]`
    if (fs.readdirSync(dir).join() !== 'tanda.json') return `quedó algo de más: ${fs.readdirSync(dir).join(', ')}`
    const t3 = new Tanda(); new TandaGuardada(f, t3).retomar()
    if (nombres(t3).join(', ') !== quiero) return `la próxima vez: [${nombres(t3).join(', ')}], tenía que haber [${quiero}]`
    if (avisosDeDatos().length) return `quedó un aviso: ${JSON.stringify(avisosDeDatos())}`
    return ''
  }

  it('todos los órdenes cortos, desde los 4 arranques', () => {
    const fallas: string[] = []
    for (const inicio of INICIOS) for (let largo = 0; largo <= LARGO; largo++) for (const pasos of todos(largo)) { const r = correr(inicio, pasos); if (r) fallas.push(`[abre con «${inicio}» tomado] ${pasos.join(' ')} → ${r}`) }
    expect(fallas).toEqual([])
  }, 600_000)
})

describe('lo aprendido de cada usuario (fuentes.json): lo mismo, y que nada se cuente dos veces', () => {
  const dir = path.join(BASE, 'ordenes-fuentes'), f = path.join(dir, 'fuentes.json'), p = `${f}.pendiente`
  let principal = '', alLado = ''
  beforeAll(() => {
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true })
    const a = fuentesDe(dir); a.anotar('ana', { tipo: 'trucha', archivo: 'a.flac' }); a.cerrar()
    tomados.add(f)
    const b = fuentesDe(dir); b.anotar('ana', { tipo: 'buena' }); b.anotar('beto', { tipo: 'buena' }); b.cerrar()
    tomados.clear()
    principal = fs.readFileSync(f, 'utf8'); alLado = fs.readFileSync(p, 'utf8')
    guardarLoQueEspera()
    fs.writeFileSync(f, principal); fs.writeFileSync(p, alLado)
  })
  const PF = PASOS.filter((x) => x !== 'X')
  function correr(inicio: string, pasos: Paso[]): string {
    tomados.clear(); sinEscribir.clear()
    for (const x of fs.readdirSync(dir)) fs.rmSync(path.join(dir, x), { force: true })
    fs.writeFileSync(f, principal); fs.writeFileSync(p, alLado)
    if (inicio.includes('m')) tomados.add(f)
    if (inicio.includes('p')) tomados.add(p)
    const c = fuentesDe(dir)
    let dora = 0
    for (const paso of pasos) {
      if (paso === 'Tm') tomados.add(f); else if (paso === 'Sm') tomados.delete(f)
      else if (paso === 'Tp') tomados.add(p); else if (paso === 'Sp') tomados.delete(p)
      else if (paso === 'Tw') sinEscribir.add(f); else if (paso === 'Sw') sinEscribir.delete(f)
      else if (paso === 'R') guardarLoQueEspera()
      else { c.anotar('dora', { tipo: 'buena' }); dora++; c.cerrar() }
    }
    tomados.clear(); sinEscribir.clear()
    guardarLoQueEspera(); guardarLoQueEspera(); guardarLoQueEspera()
    c.anotar('dora', { tipo: 'buena' }); dora++; c.cerrar(); guardarLoQueEspera()
    const u = json(f).usuarios as Record<string, { buenas?: number; truchas?: number }>
    const hay = JSON.stringify([u.ana?.truchas, u.ana?.buenas, u.beto?.buenas, u.dora?.buenas]), quiero = JSON.stringify([1, 1, 1, dora])
    if (hay !== quiero) return `en el disco [ana truchas, ana buenas, beto buenas, dora buenas] = ${hay}, tenía que ser ${quiero}`
    if (fs.existsSync(p)) return 'quedó el de al lado'
    if (avisosDeDatos().length) return `quedó un aviso: ${JSON.stringify(avisosDeDatos())}`
    return ''
  }
  it('todos los órdenes cortos, desde los 4 arranques', () => {
    const fallas: string[] = []
    const rec = function* (largo: number): Generator<Paso[]> { if (!largo) { yield []; return } for (const r of rec(largo - 1)) for (const x of PF) yield [...r, x] }
    for (const inicio of INICIOS) for (let largo = 0; largo <= LARGO; largo++) for (const pasos of rec(largo)) { const r = correr(inicio, pasos); if (r) fallas.push(`[abre con «${inicio}» tomado] ${pasos.join(' ')} → ${r}`) }
    expect(fallas).toEqual([])
  }, 600_000)
})
