// Lo privado de PAILA en NAPIA, en el proceso principal (D215, tercera revisión): sockseek lee compartir-fuera.txt solo al prender
// el servidor, así que (a) un cambio de lo privado lo rearma solo, con la pausa puesta mientras tanto y sin cortar una bajada de
// NAPIA; (b) «Lo que compartís» usa lo que recibió el servidor prendido, no lo de ahora, y dice que hay privados esperando; (c) si
// no se comparte nada pero sockseek dice que sí, se ve; (d) sin la base de PAILA: nada, en la lista y en la cuenta de arriba.
// Lo de verdad (electron/privadas.ts, compartir.ts, compartidos.ts, y motorDe y rearmarServidor de correr.ts, con el `sirve` de
// servidor.ts), con Electron, el proceso del servidor y la base de PAILA de mentira. También: la huella no cambia con el orden de la
// base, y la base tomada un momento se vuelve a leer antes de dejar de compartir.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Motor } from '@paila/core/sockseek/servidor'
import type { EstadoCompartir } from '@paila/shared/napia'
import type { ListaCompartida } from '@paila/shared/napia-compartidos'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-privadas-'))
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))
const datos = path.join(tmp, 'datos'), musica = path.join(tmp, 'Biblioteca')
fs.mkdirSync(datos); fs.mkdirSync(path.join(musica, 'Demos'), { recursive: true }); fs.mkdirSync(path.join(musica, 'Tango'))
fs.writeFileSync(path.join(musica, 'Tango', 'Volver.mp3'), 'x'); fs.writeFileSync(path.join(musica, 'Demos', 'demo.wav'), 'x')

const m = vi.hoisted(() => ({
  canales: new Map<string, (...a: unknown[]) => unknown>(),
  // la base de PAILA: las carpetas marcadas (null: no se pudo leer); `tomada`: cuántas lecturas más falla
  reglas: [] as { raiz: string | null; rel: string; kind: string }[] | null,
  tomada: 0,
  lecturas: 0,
}))
vi.mock('electron', () => ({ app: { getPath: () => datos, isPackaged: false, on: () => {} }, dialog: {}, BrowserWindow: class {} }))
vi.mock('../apps/napia/electron/pedidos', () => ({ pedido: (c: string, fn: (...a: unknown[]) => unknown) => { m.canales.set(c, fn) } }))
vi.mock('@paila/core/sockseek/paila', () => ({ pailaDbCandidates: () => [path.join(datos, 'paila.db')], privadasDePaila: () => { m.lecturas++; if (m.tomada > 0) { m.tomada--; return null } return m.reglas } }))
// el servidor de sockseek, sin procesos; decide si sirve el que está con el `sirve` de verdad (como servidor.ts con `esperado`: si
// no sirve y no tiene trabajos, lo rearma con lo nuevo; con trabajos, lo deja)
vi.mock('@paila/core/sockseek/servidor', async (orig) => {
  const real = await orig<typeof import('@paila/core/sockseek/servidor')>()
  class Falso {
    estado = 'apagado'; motor: Motor | null = null; ocupado = false; rearmes = 0
    get prendido() { return this.estado === 'listo' && this.motor ? { motor: this.motor, ocupado: this.ocupado } : null }
    async url(x: Motor) {
      if (this.estado === 'listo' && this.motor && (real.sirve(this.motor, x) || this.ocupado)) return 'http://x'
      this.motor = x; this.estado = 'listo'; this.rearmes++
      return 'http://x'
    }
    async apagar() { this.estado = 'apagado'; this.motor = null }
  }
  return { ...real, ServidorSockseek: Falso }
})
// motorDe, rearmarServidor y servidorSockseek de verdad (correr.ts)
const { motorDe, servidorSockseek } = await import('../apps/napia/electron/correr')
const srv = servidorSockseek() as unknown as { estado: string; motor: Motor | null; ocupado: boolean; rearmes: number; apagar: () => Promise<void>; url: (m: Motor) => Promise<string> }
const { registerCompartir, huellaCompartir, alBajar } = await import('../apps/napia/electron/compartir')
const { vigilarPrivadas, fuera } = await import('../apps/napia/electron/privadas')

const VERSION = '3.1.0-napia.12'
let guardado: Record<string, unknown> = { compartir: { carpeta: musica } }
registerCompartir({ win: () => null, load: () => guardado, cambiar: (c) => { guardado = { compartir: { ...guardado.compartir as object, ...c.compartir as object } } }, version: () => VERSION })
const estado = () => m.canales.get('napia:compartir')!() as Promise<EstadoCompartir>
const lista = (deNuevo = true) => m.canales.get('napia:listaCompartida')!({}, deNuevo) as Promise<ListaCompartida>
const tiene = (l: ListaCompartida, archivo: string) => l.carpetas.some((c) => c.archivos.includes(archivo))
const privada = (rel: string | null) => { m.reglas = rel == null ? [] : [{ raiz: musica, rel, kind: 'produccion' }] }
/** Prende el servidor con el motor de verdad (motorDe escribe la lista y le pone su huella). */
const prender = async () => { await srv.apagar(); await srv.url(motorDe('sockseek.exe', null, { version: VERSION })); srv.rearmes = 0 }
const mirar = () => vigilarPrivadas(() => alBajar(false), 60 * 60_000)()
const pausada = () => fs.existsSync(path.join(datos, 'compartir-pausa'))

