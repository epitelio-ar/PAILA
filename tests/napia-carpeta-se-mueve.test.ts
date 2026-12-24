// NAPIA, la carpeta entera cortada a la mitad (E203, segunda ronda, 23/12): lo que mostró la revisión. Si sockseek aparta los archivos
// a <trabajo>/failed cuando NAPIA ya los está revisando, no se pierde nada ni se baja dos veces; si uno no aparece más, ese se busca
// suelto; cada tema queda anotado apenas se entrega; el archivo a medias no cuenta; el reloj se suelta al terminar; y si se cortó
// esperando turno, queda anotado así. Con un sockseek contado a mano. La lógica: packages/core/sockseek/carpeta-quieta.ts.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { ApunteCarpeta } from '@paila/core/sockseek/apuntes-carpeta'
import { buildArgs, listCsv, listRows } from '@paila/core/sockseek/args'
import { LoEntero } from '@paila/core/sockseek/carpeta-quieta'
import { rutasTrabajo } from '@paila/core/sockseek/carpetas'
import { bajarCarpetaEntera, listaDeDisco, type CarpetaDeps } from '@paila/core/sockseek/disco-correr'
import { SockseekRun } from '@paila/core/sockseek/run'
import type { IntentoCarpeta, NapiaOptions } from '@paila/shared/napia'
import { Carpeta, ev, tema } from './napia-disco-ayuda'

const OPC: NapiaOptions = { calidad: 'cualquiera', sacarRemaster: true, primeros: null, saltearTenes: false, arreglarNombres: false }
const FALSO = path.join(__dirname, 'fixtures', 'sockseek-falso.mjs')
const TITULOS = ['Uno', 'Dos', 'Tres', 'Cuatro'], ARCHIVOS = TITULOS.map((t, i) => `0${i + 1} - ${t}.flac`)
const DISCO = listaDeDisco({ artista: 'Virus', titulo: 'Locura', edicion: { fuente: 'musicbrainz', id: 'v', artista: 'Virus', titulo: 'Locura', anio: '1985', pais: 'AR', formato: 'CD', temas: 4, tipo: 'Album' } }, TITULOS.map((t, i) => tema(i + 1, t, 'Virus')))
const NOMBRE = 'Virus - Locura - carpeta entera'
let base = ''
const nueva = () => { base = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-se-mueve-')) }
afterEach(() => { if (base) fs.rmSync(base, { recursive: true, force: true }); base = '' })
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))
const failed = () => path.join(base, 'datos', 'trabajo', 'failed', NOMBRE, 'Locura')
const enLista = (sub = '') => { const d = path.join(base, 'NAPIA', sub); return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith('.flac')).sort() : [] }
const aparta = (dir: string) => { fs.mkdirSync(failed(), { recursive: true }); for (const f of ARCHIVOS) if (fs.existsSync(path.join(dir, f))) fs.renameSync(path.join(dir, f), path.join(failed(), f)) }

/** Baja `enteros` archivos y se queda; `alCortar`: lo que hace el servidor cuando lo cortan. `solo`: termina solo, sin que lo corten. */
function corre(enteros: number, o: { alCortar?: (dir: string) => void; antes?: (c: Carpeta, dir: string) => void; solo?: boolean; cortes?: string[] } = {}): CarpetaDeps['correr'] {
  return (csv, trabajo, _i, avance) => {
    const c = new Carpeta('Virus'), dir = path.join(trabajo, path.basename(csv, '.csv')), avisar = () => avance?.(c.p)
    let fin = (_: { cancelled: boolean }) => {}
    const done = new Promise<{ cancelled: boolean }>((r) => { fin = r })
    void (async () => {
      await null
      c.pide(...ARCHIVOS.map((f, i): [string, number] => [f, 1000 + i])); avisar()
      for (const [i, f] of ARCHIVOS.slice(0, enteros).entries()) { c.llega(1000 + i, 50); fs.writeFileSync(path.join(dir, f), f); c.termina(f); avisar() }
      o.antes?.(c, dir); avisar()
      if (o.solo) fin({ cancelled: false })
    })()
    return { done, progress: c.p, cancel: async () => { o.cortes?.push('corte'); c.p.cancelPending(); o.alCortar?.(dir); fin({ cancelled: true }) } }
  }
}
async function bajar(correr: CarpetaDeps['correr'], mas: Partial<CarpetaDeps> = {}) {
  const apuntes: ApunteCarpeta[] = []
  let error: unknown = null, intento: IntentoCarpeta | null = null
  try { intento = await bajarCarpetaEntera(DISCO, { datos: path.join(base, 'datos'), carpeta: path.join(base, 'NAPIA'), correr, quietaMs: 400, anotar: (a) => apuntes.push(a), ...mas }) } catch (e) { error = e }
  return { intento, apuntes, error }
}
/** Después, la lista tema por tema: cuántos saltea porque ya llegaron y cuántos baja. */
async function temaPorTema() {
  const rt = rutasTrabajo(path.join(base, 'datos'), DISCO.name), csv = path.join(base, 'datos', 'listas', 'l.csv')
  fs.writeFileSync(csv, listCsv(DISCO.tracks, OPC))
  const r = new SockseekRun({ command: process.execPath, args: [FALSO, ...buildArgs({ csvPath: csv, outputDir: rt.trabajo, options: OPC, indexPath: rt.indice })], env: process.env }, listRows(DISCO.tracks, OPC), () => {})
  await r.done
  return r.progress.counts()
}
const lento = async () => { await espera(400); return { motivo: null } }

