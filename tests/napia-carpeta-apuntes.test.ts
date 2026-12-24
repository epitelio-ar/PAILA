// NAPIA, los apuntes de la carpeta entera de un disco (E203, 23/12): cada intento, también el que sale bien, deja un renglón con lo
// pedido, lo que llegó, la causa, los MB, los segundos y de dónde salió el pedido; sin nombres ni rutas de nadie; aparte del tope de
// 40 registros; y `npm run flujo` los cuenta. Con la etapa como la enchufa NAPIA (apps/napia/electron/disco.ts) y un sockseek contado
// a mano, y de punta a punta con el de mentira. La lógica: packages/core/sockseek/apuntes-carpeta.ts.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MAX_APUNTES, apunteDe, archivoApuntes, contarCarpetas, cuentaNueva, guardarApunte, leerApuntes, type ApunteGuardado, type CuentaCarpeta } from '@paila/core/sockseek/apuntes-carpeta'
import { listaDeDisco } from '@paila/core/sockseek/disco-correr'
import { MAX_ARCHIVOS, RegistroFlujo } from '@paila/core/sockseek/registro-flujo'
import { SockseekRun } from '@paila/core/sockseek/run'
import type { NapiaList, NapiaOptions, TandaItem } from '@paila/shared/napia'
import { Carpeta, ev, tema } from './napia-disco-ayuda'

type Corrida = { progress: unknown; done: Promise<{ exitCode: number | null; cancelled: boolean }>; cancel: () => Promise<unknown> }
const guion = vi.hoisted(() => ({ datos: '', correr: null as null | ((args: string[], avisar: () => void) => unknown), tropiezos: [] as Record<string, unknown>[] }))
vi.mock('electron', () => ({ app: { getPath: () => guion.datos, getVersion: () => '9.9.9' }, ipcMain: { handle: () => {}, on: () => {} } }))
vi.mock('../apps/napia/electron/notas', () => ({ tropiezoNapia: (_t: string, d: Record<string, unknown>) => { guion.tropiezos.push(d) } }))
vi.mock('../apps/napia/electron/correr', async () => {
  const { RegistroFlujo } = await import('@paila/core/sockseek/registro-flujo')
  const p = await import('node:path')
  return {
    correr: (_exe: string, args: string[], _filas: unknown[], avisar: () => void) => guion.correr!(args, avisar),
    extraArgs: () => [], motorDe: () => ({}), ventanaDe: () => undefined,
    registroDe: (lista: string) => new RegistroFlujo(p.join(guion.datos, 'registro-bajadas'), lista),
  }
})

