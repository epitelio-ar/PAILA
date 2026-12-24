// Lo que cortaste también queda en el Historial de NAPIA (E208, 23/12: el autor cortó una bajada grande con 21 temas ya llegados y no
// quedó registro). Por lo que HACE el programa:
// - la etapa de la carpeta entera como la enchufa NAPIA (apps/napia/electron/disco.ts), con el sockseek de mentira: cortada o salteada,
//   se anota con lo que ya estaba en la lista y dónde quedó; lo bajado sin revisar no cuenta como llegado;
// - cortada tema por tema antes de que sockseek diga «ya estaba»: lo que trajo la carpeta cuenta igual (conLaCarpeta);
// - una que buscó y no trajo nada también queda; una cortada antes de empezar, no (entradaDe).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { anotarEnLista, rutasTrabajo } from '@paila/core/sockseek/carpetas'
import { listaDeDisco } from '@paila/core/sockseek/disco-correr'
import { SockseekRun } from '@paila/core/sockseek/run'
import { conLaCarpeta, entradaDe, resumir } from '@paila/core/sockseek/tanda'
import type { EntradaHistorial, NapiaList, NapiaOptions, TandaItem, TrackProgress } from '@paila/shared/napia'
import { tema } from './napia-disco-ayuda'

const FALSO = path.join(__dirname, 'fixtures', 'sockseek-falso.mjs')
const guion = vi.hoisted(() => ({ datos: '', env: {} as Record<string, string>, corridas: 0, alCorrer: () => {} }))
vi.mock('electron', () => ({ app: { getVersion: () => '0.0.0', getPath: () => guion.datos } }))
vi.mock('../apps/napia/electron/pedidos', () => ({ pedido: () => {} }))
vi.mock('../apps/napia/electron/notas', () => ({ tropiezoNapia: () => {} }))
vi.mock('../apps/napia/electron/correr', async () => {
  const { RegistroFlujo } = await import('@paila/core/sockseek/registro-flujo')
  const p = await import('node:path')
  return {
    correr: (_exe: string, args: string[], filas: never[], avisar: () => void) => { guion.corridas++; guion.alCorrer(); return new SockseekRun({ command: process.execPath, args: [FALSO, ...args], env: { ...process.env, ...guion.env } }, filas, avisar) },
    extraArgs: () => [], motorDe: () => ({}), ventanaDe: () => undefined,
    registroDe: (lista: string) => new RegistroFlujo(p.join(guion.datos, 'registro-bajadas'), lista),
  }
})
const OPC: NapiaOptions = { calidad: 'cualquiera', sacarRemaster: true, primeros: null, saltearTenes: false, arreglarNombres: false }
const edicion = (titulo: string, temas: number) => ({ artista: 'Los Redondos', titulo, edicion: { fuente: 'musicbrainz' as const, id: titulo, artista: 'Los Redondos', titulo, anio: '1986', pais: 'AR', formato: 'CD', temas, tipo: 'Album' } })
const DOS = ['Uno', 'Dos', 'Tres', 'Cuatro']

afterEach(() => { if (guion.datos) fs.rmSync(guion.datos, { recursive: true, force: true }); guion.datos = ''; guion.env = {}; guion.corridas = 0; guion.alCorrer = () => {} })

/** La etapa de NAPIA con esa lista; `anotadas`: lo que quedaría en el Historial (la entrada de verdad, con entradaDe). */
async function etapa(list: NapiaList, discos: Record<string, string[]>) {
  guion.datos = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-corte-'))
  const src = path.join(guion.datos, 'de-ana'), archivos: Record<string, string[]> = {}
  for (const [d, ts] of Object.entries(discos)) archivos[d] = ts.map((t, i) => { const f = path.join(src, d, `0${i + 1} - ${t}.flac`); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, `audio de ${d} ${t} `.repeat(40 + i)); return f })
  guion.env = { FALSO_DISCOS: JSON.stringify(archivos), FALSO_DISCO_PASOS: '4', FALSO_PAUSA_PASO: '2' }
  const { registerDisco } = await import('../apps/napia/electron/disco')
  const item = { id: 't1', list, estado: 'bajando', aBajar: null, reintento: false, resumen: null, folder: null, problema: null } as unknown as TandaItem
  const anotadas: (EntradaHistorial | null)[] = []
  const revisar = { alRevisar: (_f: string) => {} }
  const disco = registerDisco({
    info: () => ({ exe: 'sockseek', exeFrom: null, version: null, freno: false, config: null }) as never, destino: () => ({ folder: path.join(guion.datos, 'NAPIA'), porDefecto: true }) as never,
    opciones: () => OPC, revisor: { revisar: async (f: string) => { revisar.alRevisar(f); return { motivo: null } } } as never, filas: (l) => l.tracks, fama: () => null, onTanda: () => {}, onTemas: () => {},
    anotar: (it, tracks, inicio, intento) => { anotadas.push(entradaDe(it, tracks, inicio, new Date().toISOString(), intento)) },
  })
  return { disco, item, anotadas, revisar }
}