describe('sockseek aparta los archivos mientras NAPIA los revisa', () => {
  for (const tarda of [700, 1200]) it(`a los ${tarda} ms: llegan los tres, una sola vez, y tema por tema baja solo el que falta`, async () => {
    nueva()
    const { intento, error, apuntes } = await bajar(corre(3, { alCortar: (dir) => { setTimeout(() => aparta(dir), tarda) } }), { revisar: lento })
    expect(error).toBeNull()
    expect(intento).toMatchObject({ llegaron: 3, frenadas: 1 })
    expect(intento!.perdidos).toBeUndefined()
    expect(enLista()).toEqual(ARCHIVOS.slice(0, 3))
    for (const f of ARCHIVOS.slice(0, 3)) expect(fs.readFileSync(path.join(base, 'NAPIA', f), 'utf8')).toBe(f)
    expect(apuntes[0]).toMatchObject({ llegaron: 3, resultado: 'incompleta' })
    expect(await temaPorTema()).toMatchObject({ yaEstaba: 3, bajado: 1 })
  }, 30_000)

  it('el trucho que cambió de lugar también va a descartados', async () => {
    nueva()
    const { intento, error } = await bajar(corre(2, { alCortar: (dir) => { setTimeout(() => aparta(dir), 500) } }), { revisar: async (f) => { await espera(400); return { motivo: fs.existsSync(f) && fs.readFileSync(f, 'utf8') === ARCHIVOS[1] ? 'trucho' : null } } })
    expect(error).toBeNull()
    expect(intento).toMatchObject({ llegaron: 1, truchos: 1 })
    expect(enLista('descartados')).toEqual([ARCHIVOS[1]])
  }, 30_000)

  it('si uno no aparece en ningún lado, ese se busca suelto y los demás llegan', async () => {
    nueva()
    const { intento, error } = await bajar(corre(3, { alCortar: (dir) => { setTimeout(() => fs.rmSync(path.join(dir, ARCHIVOS[1])), 500) } }), { revisar: lento })
    expect(error).toBeNull()
    expect(intento).toMatchObject({ llegaron: 2, perdidos: 1 })
    expect(enLista()).toEqual([ARCHIVOS[0], ARCHIVOS[2]])
    expect(await temaPorTema()).toMatchObject({ yaEstaba: 2, bajado: 2 })
  }, 30_000)

  it('dos archivos con el mismo nombre (mono y estéreo) no se confunden al cambiar de lugar', async () => {
    nueva()
    const carpeta = path.join(base, 'trabajo', 'L'), apartada = path.join(base, 'trabajo', 'failed', 'L'), e = new LoEntero(carpeta)
    const en = (d: string, s: string) => path.join(d, s, '01 - Uno.flac')
    for (const [s, x] of [['Mono', 'm'], ['Stereo', 'estereo']]) { fs.mkdirSync(path.join(carpeta, s), { recursive: true }); fs.writeFileSync(en(carpeta, s), x) }
    e.anotar([en(carpeta, 'Mono'), en(carpeta, 'Stereo')])
    fs.mkdirSync(path.dirname(apartada), { recursive: true }); fs.renameSync(carpeta, apartada)
    expect((await e.con(en(carpeta, 'Stereo'), (a) => fs.readFileSync(a, 'utf8')))?.r).toBe('estereo')
    expect((await e.con(en(carpeta, 'Mono'), (a) => fs.readFileSync(a, 'utf8')))?.r).toBe('m')
    // con el archivo en su lugar, un error es un error (el disco lleno, sin permiso): no se lo toma por perdido
    await expect(e.con(en(carpeta, 'Mono'), () => { throw new Error('sin lugar') })).rejects.toThrow('sin lugar')
  })
})