const OPC: NapiaOptions = { calidad: 'cualquiera', sacarRemaster: true, primeros: null, saltearTenes: false, arreglarNombres: false }
const FALSO = path.join(__dirname, 'fixtures', 'sockseek-falso.mjs')
const TITULOS = ['Uno', 'Dos', 'Tres']
const nueva = () => { guion.datos = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-apuntes-')); guion.tropiezos = [] }
afterEach(() => { if (guion.datos) fs.rmSync(guion.datos, { recursive: true, force: true }); guion.datos = '' })

/** Una lista común con los temas de un disco (como las de PAILA) o, con `disco`, un «Un disco» de NAPIA. */
const lista = (name: string): NapiaList => ({ name, source: 'CSV', skipped: [], tracks: TITULOS.map((title) => ({ artist: 'Virus', title, album: 'Locura', duration: null })) })
const unDisco = () => listaDeDisco({ artista: 'Virus', titulo: 'Locura', edicion: { fuente: 'musicbrainz', id: 'v', artista: 'Virus', titulo: 'Locura', anio: '1985', pais: 'AR', formato: 'CD', temas: 3, tipo: 'Album' } }, TITULOS.map((t, i) => tema(i + 1, t, 'Virus')))

/** La etapa de la carpeta de esa lista, enchufada como en NAPIA. Devuelve lo que quedó escrito. */
async function etapa(l: NapiaList, correr: (args: string[], avisar: () => void) => unknown, onTemas: (it: TandaItem) => void = () => {}) {
  guion.correr = correr
  const { registerDisco } = await import('../apps/napia/electron/disco')
  const item = { id: 't', list: l, estado: 'bajando', aBajar: null, reintento: false, resumen: null, folder: null, problema: null } as unknown as TandaItem
  const disco = registerDisco({
    info: () => ({ exe: 'sockseek', exeFrom: null, version: null, freno: false, config: null }) as never, destino: () => ({ folder: path.join(guion.datos, 'NAPIA'), porDefecto: true }) as never,
    opciones: () => OPC, revisor: { revisar: null } as never, filas: (x) => x.tracks, fama: () => null, anotar: () => {}, onTanda: () => {}, onTemas: () => onTemas(item),
  })
  expect(disco.pendiente(item)).toBe(true)
  const fin = await disco.correr(item, () => {})
  return { fin, disco, item, apuntes: leerApuntes(guion.datos), texto: fs.existsSync(archivoApuntes(guion.datos)) ? fs.readFileSync(archivoApuntes(guion.datos), 'utf8') : '' }
}

/** Un sockseek contado a mano: `que` le habla y dice qué archivos quedaron. */
const aMano = (que: (c: Carpeta, dir: string, avisar: () => void) => void) => (args: string[], avisar: () => void): Corrida => {
  const c = new Carpeta('Virus'); c.usuario = 'persona_reconocible'
  return { progress: c.p, cancel: async () => {}, done: (async () => {
    await null
    que(c, path.join(args[args.indexOf('-o') + 1], path.basename(args[0], '.csv')), avisar)
    return { exitCode: 0, cancelled: false }
  })() }
}
/** El final del disco entero cuando no se consiguió: `motivo` es el failureReason de sockseek. */
const sinDisco = (motivo: string) => (c: Carpeta, _dir: string, avisar: () => void) => { c.p.stdout(ev('track_state', { artist: 'Virus', album: 'Locura', lifecycleState: 'Terminal', terminalOutcome: 'Failed', failureReason: motivo })); avisar() }
const baja = (c: Carpeta, dir: string, avisar: () => void, archivos: [string, number][]) => {
  c.pide(...archivos); avisar()
  for (const [f, peso] of archivos) { c.llega(peso, 50); avisar(); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, f), 'x'); c.termina(f); avisar() }
}
const TRES: [string, number][] = [['01 - Uno.flac', 4_000_000], ['02 - Dos.flac', 5_000_000], ['03 - Tres.flac', 6_000_000]]

