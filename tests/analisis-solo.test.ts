// Los temas nuevos se analizan solos, en segundo plano (core/analisis-solo.ts, electron/analisis-solo.ts; el autor, 12/12): qué
// cuenta como pendiente, cuándo arranca y cuándo espera (batería, PAILA ocupada, apagado), que no reintenta cada minuto lo que no se
// pudo leer, el ritmo (pocos núcleos mientras usás la compu, pausa a batería) y la pausa durante un trabajo pesado.
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { EstadoAnalisisSolo, IntensityInfo } from '@paila/shared/types'

const power = Object.assign(new EventEmitter(), { battery: false, idle: 0, isOnBatteryPower() { return this.battery }, getSystemIdleTime() { return this.idle } })
vi.mock('electron', () => ({ powerMonitor: power, utilityProcess: {} }))
vi.mock('node:child_process', async (orig) => ({ ...(await orig<typeof import('node:child_process')>()), execFile: () => {} }))
const canales = vi.hoisted(() => new Map<string, (...a: unknown[]) => unknown>())
vi.mock('../apps/paila/electron/pedidos', () => ({ pedido: (c: string, fn: (...a: unknown[]) => unknown) => { canales.set(c, fn) } }))
vi.mock('node:os', async (orig) => {
  const real = await orig<typeof import('node:os')>()
  const fijo = { freemem: () => 16e9, availableParallelism: () => 8 }
  return { ...real, ...fijo, default: { ...real, ...fijo } }
})

const { openDb } = await import('@paila/core/db')
const { AJUSTE_ANALISIS_SOLO, AnalisisSolo, decidir, hayTrabajoPesado, pendientesAlDia, pendientesNuevos } = await import('@paila/core/analisis-solo')
const { ANALYSIS_VERSION } = await import('@paila/core/queue')
const { plan } = await import('@paila/core/analysis/intensity')
const { LibraryJob } = await import('@paila/core/libraryjob')
const { Slots } = await import('@paila/core/analysis/slots')
const { IntensityControl } = await import('../apps/paila/electron/intensity')
const { vigilarAnalisisSolo } = await import('../apps/paila/electron/analisis-solo')