describe('una bajada cortada mientras baja la carpeta entera queda en el Historial', () => {
  // una lista común con dos discos: el primero ya llegó entero cuando empieza el segundo (como el corte del 23/12)
  const lista: NapiaList = { name: 'Mi lista', source: 'x', skipped: [], tracks: ['Oktubre', 'Gulp'].flatMap((d) => DOS.map((t) => ({ artist: 'Los Redondos', title: `${t} ${d}`, album: d, duration: null }))) }
  const discos = { Oktubre: DOS.map((t) => `${t} Oktubre`), Gulp: DOS.map((t) => `${t} Gulp`) }

  it.each([[false, 'cortada'], [true, 'salteada']] as const)('saltear: %s. Con lo que ya llegó, dónde quedó y cuánto faltaba', async (saltear, como) => {
    const { disco, item, anotadas } = await etapa(lista, discos)
    guion.alCorrer = () => { if (guion.corridas === 2) setTimeout(() => void disco.cortar(saltear), 20) }
    guion.env.FALSO_PAUSA_PASO = '60'
    expect(await disco.correr(item, () => {})).toBe(como)
    expect(anotadas).toHaveLength(1)
    expect(anotadas[0]).toMatchObject({ tandaId: 't1', lista: 'Mi lista', cortada: true, total: 8, bajados: 4, sinTerminar: 4, carpeta: path.join(guion.datos, 'NAPIA', 'Mi lista') })
    expect(anotadas[0]!.llegaron.map((t) => t.title)).toEqual(discos.Oktubre)
    for (const t of anotadas[0]!.llegaron) expect(fs.existsSync(t.path!)).toBe(true)
    // la lista queda para seguir, como antes
    expect(item).toMatchObject({ estado: 'espera', carpeta: null })
  }, 30_000)

  it('cortada mientras busca, sin nada llegado: también queda, con todo sin terminar', async () => {
    const { disco, item, anotadas } = await etapa(lista, discos)
    guion.alCorrer = () => { setTimeout(() => void disco.cortar(), 20) }
    guion.env.FALSO_PAUSA_PASO = '60'
    expect(await disco.correr(item, () => {})).toBe('cortada')
    expect(anotadas).toEqual([expect.objectContaining({ cortada: true, bajados: 0, sinTerminar: 8, llegaron: [] })])
  }, 30_000)

  it('lo que bajó y todavía no se revisó no cuenta como llegado', async () => {
    const { disco, item, anotadas, revisar } = await etapa(listaDeDisco(edicion('Oktubre', 4), DOS.map((t, i) => tema(i + 1, t))), { Oktubre: DOS })
    let vistos = 0
    revisar.alRevisar = () => { if (++vistos === 2) void disco.cortar() }
    expect(await disco.correr(item, () => {})).toBe('cortada')
    const e = anotadas[0]!
    expect(e.bajados).toBeLessThan(4)
    expect(e.bajados + e.sinTerminar).toBe(4)
    expect(fs.readdirSync(e.carpeta!).filter((f) => f.endsWith('.flac'))).toHaveLength(e.bajados)
  }, 30_000)

  it('si no la cortaste, no se anota acá: lo hace la lista al terminar', async () => {
    const { disco, item, anotadas } = await etapa(lista, discos)
    expect(await disco.correr(item, () => {})).toBe('sigue')
    expect(anotadas).toEqual([])
  }, 30_000)
})

describe('cortada tema por tema', () => {
  const fila = (title: string, state: TrackProgress['state'] = 'cancelado'): TrackProgress => ({ artist: 'Los Redondos', title, state, percent: null, detail: null, path: null, format: null })
  const item = { id: 't1', list: { name: 'L', source: 'x', skipped: [], tracks: [] }, estado: 'cortada', reintento: false, resumen: null, folder: 'X:/L', problema: null } as unknown as TandaItem

  it('lo que trajo la carpeta cuenta aunque sockseek no haya llegado a decir «ya estaba», con su ruta y uno por cada uno', () => {
    guion.datos = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-corte-'))
    const { indice } = rutasTrabajo(guion.datos, 'L')
    anotarEnLista(indice, { artist: 'Los Redondos', title: 'Uno', path: 'X:/L/Uno.flac' })
    const k = (t: string) => `los redondos|${t}`
    const ts = conLaCarpeta([fila('Uno'), fila('Dos', 'yaEstaba'), fila('Tres'), fila('Tres'), fila('Cuatro'), { ...fila('Cinco'), sacado: true }], { temas: [k('uno'), k('tres'), k('cinco')], yaEstaban: [k('dos')] }, indice)
    expect(ts.map((t) => t.state)).toEqual(['bajado', 'yaEstaba', 'bajado', 'cancelado', 'cancelado', 'cancelado'])
    expect(ts[0].path).toBe('X:/L/Uno.flac')
    expect(resumir(ts)).toMatchObject({ bajados: 2, yaEstaban: 1, sinTerminar: 2 })
  })

  it('una que buscó y no trajo nada queda; una cortada antes de empezar, no', () => {
    expect(entradaDe(item, [fila('Uno')], 'a', 'b', true)).toMatchObject({ cortada: true, bajados: 0, sinTerminar: 1 })
    expect(entradaDe(item, [fila('Uno')], 'a', 'b')).toBeNull()
    expect(entradaDe(item, [], 'a', 'b', true)).toBeNull()
  })
})
