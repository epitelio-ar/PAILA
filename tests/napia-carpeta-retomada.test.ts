// NAPIA, la carpeta entera cortada a mano y retomada (E205, 23/12; N5 de la revisión de E203): lo que ya se había entregado en la lista no
// queda otra vez con «(2)». Al retomarla mira el índice de la lista (carpetas.ts, yaEntregados): pide la carpeta solo si falta algo, y
// de lo que llega entrega solo lo que falta. Con un sockseek contado a mano; la lógica: packages/core/sockseek/disco-correr.ts.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { ApunteCarpeta } from '@paila/core/sockseek/apuntes-carpeta'
import { anotarEnLista, rutasTrabajo, yaEntregados } from '@paila/core/sockseek/carpetas'
import { bajarCarpetaEntera, bajarCarpetasDeLista, discosDeLista, listaDeDisco, type CarpetaDeps } from '@paila/core/sockseek/disco-correr'
import type { TemaVivo } from '@paila/core/sockseek/disco-avance'
import type { IntentoCarpeta, NapiaList } from '@paila/shared/napia'
import { enCarpeta } from '../apps/napia/electron/corriendo'
import { Carpeta, tema } from './napia-disco-ayuda'

const TITULOS = ['Uno', 'Dos', 'Tres', 'Cuatro'], archivo = (t: string, i: number) => `0${i + 1} - ${t}.flac`, ARCHIVOS = TITULOS.map(archivo)
const disco = (titulos: string[], titulo = 'Locura') => listaDeDisco({ artista: 'Virus', titulo, edicion: { fuente: 'musicbrainz', id: 'v', artista: 'Virus', titulo, anio: '1985', pais: 'AR', formato: 'CD', temas: titulos.length, tipo: 'Album' } }, titulos.map((t, i) => tema(i + 1, t, 'Virus')))
const DISCO = disco(TITULOS)
let base = ''
const nueva = () => { base = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-retoma-')) }
afterEach(() => { if (base) fs.rmSync(base, { recursive: true, force: true }); base = '' })
const salida = () => path.join(base, 'NAPIA')
const enLista = () => (fs.existsSync(salida()) ? fs.readdirSync(salida()).filter((f) => f.endsWith('.flac')).sort() : [])
const indice = (l: NapiaList) => rutasTrabajo(path.join(base, 'datos'), l.name).indice

/** Manda esos archivos; si están todos, sockseek termina solo; si no, se queda quieto y lo corta NAPIA. */
const manda = (archivos: string[], enteros = archivos.length, pedidas: string[] = []): CarpetaDeps['correr'] => (csv, trabajo, _i, avance) => {
  const c = new Carpeta('Virus'), dir = path.join(trabajo, path.basename(csv, '.csv')), avisar = () => avance?.(c.p)
  pedidas.push(path.basename(csv, '.csv'))
  let fin = (_: { cancelled: boolean }) => {}
  const done = new Promise<{ cancelled: boolean }>((r) => { fin = r })
  void (async () => {
    await null
    c.pide(...archivos.map((f, i): [string, number] => [f, 1000 + i])); avisar()
    for (const [i, f] of archivos.slice(0, enteros).entries()) { c.llega(1000 + i, 50); fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), f); c.termina(f); avisar() }
    if (enteros === archivos.length) fin({ cancelled: false })
  })()
  return { done, progress: c.p, cancel: async () => { c.p.cancelPending(); fin({ cancelled: true }) } }
}
async function bajar(correr: CarpetaDeps['correr'], mas: Partial<CarpetaDeps> = {}, lista = DISCO) {
  const apuntes: ApunteCarpeta[] = []
  const intento = await bajarCarpetaEntera(lista, { datos: path.join(base, 'datos'), carpeta: salida(), correr, quietaMs: 400, anotar: (a) => apuntes.push(a), ...mas })
  return { intento, apuntes }
}
/** La cortás mientras revisa el tema número `k`: ese se entrega, los demás no. */
const cortarEn = (k: number): Partial<CarpetaDeps> => { let n = 0; return { cortado: () => n >= k, revisar: async () => { n++; return { motivo: null } } } }