type Db = ReturnType<typeof openDb>
let dir: string
let db: Db
let n = 1
const tema = (root = 1, kind = 'musica') => { const id = n++; db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, artist, title) VALUES (?, ?, ?, 10, 1, ?, 'mp3', 'A', 'B')").run(id, root, `${id}.mp3`, kind); return id }
const analizado = (id: number, size = 10, mtime = 1) => db.prepare("INSERT OR REPLACE INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, grade) VALUES (?, ?, ?, ?, ?, 'A')").run(id, ANALYSIS_VERSION, size, mtime, '')

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-analisis-solo-'))
  db = openDb(path.join(dir, 'paila.db'))
  db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
  db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
  db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (2, 1, 'Otro', '')").run()
})
afterAll(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('la cola: qué cuenta como tema sin analizar', () => {
  it('cuenta lo nuevo y lo cambiado; no lo ya analizado, ni lo ilegible, ni lo de un disco que no está', () => {
    const viejo = tema(); analizado(viejo)
    const nuevo = tema()
    const cambiado = tema(); analizado(cambiado, 99) // se analizó con otro tamaño: el archivo cambió
    const roto = tema(); db.prepare("UPDATE files SET error = 'no se puede leer' WHERE id = ?").run(roto)
    tema(2) // en una carpeta que no está conectada
    const p = pendientesNuevos(db, [1])
    expect(p.n).toBe(2)
    expect(pendientesNuevos(db, [1, 2]).n).toBe(3)
    expect(pendientesNuevos(db, []).n).toBe(0)
    // la firma cambia si cambia lo pendiente, aunque sean los mismos números
    analizado(nuevo); analizado(cambiado)
    expect(pendientesNuevos(db, [1]).n).toBe(0)
    const otro = tema()
    expect(pendientesNuevos(db, [1]).firma).not.toBe(p.firma)
    analizado(otro)
  })

  it('mirando cada minuto: sin cambios en la base no vuelve a contar, y con un tema nuevo sí', () => {
    const contar = pendientesAlDia(db)
    const espia = vi.spyOn(db, 'prepare')
    const a = contar([1])
    const consultas = () => espia.mock.calls.filter(([sql]) => /COUNT\(\*\) AS n, TOTAL/.test(String(sql))).length
    expect(contar([1])).toBe(a)
    expect(consultas()).toBe(1)
    const nuevo = tema()
    expect(contar([1]).n).toBe(a.n + 1)
    expect(contar([1, 2]).n).toBe(a.n + 2)
    expect(consultas()).toBe(3)
    espia.mockRestore()
    analizado(nuevo)
  })
})

const quieta = { prendido: true, puede: true, corriendo: false, ocupada: false, aBateria: false }
describe('cuándo arranca', () => {
  const p = { n: 3, firma: '3:x' }
  it('arranca con temas sin analizar, enchufada y sin otra cosa pesada', () => {
    expect(decidir(quieta, p, null)).toBe('arranca')
  })
  it('espera: apagado, abierta solo para mirar, ya corriendo, a batería, PAILA ocupada', () => {
    expect(decidir({ ...quieta, prendido: false }, p, null)).toBe('apagado')
    expect(decidir({ ...quieta, puede: false }, p, null)).toBe('no-puede')
    expect(decidir({ ...quieta, corriendo: true }, p, null)).toBe('corriendo')
    expect(decidir({ ...quieta, aBateria: true }, p, null)).toBe('bateria')
    expect(decidir({ ...quieta, ocupada: true }, p, null)).toBe('ocupada')
  })
  it('sin nada pendiente no arranca, y lo que quedó del último análisis tal cual no se reintenta', () => {
    expect(decidir(quieta, { n: 0, firma: '0' }, null)).toBe('nada')
    expect(decidir(quieta, p, '3:x')).toBe('ya-visto')
    expect(decidir(quieta, { n: 4, firma: '4:y' }, '3:x')).toBe('arranca')
  })
  it('los trabajos de internet no lo frenan; los demás sí', () => {
    expect(hayTrabajoPesado([{ kind: 'mb', running: true }, { kind: 'covers', running: true }])).toBe(false)
    expect(hayTrabajoPesado([{ kind: 'tracklist', running: true }])).toBe(true)
    expect(hayTrabajoPesado([{ kind: 'separar', running: false }])).toBe(false)
  })
})

/** El que mira, con todo simulado: cuántas veces arrancó y qué avisó a la pantalla. */
function armar(m: Partial<typeof quieta> = {}, pend = { n: 2, firma: '2:a' }) {
  const estado = { m: { ...quieta, ...m }, pend, arranques: 0, avisos: [] as EstadoAnalisisSolo[], consultas: 0 }
  const solo = new AnalisisSolo({
    momento: () => estado.m,
    pendientes: () => { estado.consultas++; return estado.pend },
    arrancar: () => { estado.arranques++ },
    avisar: (e) => estado.avisos.push(e),
  })
  return { solo, estado }
}

describe('el que mira cada minuto', () => {
  it('arranca una vez; mientras corre no cuenta pendientes; al terminar no reintenta lo que no se pudo leer', () => {
    const { solo, estado } = armar()
    expect(solo.mirar()).toBe('arranca')
    estado.m.corriendo = true
    const antes = estado.consultas
    expect(solo.mirar()).toBe('corriendo')
    expect(estado.consultas).toBe(antes)
    estado.m.corriendo = false
    estado.pend = { n: 1, firma: '1:gone' } // quedó uno que no estaba en su carpeta
    solo.termino('ok')
    expect(solo.mirar()).toBe('ya-visto')
    expect(solo.estado().espera).toBeNull() // no se ofrece «Analizar» para lo que no se puede leer
    estado.pend = { n: 2, firma: '2:nuevo' } // llegó otro tema (escaneo)
    expect(solo.mirar()).toBe('arranca')
    expect(estado.arranques).toBe(2)
  })

  it('detenido a mano: no vuelve a arrancar solo y ofrece «Analizar»', () => {
    const { solo, estado } = armar()
    solo.termino('stopped')
    expect(solo.mirar()).toBe('ya-visto')
    expect(solo.estado()).toEqual({ prendido: true, pendientes: 2, espera: 'detenido' })
    expect(estado.arranques).toBe(0)
  })

  it('apagado en Configuración: no arranca nunca y dice cuántos quedaron sin analizar', () => {
    const { solo, estado } = armar({ prendido: false })
    expect(solo.mirar()).toBe('apagado')
    expect(solo.estado()).toEqual({ prendido: false, pendientes: 2, espera: 'apagado' })
    expect(estado.arranques).toBe(0)
  })

  it('a batería espera y lo dice; al enchufar arranca', () => {
    const { solo, estado } = armar({ aBateria: true })
    expect(solo.mirar()).toBe('bateria')
    expect(solo.estado().espera).toBe('bateria')
    estado.m.aBateria = false
    expect(solo.mirar()).toBe('arranca')
  })

  it('avisa a la pantalla solo cuando cambia, y mirar el estado no arranca nada', () => {
    const { solo, estado } = armar({ ocupada: true })
    solo.mirar(); solo.mirar(); solo.estado()
    expect(estado.avisos).toEqual([{ prendido: true, pendientes: 2, espera: 'ocupada' }])
    estado.m.ocupada = false
    expect(solo.estado().espera).toBeNull()
    expect(estado.arranques).toBe(0)
  })
})

describe('el ritmo en segundo plano', () => {
  const base = { mode: 'normal' as const, threads: 8, onBattery: false, freeMb: 16_000, running: 0 }
  it('pocos núcleos mientras usás la compu, el ritmo elegido si está quieta, y a batería en pausa', () => {
    expect(plan(base).workers).toBe(4)
    expect(plan({ ...base, solo: true }).workers).toBe(2)
    expect(plan({ ...base, solo: true, quieta: true }).workers).toBe(4)
    expect(plan({ ...base, solo: true, onBattery: true }).paused).toBe(true)
    expect(plan({ ...base, onBattery: true }).paused).toBe(false)
  })

  it('en la app: a batería se pausa aunque el modo sea Normal, sigue al enchufar, y elegir un modo lo pasa a «pedido»', () => {
    power.removeAllListeners(); power.battery = false; power.idle = 0
    const lib = new LibraryJob()
    lib.begin('analysis', 'Analizando…', true)
    const avisos: IntensityInfo[] = []
    const settings = new Map<string, string>()
    const control = new IntensityControl(lib as never, (k) => settings.get(k) ?? null, (k, v) => settings.set(k, v), (i) => avisos.push(i))
    const pool = { size: 0, resize(k: number) { this.size = k } }
    control.attach(new Slots(1), pool as never, true)
    expect(pool.size).toBe(2)
    power.battery = true; power.emit('on-battery')
    expect(lib.status.paused).toBe(true)
    power.battery = false; power.emit('on-ac')
    expect(lib.status.paused).toBe(false)
    expect(avisos.map((a) => a.notice).filter(Boolean)).toHaveLength(2)
    control.set('normal')
    expect(lib.status.solo).toBe(false)
    expect(pool.size).toBe(4)
    control.detach()
  })
})

describe('en la app: trabajos pesados, apagar y «Analizar»', () => {
  function app(base = db) {
    power.removeAllListeners(); power.battery = false; canales.clear()
    const lib = Object.assign(new LibraryJob(), { db: base, roots: () => [{ id: 1, available: true }] })
    const pedidos: boolean[] = []
    const vigia = vigilarAnalisisSolo({ lib: lib as never, analyze: async (o) => { pedidos.push(o.solo) }, ocupada: () => false, puede: () => true, avisar: () => {} })
    return { lib, vigia, pedidos }
  }

  it('un trabajo pesado pausa el análisis que arrancó solo y lo suelta al terminar; al que pidió la persona no lo toca', () => {
    const { lib, vigia } = app()
    lib.begin('analysis', 'Analizando…', true)
    vigia.trabajos([{ kind: 'tracklist', running: true } as never])
    expect(lib.status.paused).toBe(true)
    expect(lib.status.heldBy).toBe('trabajo')
    vigia.trabajos([{ kind: 'tracklist', running: false } as never])
    expect(lib.status.paused).toBe(false)
    lib.finish()
    lib.begin('analysis', 'Analizando…', false)
    vigia.trabajos([{ kind: 'tracklist', running: true } as never])
    expect(lib.status.paused).toBe(false)
    lib.finish()
  })

  it('apagarlo frena el que corre solo y queda guardado; «Analizar» lo pide como la persona', async () => {
    const { lib, vigia, pedidos } = app()
    lib.begin('analysis', 'Analizando…', true)
    const e = canales.get('analisisSolo:prender')!({}, false) as EstadoAnalisisSolo
    expect(lib.status.stopping).toBe(true)
    expect(e.prendido).toBe(false)
    expect(vigia.prendido()).toBe(false)
    expect(db.prepare('SELECT value FROM settings WHERE key = ?').get(AJUSTE_ANALISIS_SOLO)).toEqual({ value: '0' })
    lib.finish()
    canales.get('analisisSolo:ahora')!({})
    await Promise.resolve()
    expect(pedidos).toEqual([false])
    canales.get('analisisSolo:prender')!({}, true)
    expect(vigia.prendido()).toBe(true)
  })

  it('al salir de PAILA con un análisis en marcha, no mira la base ya cerrada: ni error ni arranque nuevo, y contesta lo último que sabía', () => {
    const otra = openDb(path.join(dir, 'al-salir.db')), errores = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const { lib, vigia, pedidos } = app(otra)
      vigia.mirar()
      const antes = canales.get('analisisSolo:estado')!({})
      lib.begin('analysis', 'Analizando…', true)
      // como main.ts al salir: frena, cierra la base, y recién después el análisis termina de cortar y avisa
      lib.stop(); otra.close(); lib.finish()
      vigia.termino('stopped')
      power.emit('on-battery')
      expect(errores.mock.calls).toEqual([])
      expect(pedidos).toEqual([])
      expect(canales.get('analisisSolo:estado')!({})).toEqual(antes)
    } finally { errores.mockRestore() }
  })
})
