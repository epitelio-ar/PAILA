// NAPIA, la carpeta entera de un disco que empezó a llegar y dejó de avanzar (E203 paso 3, 23/12): se corta sola, se queda con los temas
// que ya habían llegado enteros (también los que sockseek apartó en <trabajo>/failed) y lo que falta sigue tema por tema. Una lenta que
// avanza no se corta. Con el sockseek de mentira (tests/fixtures/sockseek-falso.mjs) y con uno contado a mano.
// La lógica: packages/core/sockseek/carpeta-quieta.ts y disco-correr.ts. Lo que se lee en la pantalla: napia-carpeta-quieta-pantalla.test.tsx.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ApunteCarpeta } from '@paila/core/sockseek/apuntes-carpeta'
import { buildArgs, listCsv, listRows } from '@paila/core/sockseek/args'
import { CARPETA_QUIETA_MS } from '@paila/core/sockseek/carpeta-quieta'
import { rutasTrabajo } from '@paila/core/sockseek/carpetas'
import { ARGS_CARPETA } from '@paila/core/sockseek/disco'
import { bajarCarpetaEntera, ESPERA_CARPETA_MS, listaDeDisco, type CarpetaDeps } from '@paila/core/sockseek/disco-correr'
import { SockseekRun } from '@paila/core/sockseek/run'
import type { FaseCarpeta, NapiaOptions, TandaItem } from '@paila/shared/napia'
import { Carpeta, tema } from './napia-disco-ayuda'

const guion = vi.hoisted(() => ({ datos: '', correr: null as null | ((args: string[], avisar: () => void) => unknown) }))
vi.mock('electron', () => ({ app: { getPath: () => guion.datos, getVersion: () => '9.9.9' }, ipcMain: { handle: () => {}, on: () => {} } }))
vi.mock('../apps/napia/electron/notas', () => ({ tropiezoNapia: () => {} }))
vi.mock('../apps/napia/electron/correr', () => ({ correr: (_e: string, args: string[], _f: unknown[], avisar: () => void) => guion.correr!(args, avisar), extraArgs: () => [], motorDe: () => ({}), ventanaDe: () => undefined, registroDe: () => null }))