// los restos de la revisión de E203 (E205, 23/12)
describe('nunca el archivo de otro', () => {
  const armar = (archivos: [string, string][]) => {
    nueva()
    const carpeta = path.join(base, 'trabajo', 'L'), apartada = path.join(base, 'trabajo', 'failed', 'L'), e = new LoEntero(carpeta)
    const pone = (d: string, f: string, x: string) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), x); return path.join(d, f) }
    const rutas = archivos.map(([f, x]) => pone(carpeta, f, x))
    e.anotar(rutas)
    return { e, carpeta, apartada, rutas, pone, leer: async (f: string) => (await e.con(f, (a) => fs.readFileSync(a, 'utf8')))?.r ?? null }
  }
  it('dos temas con el mismo nombre y el mismo peso: cada uno se queda con un archivo distinto', async () => {
    const { carpeta, apartada, rutas, leer } = armar([['Mono/01 - Uno.flac', 'mono'], ['Stereo/01 - Uno.flac', 'ster']])
    fs.mkdirSync(path.dirname(apartada), { recursive: true }); fs.renameSync(carpeta, apartada)
    expect([await leer(rutas[0]), await leer(rutas[1])].sort()).toEqual(['mono', 'ster'])
  })
  it('una copia de otro peso no se toma por la que se revisó; la misma, con los tags ya arreglados, sí', async () => {
    const { e, apartada, rutas, pone, leer } = armar([['01 - Uno.flac', 'la de ana'], ['02 - Dos.flac', 'dos']])
    fs.rmSync(rutas[0]); pone(apartada, '01 - Uno.flac', 'la de beto, que nadie revisó')
    expect(await leer(rutas[0])).toBeNull()
    await e.con(rutas[1], (a) => fs.appendFileSync(a, ' con sus tags'))
    fs.renameSync(rutas[1], path.join(apartada, '02 - Dos.flac'))
    expect(await leer(rutas[1])).toBe('dos con sus tags')
  })
  it('de punta a punta: lo que se entrega es siempre lo que se revisó', async () => {
    nueva()
    const revisados: string[] = []
    const { intento } = await bajar(corre(2, { antes: () => { fs.mkdirSync(failed(), { recursive: true }); fs.writeFileSync(path.join(failed(), ARCHIVOS[0]), 'de otra persona') } }), {
      revisar: async (f) => { revisados.push(fs.readFileSync(f, 'utf8')); if (f.endsWith(ARCHIVOS[0]) && !f.includes('failed')) fs.rmSync(f); return { motivo: null } },
    })
    for (const f of enLista()) expect(revisados).toContain(fs.readFileSync(path.join(base, 'NAPIA', f), 'utf8'))
    expect(intento).toMatchObject({ llegaron: 1, perdidos: 1 })
  }, 30_000)
})

describe('la causa, si uno no apareció al guardarlo', () => {
  const pierde = (cuales: string[]) => async (f: string) => { if (cuales.some((x) => f.endsWith(x))) fs.rmSync(f, { force: true }); return { motivo: null } }
  it('trajo los cuatro: no es que «no traía todos los temas»', async () => {
    nueva()
    const { intento, apuntes } = await bajar(corre(4, { solo: true }), { revisar: pierde([ARCHIVOS[1]]) })
    expect(intento).toMatchObject({ llegaron: 3, perdidos: 1 })
    expect(apuntes[0]).toMatchObject({ causa: 'noAparecio', llegaron: 3 })
  }, 30_000)
  it('trajo tres y además uno no apareció: faltaron temas igual', async () => {
    nueva()
    expect((await bajar(corre(3, { solo: true }), { revisar: pierde([ARCHIVOS[1]]) })).apuntes[0]).toMatchObject({ causa: 'faltaronTemas', llegaron: 2 })
  }, 30_000)
})