describe('cortada a mano mientras se revisa, y retomada', () => {
  it.each([['que se había frenado', 3], ['que terminó bien', 4]] as const)('una carpeta %s: ningún tema queda dos veces', async (_n, enteros) => {
    nueva()
    await bajar(manda(ARCHIVOS, enteros), cortarEn(2))
    expect(enLista()).toEqual(ARCHIVOS.slice(0, 2))
    const { intento, apuntes } = await bajar(manda(ARCHIVOS))
    expect(enLista()).toEqual(ARCHIVOS)
    // se cuenta lo que faltaba y lo que trajo ahora; lo de antes, aparte
    expect(intento).toMatchObject({ llegaron: 2, de: 2, yaEstaban: ['virus|uno', 'virus|dos'], temas: ['virus|tres', 'virus|cuatro'] })
    expect(apuntes[0]).toMatchObject({ pedidos: 2, llegaron: 2, resultado: 'completa' })
  }, 30_000)

  it('si ya estaban todos, ni la busca; si borraste uno, ese llega de nuevo', async () => {
    nueva()
    await bajar(manda(ARCHIVOS))
    const pedidas: string[] = []
    expect((await bajar(manda(ARCHIVOS, 4, pedidas))).intento).toMatchObject({ llegaron: 0, de: 0 })
    expect(pedidas).toEqual([])
    fs.rmSync(path.join(salida(), ARCHIVOS[2]))
    expect((await bajar(manda(ARCHIVOS, 4, pedidas))).intento).toMatchObject({ llegaron: 1, de: 1 })
    expect(enLista()).toEqual(ARCHIVOS)
  }, 30_000)

  it('la mezcla mono y la estéreo, con los mismos títulos: la segunda no se da por entregada con la primera, ni queda de más', async () => {
    const dos = disco(['Uno', 'Dos', 'Uno', 'Dos']), archivos = ['Stereo/01 - Uno.flac', 'Stereo/02 - Dos.flac', 'Mono/01 - Uno.flac', 'Mono/02 - Dos.flac']
    for (const k of [1, 2, 3, 4]) {
      nueva()
      await bajar(manda(archivos), cortarEn(k), dos)
      expect(enLista()).toHaveLength(k)
      await bajar(manda(archivos), {}, dos)
      expect(enLista().map((f) => fs.readFileSync(path.join(salida(), f), 'utf8')).sort()).toEqual([...archivos].sort())
      fs.rmSync(base, { recursive: true })
    }
  }, 30_000)

  it('una lista con varios discos: sigue por el que faltaba, y los que ya estaban no cuentan como mala suerte', async () => {
    nueva()
    const lista: NapiaList = { name: 'Mi lista', source: 'x', skipped: [], tracks: ['A', 'B', 'C', 'D'].flatMap((d) => ['Uno', 'Dos', 'Tres'].map((t) => ({ artist: 'Virus', title: `${t} ${d}`, album: `Disco ${d}`, duration: null }))) }
    const de = (d: string) => ['Uno', 'Dos', 'Tres'].map((t, i) => archivo(`${t} ${d}`, i)), pedidas: string[] = []
    const deps = (mas: Partial<CarpetaDeps> = {}): CarpetaDeps => ({ datos: path.join(base, 'datos'), carpeta: salida(), quietaMs: 400, correr: (csv, ...r) => manda(de(/Disco (.)/.exec(csv)![1]), 3, pedidas)(csv, ...r), ...mas })
    await bajarCarpetasDeLista(lista, discosDeLista(lista.tracks, 3), deps(cortarEn(7))) // A y B enteros, y el primero de C
    pedidas.length = 0
    const i = await bajarCarpetasDeLista(lista, discosDeLista(lista.tracks, 3), deps())
    expect(pedidas.map((p) => /Disco (.)/.exec(p)![1])).toEqual(['C', 'D'])
    expect(i).toMatchObject({ llegaron: 5, de: 5 })
    expect(enLista()).toEqual(['A', 'B', 'C', 'D'].flatMap(de).sort())
  }, 30_000)
})

it('en la pantalla, lo de antes dice «ya estaba» y no «llegando» aunque la carpeta lo traiga otra vez', async () => {
  nueva()
  await bajar(manda(ARCHIVOS), cortarEn(2))
  let ver: (() => TemaVivo[]) | null = null, ultimo: IntentoCarpeta | null = null
  const fotos: string[] = []
  await bajar(manda(ARCHIVOS), { enVivo: (f) => { ver = f }, revisar: async () => ({ motivo: null }), onCambio: (i) => {
    ultimo = i
    fotos.push(enCarpeta({ id: 't', nombre: 'L', folder: 'X:/l', log: [], temas: DISCO.tracks, llegaron: ultimo.temas, yaEstaban: ultimo.yaEstaban, vivos: ver?.() ?? [] }).tracks.map((t) => (t.faltaRevisar ? 'sinRevisar' : t.state)).join(' '))
  } })
  expect(fotos.at(-1)).toBe('yaEstaba yaEstaba bajado bajado')
  expect(fotos.slice(1).every((f) => f.startsWith('yaEstaba yaEstaba '))).toBe(true)
})

it('yaEntregados: por el índice de la lista y con el archivo en su lugar', () => {
  nueva()
  const ind = indice(DISCO), f = path.join(base, 'Uno.flac'), t = (n: number, title: string) => ({ n, artist: 'Virus', title })
  expect(yaEntregados(ind, [t(1, 'Uno')]).size).toBe(0) // sin índice
  fs.writeFileSync(f, 'x')
  anotarEnLista(ind, { artist: 'Virus', title: 'Uno', path: f }); anotarEnLista(ind, { artist: 'Virus', title: 'Dos', path: path.join(base, 'no-esta.flac') })
  expect([...yaEntregados(ind, [t(1, 'UNO'), t(2, 'Dos'), t(3, 'Tres')])]).toEqual([1])
})