beforeEach(async () => { await srv.apagar(); srv.ocupado = false; srv.rearmes = 0; m.tomada = 0; privada(null) })

describe('lo privado y el servidor', () => {
  it('sin la base de PAILA: nada en la lista ni en la cuenta de arriba, y sockseek no encuentra la lista', async () => {
    m.reglas = null
    expect(await lista()).toMatchObject({ nada: 'sin-base', total: 0, carpetas: [] })
    expect(await estado()).toMatchObject({ nada: 'sin-base', temas: 0 })
    expect(huellaCompartir(VERSION)).toBe('sin')
    expect(fs.existsSync(fuera())).toBe(false)
  })

  it('el motor de verdad lleva la huella de lo privado, y cambia al cambiar lo privado (no con otro orden de la base)', async () => {
    const h0 = motorDe('sockseek.exe', null, { version: VERSION }).fuera
    expect(h0).toMatch(/^[0-9a-f]{16}$/)
    privada('Demos')
    const h1 = motorDe('sockseek.exe', null, { version: VERSION }).fuera
    expect(h1).not.toBe(h0)
    m.reglas = [{ raiz: musica, rel: 'Tango', kind: 'excluir' }, { raiz: musica, rel: 'Demos', kind: 'produccion' }]
    const h2 = motorDe('sockseek.exe', null, { version: VERSION }).fuera
    m.reglas = [...m.reglas].reverse()
    expect(motorDe('sockseek.exe', null, { version: VERSION }).fuera).toBe(h2) // otro orden del SELECT: la misma huella
    expect(motorDe('sockseek.exe', null, { version: '3.1.0-napia.11' }).fuera).toBeNull() // un sockseek que no lee la lista
  })

  it('(a) marcar algo privado con el servidor prendido lo rearma solo; con un trabajo andando, pausa hasta que termine', async () => {
    await prender()
    expect(await mirar()).toBeNull() // nada cambió
    expect(srv.rearmes).toBe(0)
    srv.ocupado = true
    privada('Demos')
    expect(await mirar()).toBe('al-terminar')
    expect(pausada()).toBe(true) // lo privado manda: mientras tanto no se sube nada
    expect(srv.rearmes).toBe(0)
    srv.ocupado = false
    expect(await mirar()).toBeNull()
    expect(srv.rearmes).toBe(1)
    expect(pausada()).toBe(false)
    expect(fs.readFileSync(fuera(), 'utf8')).toContain('Demos')
  })

  it('(b) la lista usa lo que recibió el servidor prendido y dice que hay privados esperando', async () => {
    await prender()
    expect(tiene(await lista(), 'demo.wav')).toBe(true)
    privada('Demos')
    const l = await lista()
    expect(tiene(l, 'demo.wav')).toBe(true) // el servidor todavía lo comparte: no se esconde
    expect(l.pendiente).toBe('pronto')
    srv.ocupado = true // una bajada, o una consulta de «Ver qué hay en la red»
    expect((await lista()).pendiente).toBe('al-terminar')
    srv.ocupado = false
    await mirar()
    const despues = await lista()
    expect(tiene(despues, 'demo.wav')).toBe(false)
    expect(despues.pendiente).toBeNull()
    // apagado: lo de ahora (lo que va a recibir al prender)
    await srv.apagar()
    expect(tiene(await lista(), 'demo.wav')).toBe(false)
  })

  it('(b) con el servidor prendido sin lista (la base no se leía) y la base de vuelta: nada hasta el rearme', async () => {
    m.reglas = null
    await prender()
    privada(null)
    const l = await lista()
    expect(l).toMatchObject({ nada: 'sin-base', pendiente: 'pronto', total: 0 })
  })

  it('la base tomada un momento no cuesta un reinicio: se vuelve a leer en el mismo turno', async () => {
    await prender()
    m.tomada = 2
    const antes = m.lecturas
    expect(await mirar()).toBeNull()
    expect(srv.rearmes).toBe(0)
    expect(m.lecturas - antes).toBe(3)
    expect(fs.existsSync(fuera())).toBe(true)
    m.tomada = 10 // sigue sin leerse: lo seguro (sin lista, no se comparte nada)
    expect(await mirar()).toBeNull()
    expect(srv.rearmes).toBe(1)
    expect(srv.motor?.fuera).toBe('sin')
  })

  it('(c) si no se comparte nada pero sockseek dice que sí, la lista trae lo que dice él', async () => {
    m.reglas = null
    await prender()
    fs.writeFileSync(path.join(datos, 'sockseek-servidor.log'), "2026-12-22 10:00:00 [info] Sharing 7 files in 2 folders from 'Biblioteca'.\n")
    expect(await lista()).toMatchObject({ nada: 'sin-base', prendido: true, soulseek: { temas: 7 } })
  })
})