describe('lo que ya se entregó queda anotado', () => {
  it('aunque después algo se rompa: no se baja otra vez', async () => {
    nueva()
    const { error, apuntes } = await bajar(corre(4, { solo: true }), { onCambio: (i) => { if (i.fase?.tipo === 'revisando' && i.fase.va === 3) throw new Error('se rompió') } })
    expect(String(error)).toContain('se rompió')
    expect(apuntes[0]).toMatchObject({ causa: 'error', llegaron: 2 })
    expect(enLista()).toEqual(ARCHIVOS.slice(0, 2))
    expect(await temaPorTema()).toMatchObject({ yaEstaba: 2, bajado: 2 })
  }, 30_000)
})

describe('las dos protecciones', () => {
  it('el archivo que quedó a la mitad no se entrega, aunque sockseek no lo llame .incomplete', async () => {
    nueva()
    const { intento } = await bajar(corre(2, { antes: (c, dir) => { c.llega(1002, 40); fs.writeFileSync(path.join(dir, ARCHIVOS[2]), 'medio') } }))
    expect(intento).toMatchObject({ llegaron: 2, frenadas: 1 })
    expect(enLista()).toEqual(ARCHIVOS.slice(0, 2))
  }, 30_000)
  it('el reloj se suelta cuando sockseek terminó: revisar tarda más que la espera y no es que se frenó', async () => {
    nueva()
    const cortes: string[] = []
    const { intento, apuntes } = await bajar(corre(3, { solo: true, cortes }), { quietaMs: 200, revisar: lento })
    expect(cortes).toEqual([])
    expect(intento).toMatchObject({ llegaron: 3 })
    expect(intento!.frenadas).toBeUndefined()
    expect(apuntes[0].causa).toBe('faltaronTemas')
  }, 30_000)
})

describe('por qué se frenó', () => {
  it('un archivo a la mitad no es lo mismo que esperar que empiece el que sigue (con la cola que anunció)', async () => {
    nueva()
    const medio = await bajar(corre(1, { antes: (c) => c.llega(1001, 40) }))
    expect(medio.apuntes[0]).toMatchObject({ llegaron: 1, causa: 'dejoDeAvanzar' })
    fs.rmSync(path.join(base, 'NAPIA'), { recursive: true })
    const turno = await bajar(corre(1))
    expect(turno.apuntes[0]).toMatchObject({ llegaron: 1, causa: 'noSiguio' })
    expect(turno.apuntes[0].cola).toBeUndefined()
    fs.rmSync(path.join(base, 'NAPIA'), { recursive: true })
    const conCola = await bajar(corre(1, { antes: (c) => { for (const t of c.p.tracks) if (t.state === 'bajando') t.anuncio = { ...(t.anuncio ?? {}), libre: false, cola: 21 } as never } }))
    expect(conCola.apuntes[0]).toMatchObject({ causa: 'noSiguio', cola: 21 })
  }, 30_000)
  it('si el que se rinde es sockseek (Stale), lo mismo: por si ese archivo había empezado', async () => {
    const rinde = (porcentaje: number) => corre(1, { solo: true, antes: (c) => {
      if (porcentaje) c.llega(1001, porcentaje)
      c.p.stdout(ev('download_failed', { artist: 'Virus', title: 'Dos', username: c.usuario, filename: c.ruta(ARCHIVOS[1]), error: 'StaleDownloadException', message: '' }))
    } })
    nueva()
    // sockseek terminó y apartó lo entero: así se ve como «dejada»
    const con = (correr: CarpetaDeps['correr']): CarpetaDeps['correr'] => (csv, trabajo, i, av) => { const r = correr(csv, trabajo, i, av); return { ...r, done: r.done.then((x) => { aparta(path.join(trabajo, path.basename(csv, '.csv'))); return x }) } }
    expect((await bajar(con(rinde(0)))).apuntes[0]).toMatchObject({ llegaron: 1, causa: 'noSiguio' })
    fs.rmSync(path.join(base, 'NAPIA'), { recursive: true })
    expect((await bajar(con(rinde(30)))).apuntes[0]).toMatchObject({ llegaron: 1, causa: 'dejoDeAvanzar' })
  }, 30_000)
})