describe('cada intento de carpeta entera deja su apunte', () => {
  it('el que sale bien también: completo, sin causa, con los MB, de una lista de PAILA', async () => {
    nueva()
    const { apuntes } = await etapa(lista('PAILA - lo que falta'), aMano((c, dir, avisar) => baja(c, dir, avisar, [...TRES, ['cover.jpg', 500_000]])))
    expect(apuntes).toEqual([{
      at: expect.any(String), version: '9.9.9', origen: 'paila', lista: 'PAILA - lo que falta', disco: 'Virus - Locura',
      pedidos: 3, llegaron: 3, truchos: 0, resultado: 'completa', causa: null, nombres: 1, personas: [expect.stringMatching(/^[0-9a-f]{12}$/)], mb: 15.5, seg: expect.any(Number),
    }])
    expect(guion.tropiezos).toEqual([])
  })
  it('sin nombres ni rutas de nadie, y la misma persona es el mismo código', async () => {
    nueva()
    const bien = aMano((c, dir, avisar) => baja(c, dir, avisar, TRES))
    await etapa(lista('PAILA - lo que falta'), bien)
    const { texto, apuntes } = await etapa(unDisco(), bien)
    expect(apuntes.map((a) => a.origen)).toEqual(['paila', 'unDisco'])
    expect(apuntes[0].personas).toEqual(apuntes[1].personas)
    expect(texto).not.toMatch(/persona_reconocible|Musica|\\\\|@@|\.flac/)
    expect(texto).not.toContain(guion.datos.split(path.sep).pop())
  })
  it('nadie la tiene: queda la causa, y va también al tropiezo', async () => {
    nueva()
    const { apuntes } = await etapa(unDisco(), aMano(sinDisco('NoSearchResults')))
    expect(apuntes).toMatchObject([{ resultado: 'nada', causa: 'nadie', llegaron: 0, mb: 0, personas: [] }])
    expect(guion.tropiezos).toMatchObject([{ carpetaEntera: 'no llegó nada', de: 3, causas: ['nadie'] }])
  })
  it('llegó con temas de menos', async () => {
    nueva()
    const { apuntes } = await etapa(unDisco(), aMano((c, dir, avisar) => baja(c, dir, avisar, TRES.slice(0, 2))))
    expect(apuntes).toMatchObject([{ resultado: 'incompleta', causa: 'faltaronTemas', pedidos: 3, llegaron: 2, mb: 9 }])
  })
  it('la encontró pero no se pudo conectar: el motivo, sin el nombre que trae el mensaje', async () => {
    nueva()
    const { apuntes, texto } = await etapa(unDisco(), aMano((c, _dir, avisar) => {
      c.pide(TRES[0]); avisar()
      c.p.stdout(JSON.stringify({ type: 'download_failed', data: { artist: 'Virus', title: 'Uno', username: c.usuario, filename: c.ruta(TRES[0][0]), error: 'Soulseek.ConnectionException', message: `Failed to establish a connection to ${c.usuario}` } }))
    }))
    expect(apuntes).toMatchObject([{ resultado: 'nada', causa: 'sinConexion', detalle: 'Soulseek.ConnectionException' }])
    expect(texto).not.toContain('persona_reconocible')
  })
  it('si algo se rompe, queda como error (sin el mensaje, que puede traer una ruta)', async () => {
    nueva()
    const { apuntes, fin, texto, item } = await etapa(unDisco(), () => { throw Object.assign(new Error('EPERM X:\\ajena\\cosa'), { code: 'EPERM' }) })
    expect(fin).toBe('sigue')
    expect(apuntes).toMatchObject([{ resultado: 'nada', causa: 'error', detalle: 'EPERM' }])
    expect(texto).not.toContain('ajena')
    expect(item.carpeta).toMatchObject({ llegaron: 0, de: 3, error: true }) // la pantalla dice que fue un error, no que nadie la mandó
    expect(guion.tropiezos).toMatchObject([{ carpetaEntera: 'no llegó nada', causas: ['error'] }])
  })
  it('si se rompe después de guardar uno, lo que llegó sigue contado y queda dicho que fue un error', async () => {
    nueva()
    let roto = false
    const { item, apuntes } = await etapa(unDisco(), aMano((c, dir, avisar) => baja(c, dir, avisar, TRES)), (it) => { if (!roto && it.carpeta?.llegaron === 1) { roto = true; throw new Error('se rompió') } })
    expect(item.carpeta).toMatchObject({ llegaron: 1, de: 3, error: true, temas: ['virus|uno'] })
    expect(apuntes).toMatchObject([{ causa: 'error', llegaron: 1, resultado: 'incompleta' }])
    expect(guion.tropiezos).toMatchObject([{ carpetaEntera: 'se cortó por un error', fallo: 'se rompió' }])
  })
  it('«nadie» solo si la búsqueda terminó bien y vacía: incompleta, sin aviso, o con Soulseek pidiendo esperar, no se sabe', async () => {
    nueva()
    const causa = async (que: Parameters<typeof aMano>[0]) => (await etapa(unDisco(), aMano(que))).apuntes.at(-1)!
    expect(await causa(sinDisco('SearchIncomplete'))).toMatchObject({ causa: 'noSeSabe', detalle: 'SearchIncomplete' })
    expect(await causa(() => {})).toMatchObject({ causa: 'noSeSabe', detalle: 'sockseek no dijo por qué' })
    expect(await causa((c, dir, avisar) => { c.p.stderr('waiting for search'); avisar(); sinDisco('NoSearchResults')(c, dir, avisar) })).toMatchObject({ causa: 'noSeSabe', detalle: 'pausaBusquedas' })
    expect(await causa((c, dir, avisar) => { c.p.stderr('[warn] Kicked from server'); avisar(); sinDisco('NoSearchResults')(c, dir, avisar) })).toMatchObject({ causa: 'noSeSabe', detalle: 'echado' })
    expect(await causa(sinDisco('NoMatchingResults'))).toMatchObject({ causa: 'noAsi' })
    expect(await causa((c, _d, avisar) => { c.p.stderr('[warn] Kicked from server'); avisar() })).toMatchObject({ causa: 'error', detalle: 'echado' })
  })
  it('trajo todos los archivos pero uno no se reconoció: no dice que «no traía todos los temas»', async () => {
    nueva()
    const { apuntes, texto } = await etapa(unDisco(), aMano((c, dir, avisar) => baja(c, dir, avisar, [...TRES.slice(0, 2), ['03 - Otra cosa.flac', 6_000_000]])))
    expect(apuntes).toMatchObject([{ resultado: 'incompleta', causa: 'sinReconocer', detalle: 'sobraron 1', llegaron: 2 }])
    expect(texto).not.toContain('Otra cosa')
  })
  it('un problema pasajero de conexión no tapa lo que pasó después: queda aparte', async () => {
    nueva()
    // el problema queda puesto en la corrida (nadie lo borra): lo que vale es que después llegó o falló un archivo
    const falla = await etapa(unDisco(), aMano((c, dir, avisar) => { c.p.stderr('[warn] Kicked from server'); avisar(); c.pide(...TRES); avisar(); c.falla(TRES[0][0]); avisar() }))
    expect(falla.apuntes.at(-1)).toMatchObject({ llegaron: 0, causa: 'seCorto', huboProblema: 'echado' })
    const llega = await etapa(unDisco(), aMano((c, dir, avisar) => { c.p.stderr('[warn] Kicked from server'); avisar(); c.pide(...TRES); avisar(); c.llega(TRES[0][1], 50); avisar() }))
    expect(llega.apuntes.at(-1)).toMatchObject({ causa: 'error', detalle: 'sinMotivo', huboProblema: 'echado' })
    // si después no pasó nada más, sí fue eso
    const solo = await etapa(unDisco(), aMano((c, _d, avisar) => { c.pide(...TRES); avisar(); c.p.stderr('[warn] Kicked from server'); avisar() }))
    expect(solo.apuntes.at(-1)).toMatchObject({ causa: 'error', detalle: 'echado' })
    expect(solo.apuntes.at(-1)!.huboProblema).toBeUndefined()
  })
  it('una lista con dos discos deja un apunte por disco, cada uno con lo suyo', async () => {
    nueva()
    const l = lista('Mi lista')
    l.tracks.push(...['A', 'B', 'C'].map((title) => ({ artist: 'Virus', title, album: 'Relax', duration: null })))
    let n = 0
    const { apuntes } = await etapa(l, (args, avisar) => (n++ ? aMano(sinDisco('NoSearchResults')) : aMano((c, dir, av) => baja(c, dir, av, TRES)))(args, avisar))
    expect(apuntes).toMatchObject([{ origen: 'lista', disco: 'Virus - Locura', llegaron: 3, causa: null }, { origen: 'lista', disco: 'Virus - Relax', pedidos: 3, llegaron: 0, causa: 'nadie' }])
  })
  it('de punta a punta con el sockseek de mentira: a la primera persona se le corta y baja de otra (dos códigos, y cuenta todo lo que bajó)', async () => {
    nueva()
    const src = path.join(guion.datos, 'de-ana')
    fs.mkdirSync(src)
    for (const [f] of TRES) fs.writeFileSync(path.join(src, f), Buffer.alloc(200_000, 1))
    const env = { ...process.env, FALSO_DISCOS: JSON.stringify({ Locura: TRES.map(([f]) => path.join(src, f)) }), FALSO_DISCO_FALLA: '03' }
    const { apuntes } = await etapa(unDisco(), (args, avisar) => new SockseekRun({ command: process.execPath, args: [FALSO, ...args], env }, [], avisar))
    expect(apuntes).toMatchObject([{ resultado: 'completa', causa: null, mb: 1 }]) // dos de la primera y tres de la segunda, de 0,2 MB
    expect(new Set(apuntes[0].personas).size).toBe(2)
  }, 30_000)
})