const OPC: NapiaOptions = { calidad: 'cualquiera', sacarRemaster: true, primeros: null, saltearTenes: false, arreglarNombres: false }
const FALSO = path.join(__dirname, 'fixtures', 'sockseek-falso.mjs')
const TITULOS = ['Uno', 'Dos', 'Tres', 'Cuatro'], ARCHIVOS = TITULOS.map((t, i) => `0${i + 1} - ${t}.flac`)
const DISCO = listaDeDisco({ artista: 'Virus', titulo: 'Locura', edicion: { fuente: 'musicbrainz', id: 'v', artista: 'Virus', titulo: 'Locura', anio: '1985', pais: 'AR', formato: 'CD', temas: 4, tipo: 'Album' } }, TITULOS.map((t, i) => tema(i + 1, t, 'Virus')))
const NOMBRE = 'Virus - Locura - carpeta entera'
const nueva = () => { guion.datos = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-quieta-')); return guion.datos }
afterEach(() => { vi.useRealTimers(); if (guion.datos) fs.rmSync(guion.datos, { recursive: true, force: true }); guion.datos = '' })
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Si nadie la corta en 12 s, la corta el test y falla (sin esto quedaba esperando para siempre, que es justo lo que se arregló). */
async function bajar(correr: CarpetaDeps['correr'], mas: Partial<CarpetaDeps> = {}) {
  let run: ReturnType<CarpetaDeps['correr']> | null = null, nadie = false
  const guarda = setTimeout(() => { nadie = true; void run?.cancel() }, 12_000)
  const base = guion.datos, apuntes: ApunteCarpeta[] = [], fases: (FaseCarpeta | null | undefined)[] = [], fines: unknown[] = []
  const salida = path.join(base, 'NAPIA', 'Locura')
  const intento = await bajarCarpetaEntera(DISCO, { datos: path.join(base, 'datos'), carpeta: salida, correr: (...a) => (run = correr(...a)), quietaMs: 600, onCambio: (i) => fases.push(i.fase), anotar: (a) => apuntes.push(a), registro: (q, d) => { if (q === 'carpetaFin') fines.push(d?.como) }, ...mas }).finally(() => clearTimeout(guarda))
  expect(nadie, 'nadie cortó la carpeta: siguió esperando').toBe(false)
  const llegaron = fs.existsSync(salida) ? fs.readdirSync(salida).filter((f) => f.endsWith('.flac')).sort() : []
  return { intento, apuntes, fases, fines, llegaron, trabajo: rutasTrabajo(path.join(base, 'datos'), NOMBRE) }
}
/** El sockseek de mentira con la carpeta de Virus. */
function falso(mas: Record<string, string>): CarpetaDeps['correr'] {
  const src = path.join(guion.datos, 'de-ana')
  fs.mkdirSync(src, { recursive: true })
  for (const f of ARCHIVOS) fs.writeFileSync(path.join(src, f), `audio de ${f}`)
  const env = { ...process.env, FALSO_DISCOS: JSON.stringify({ Locura: ARCHIVOS.map((f) => path.join(src, f)) }), ...mas }
  return (csv, trabajo, indice, avance) => {
    const run: SockseekRun = new SockseekRun({ command: process.execPath, args: [FALSO, ...buildArgs({ csvPath: csv, outputDir: trabajo, options: OPC, indexPath: indice }), ...ARGS_CARPETA], env }, [], () => avance?.(run.progress))
    return run
  }
}
/** Uno contado a mano que baja `enteros` archivos y se queda esperando hasta que lo cortan; `alCortar`: lo que hace el servidor en ese momento. */
function seCuelga(enteros: number, o: { alCortar?: (dir: string) => void; despues?: (c: Carpeta, avisar: () => void) => Promise<void> } = {}): CarpetaDeps['correr'] {
  return (csv, trabajo, _i, avance) => {
    const c = new Carpeta('Virus'), dir = path.join(trabajo, path.basename(csv, '.csv')), avisar = () => avance?.(c.p)
    let fin = (_: { cancelled: boolean }) => {}
    const done = new Promise<{ cancelled: boolean }>((r) => { fin = r })
    void (async () => {
      await null
      c.pide(...ARCHIVOS.map((f, i): [string, number] => [f, 1000 + i])); avisar()
      for (const [i, f] of ARCHIVOS.slice(0, enteros).entries()) { c.llega(1000 + i, 50); fs.writeFileSync(path.join(dir, f), f); c.termina(f); avisar() }
      c.llega(1000 + enteros, 40); avisar()
      await o.despues?.(c, avisar)
    })()
    return { done, progress: c.p, cancel: async () => { c.p.cancelPending(); o.alCortar?.(dir); fin({ cancelled: true }) } }
  }
}

describe('una carpeta que empezó a llegar y dejó de avanzar', () => {
  it('se corta sola, queda lo que llegó entero, y tema por tema sigue solo lo que falta', async () => {
    nueva()
    const { intento, apuntes, fases, llegaron, trabajo } = await bajar(falso({ FALSO_DISCO_TRABA: '03' }), { quietaMs: 1500 })
    expect(intento).toMatchObject({ llegaron: 2, truchos: 0, de: 4, frenadas: 1, temas: ['virus|uno', 'virus|dos'] })
    expect(llegaron).toEqual(ARCHIVOS.slice(0, 2)) // el que quedó a la mitad no
    expect(apuntes).toMatchObject([{ resultado: 'incompleta', causa: 'dejoDeAvanzar', llegaron: 2, pedidos: 4 }])
    // antes de cortar, la pantalla lo dijo; y al final no queda ninguna fase
    expect(fases.some((f) => f?.tipo === 'bajando' && f.quieta)).toBe(true)
    expect(intento.fase).toBeUndefined()
    // no queda lo de este intento: ni el pedazo a medio bajar ni el pedido
    for (const f of [trabajo.carpeta, trabajo.indice]) expect(fs.existsSync(f)).toBe(false)
    // la lista, después: saltea los dos que llegaron y baja los otros dos
    const rt = rutasTrabajo(path.join(guion.datos, 'datos'), DISCO.name), csv = path.join(guion.datos, 'datos', 'listas', 'l.csv')
    fs.writeFileSync(csv, listCsv(DISCO.tracks, OPC))
    const r = new SockseekRun({ command: process.execPath, args: [FALSO, ...buildArgs({ csvPath: csv, outputDir: rt.trabajo, options: OPC, indexPath: rt.indice })], env: process.env }, listRows(DISCO.tracks, OPC), () => {})
    await r.done
    expect(r.progress.counts()).toMatchObject({ yaEstaba: 2, bajado: 2 })
  }, 30_000)

  it('si al cortarla el servidor aparta lo entero en «failed» (y tarda un momento), se encuentra igual; lo de otro intento no se toca', async () => {
    nueva()
    const failed = path.join(guion.datos, 'datos', 'trabajo', 'failed', NOMBRE)
    fs.mkdirSync(failed, { recursive: true }); fs.writeFileSync(path.join(failed, '04 - Cuatro.flac'), 'de otro día')
    const { intento, llegaron } = await bajar(seCuelga(3, { alCortar: (dir) => { setTimeout(() => { for (const f of ARCHIVOS.slice(0, 3)) { fs.mkdirSync(path.join(failed, 'Locura'), { recursive: true }); fs.renameSync(path.join(dir, f), path.join(failed, 'Locura', f)) } }, 120) } }))
    expect(intento).toMatchObject({ llegaron: 3, frenadas: 1 })
    expect(llegaron).toEqual(ARCHIVOS.slice(0, 3))
    expect(fs.readFileSync(path.join(failed, '04 - Cuatro.flac'), 'utf8')).toBe('de otro día')
  }, 30_000)

  it('sockseek pasó a la carpeta de otra persona, que nunca empieza: también se corta (pedir otra no es avanzar)', async () => {
    nueva()
    const { intento, apuntes } = await bajar(seCuelga(2, { despues: async (c, avisar) => {
      c.falla(ARCHIVOS[2]); avisar()
      // cada tanto pide la carpeta de otro, y ninguno manda nada
      for (let i = 0; i < 40; i++) { await espera(50); c.usuario = `otro${i}`; c.pide(...ARCHIVOS.map((f, k): [string, number] => [f, 5000 + 10 * i + k])); avisar() }
    } }))
    expect(intento).toMatchObject({ llegaron: 2, frenadas: 1 })
    expect(apuntes[0]).toMatchObject({ causa: 'noSiguio', detalle: 'enCola' })
  }, 30_000)

  it('una lenta que avanza no se corta, aunque tarde mucho más que la espera', async () => {
    nueva()
    const t0 = Date.now()
    const { intento } = await bajar((csv, trabajo, _i, avance) => {
      const c = new Carpeta('Virus'), dir = path.join(trabajo, path.basename(csv, '.csv'))
      let cortada = false
      const done = (async () => {
        await null
        c.pide(...ARCHIVOS.map((f, i): [string, number] => [f, 100_000 + i])); avance?.(c.p)
        for (const [i, f] of ARCHIVOS.entries()) {
          for (let p = 1; p <= 10 && !cortada; p++) { await espera(50); c.llega(100_000 + i, p); avance?.(c.p) }
          fs.writeFileSync(path.join(dir, f), f); c.termina(f); avance?.(c.p)
        }
        return { cancelled: cortada }
      })()
      return { done, progress: c.p, cancel: async () => { cortada = true } }
    })
    expect(Date.now() - t0).toBeGreaterThan(1500)
    expect(intento).toMatchObject({ llegaron: 4 })
    expect(intento.frenadas).toBeUndefined()
  }, 30_000)

  it('si no llegó ninguno entero, sigue tema por tema y se sabe que no es que «nadie la mandó»', async () => {
    nueva()
    const { intento, apuntes, fines } = await bajar(seCuelga(0))
    expect(intento).toMatchObject({ llegaron: 0, frenadas: 1 })
    expect(apuntes).toMatchObject([{ resultado: 'nada', causa: 'dejoDeAvanzar' }])
    expect(fines).toEqual(['quieta'])
  }, 30_000)

  it('si la cortás vos mientras está frenada, manda lo tuyo: queda como estaba para retomarla', async () => {
    nueva()
    let cortado = false
    const { intento, apuntes, trabajo } = await bajar(seCuelga(2), { cortado: () => cortado, onCambio: (i) => { if (i.fase?.tipo === 'bajando' && i.fase.quieta) cortado = true } })
    expect(intento.llegaron).toBe(0)
    expect(apuntes[0].causa).toBe('laCortaste')
    expect(fs.readdirSync(trabajo.carpeta)).toEqual(ARCHIVOS.slice(0, 2))
  }, 30_000)

  it('sockseek la dejó solo (se le cayó un archivo y nadie más la tiene): lo que ya había bajado entero llega igual', async () => {
    nueva()
    const { intento, llegaron, apuntes, fines } = await bajar(falso({ FALSO_DISCO_FALLA: '04', FALSO_DISCO_SOLA: '1' }))
    expect(intento).toMatchObject({ llegaron: 3, de: 4 })
    expect(llegaron).toEqual(ARCHIVOS.slice(0, 3))
    expect(fines).toEqual(['dejada'])
    expect(apuntes).toMatchObject([{ resultado: 'incompleta', causa: 'seCorto', detalle: 'Soulseek.TransferException' }])
  }, 30_000)

  it('en NAPIA: a los 3 minutos sin que llegue nada, ni antes, y la lista sigue sola', async () => {
    expect(CARPETA_QUIETA_MS).toBeGreaterThan(ESPERA_CARPETA_MS)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    nueva()
    guion.correr = (args, avisar) => {
      const r = seCuelga(2)(args[0], args[args.indexOf('-o') + 1], '', () => avisar())
      return r
    }
    const { registerDisco } = await import('../apps/napia/electron/disco')
    const item = { id: 't', list: DISCO, estado: 'bajando', aBajar: null, reintento: false, resumen: null, folder: null, problema: null } as unknown as TandaItem
    const disco = registerDisco({
      info: () => ({ exe: 'sockseek', exeFrom: null, version: null, freno: false, config: null }) as never, destino: () => ({ folder: path.join(guion.datos, 'NAPIA'), porDefecto: true }) as never,
      opciones: () => OPC, revisor: { revisar: null } as never, filas: (x) => x.tracks, fama: () => null, anotar: () => {}, onTanda: () => {}, onTemas: () => {},
    })
    let fin: string | null = null
    void disco.correr(item, () => {}).then((r) => { fin = r })
    await vi.advanceTimersByTimeAsync(CARPETA_QUIETA_MS - 10_000)
    expect(fin).toBeNull()
    expect(item.carpeta?.fase).toMatchObject({ tipo: 'bajando', quieta: true })
    await vi.advanceTimersByTimeAsync(30_000)
    vi.useRealTimers()
    await vi.waitFor(() => expect(fin).toBe('sigue'), { timeout: 10_000 })
    expect(item).toMatchObject({ estado: 'espera', carpeta: { llegaron: 2, de: 4, frenadas: 1 } })
    expect(disco.pendiente(item)).toBe(false) // no vuelve a probar la carpeta: sigue tema por tema
  }, 30_000)
})