describe('por qué no llegó', () => {
  const x = { pedidos: 10, llegaron: 0, truchos: 0, ms: 120_000 }
  const c = (m: Partial<CuentaCarpeta>): CuentaCarpeta => ({ ...cuentaNueva(), nombres: 1, ...m })
  it('cada final tiene su causa', () => {
    const cola = { tipo: 'enCola' as const, cola: 340, archivos: 10 }
    expect(apunteDe('d', 'tarde', c({ fase: cola }), x)).toMatchObject({ causa: 'noEmpezo', detalle: 'enCola', cola: 340, seg: 120 })
    expect(apunteDe('d', 'tarde', c({ fase: { tipo: 'turno' }, problema: 'pausaBusquedas' }), x)).toMatchObject({ causa: 'noEmpezo', detalle: 'turno' })
    expect(apunteDe('d', 'vacia', c({ problema: 'claveMal' }), x)).toMatchObject({ causa: 'error', detalle: 'claveMal' })
    expect(apunteDe('d', 'encontrada', c({ fallo: { error: 'TransferRejectedException', mensaje: 'Too many files' } }), x).causa).toBe('rechazo')
    expect(apunteDe('d', 'encontrada', c({ fallo: { error: 'TransferException', mensaje: 'cortado' } }), x).causa).toBe('seCorto')
    expect(apunteDe('d', 'llego', c({}), { ...x, llegaron: 8, truchos: 2 })).toMatchObject({ causa: 'truchos', resultado: 'incompleta' })
    expect(apunteDe('d', 'cortada', c({}), { ...x, llegaron: 4 })).toMatchObject({ causa: 'laCortaste', resultado: 'incompleta' })
    expect(apunteDe('d', 'llego', c({ personas: new Set(['ana', 'beto']) }), x).personas).toEqual(['p1', 'p2']) // sin código, nunca el nombre
  })
})

describe('dónde quedan y cómo se cuentan', () => {
  const uno = (n: number, m: Partial<ApunteGuardado> = {}): ApunteGuardado => ({ at: `2026-12-23T10:00:${String(n % 60).padStart(2, '0')}.000Z`, version: '1', origen: 'paila', lista: 'PAILA - lo que falta', disco: `Banda - Disco ${n}`, pedidos: 10, llegaron: 10, truchos: 0, resultado: 'completa', causa: null, nombres: 1, personas: [], mb: 200, seg: 150, ...m })
  it('el tope de 40 registros no se los come, y tienen el suyo', () => {
    nueva()
    guardarApunte(guion.datos, uno(0))
    for (let i = 0; i < MAX_ARCHIVOS + 5; i++) new RegistroFlujo(path.join(guion.datos, 'registro-bajadas'), `Lista ${i}`, new Date(Date.UTC(2027, 0, 1, 0, 0, i)))
    expect(leerApuntes(guion.datos)).toHaveLength(1)
    expect(MAX_APUNTES).toBeGreaterThanOrEqual(10 * MAX_ARCHIVOS)
    fs.writeFileSync(archivoApuntes(guion.datos), Array.from({ length: MAX_APUNTES }, (_, i) => JSON.stringify(uno(i))).join('\n') + '\nroto{\n')
    guardarApunte(guion.datos, uno(9999))
    const quedan = leerApuntes(guion.datos)
    expect(quedan.length).toBeGreaterThanOrEqual(MAX_APUNTES - 1) // el renglón roto se saltea
    expect(quedan.at(-1)!.disco).toBe('Banda - Disco 9999')
    expect(quedan[0].disco).toBe('Banda - Disco 2')
  })
  const VARIOS = [uno(1), uno(2, { llegaron: 9, resultado: 'incompleta', causa: 'faltaronTemas' }), uno(3, { origen: 'unDisco', llegaron: 0, resultado: 'nada', causa: 'nadie', mb: 0 }), uno(4, { origen: 'unDisco', llegaron: 0, resultado: 'nada', causa: 'laCortaste' })]
  it('un renglón roto, null o que no es un apunte no rompe la cuenta de los demás', () => {
    nueva()
    fs.writeFileSync(archivoApuntes(guion.datos), `null\n{}\n7\n"x"\n[]\nroto{\n${JSON.stringify(uno(1))}\n{"at":3,"disco":"x"}\n`)
    expect(leerApuntes(guion.datos)).toEqual([uno(1)])
    expect(contarCarpetas(leerApuntes(guion.datos))[0]).toContain(': 1 (1 completas')
  })
  it('la cuenta: intentos, completas, con temas de menos, por qué, y de dónde salió el pedido; lo que cortaste vos, aparte', () => {
    const t = contarCarpetas(VARIOS)
    expect(t[0]).toBe('Carpetas enteras, desde el 2026-12-23: 3 (1 completas, 1 con temas de menos, 1 sin nada), y 1 que cortaste vos.')
    expect(t).toContain('  De listas de PAILA: 2 (1 completas, 1 con temas de menos, 0 sin nada)')
    expect(t).toContain('  De «Un disco» de NAPIA: 1 (0 completas, 0 con temas de menos, 1 sin nada)')
    expect(t).toContain('    1 · la carpeta no traía todos los temas pedidos')
    expect(contarCarpetas([])).toEqual(['Carpetas enteras: todavía no hay ningún intento anotado.'])
  })
  it('`npm run flujo` la muestra, aunque no haya ningún registro de bajadas', () => {
    nueva()
    for (const a of VARIOS) guardarApunte(guion.datos, a)
    const r = spawnSync(process.execPath, ['scripts/run-ts.mjs', 'scripts/flujo.ts'], { encoding: 'utf8', env: { ...process.env, NAPIA_DATOS: guion.datos } })
    expect(r.stdout).toContain('Carpetas enteras, desde el 2026-12-23: 3 (1 completas')
    expect(r.stdout).toContain('No hay registros en')
  }, 60_000)
})
