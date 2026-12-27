// NAPIA, la carpeta entera cortada en CUALQUIER momento de la revisión y retomada (E205): ningún tema queda dos veces ni se pierde, y lo
// apartado se dice. De punta a punta con el sockseek de mentira (tests/fixtures/sockseek-falso.mjs). Para los cortes de golpe (se cierra
// NAPIA, se va la luz) se le saca una foto a la carpeta de prueba antes, en el medio y después de cada cosa que se escribe o se mueve
// mientras se entregan los temas, y se retoma desde cada foto. La lógica: packages/core/sockseek/entregas.ts e indice-anotar.ts.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildArgs, listCsv, listRows } from '@paila/core/sockseek/args'
import { anotarEnLista, DESCARTADOS, rutasTrabajo, yaEntregados } from '@paila/core/sockseek/carpetas'
import { ARGS_CARPETA } from '@paila/core/sockseek/disco'
import { confirmarEntregas } from '@paila/core/sockseek/indice-anotar'
import { bajarCarpetaEntera, listaDeDisco, type CarpetaDeps } from '@paila/core/sockseek/disco-correr'
import { SockseekRun } from '@paila/core/sockseek/run'
import type { NapiaOptions } from '@paila/shared/napia'
import { listaTemaPorTema, tema } from './napia-disco-ayuda'

const OPC: NapiaOptions = { calidad: 'cualquiera', sacarRemaster: true, primeros: null, saltearTenes: false, arreglarNombres: false }
const FALSO = path.join(__dirname, 'fixtures', 'sockseek-falso.mjs')
const TITULOS = ['Uno', 'Dos', 'Tres'], ARCHIVOS = TITULOS.map((t, i) => `0${i + 1} - ${t}.flac`)
const DISCO = listaDeDisco({ artista: 'Virus', titulo: 'Locura', edicion: { fuente: 'musicbrainz', id: 'v', artista: 'Virus', titulo: 'Locura', anio: '1985', pais: 'AR', formato: 'CD', temas: 3, tipo: 'Album' } }, TITULOS.map((t, i) => tema(i + 1, t, 'Virus')))
let raiz = '', base = ''
const real = { rename: fs.renameSync, write: fs.writeFileSync, copy: fs.copyFileSync, rm: fs.rmSync }
beforeEach(() => {
  raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-corte-')); base = path.join(raiz, 'base')
  for (const f of ARCHIVOS) { fs.mkdirSync(path.join(raiz, 'de-ana'), { recursive: true }); fs.writeFileSync(path.join(raiz, 'de-ana', f), `audio de ${f}`) }
})
afterEach(() => { vi.restoreAllMocks(); fs.rmSync(raiz, { recursive: true, force: true }) })
const datos = () => path.join(base, 'datos'), indice = () => rutasTrabajo(datos(), DISCO.name).indice
/** Todo lo que hay en la carpeta de la lista (también lo que no es música: ahí no tiene que quedar nada a medio hacer). */
const enLista = (sub = '') => { const d = path.join(base, 'NAPIA', sub); return fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).filter((f) => f.isFile()).map((f) => f.name).sort() : [] }
const entero = () => { for (const f of enLista()) expect(fs.readFileSync(path.join(base, 'NAPIA', f), 'utf8')).toBe(`audio de ${f.replace(/ \(\d+\)/, '')}`) }

const correr: CarpetaDeps['correr'] = (csv, trabajo, ind, avance) => {
  const env = { ...process.env, FALSO_DISCOS: JSON.stringify({ Locura: ARCHIVOS.map((f) => path.join(raiz, 'de-ana', f)) }), FALSO_PROGRESO_CADA: '1' }
  const run: SockseekRun = new SockseekRun({ command: process.execPath, args: [FALSO, ...buildArgs({ csvPath: csv, outputDir: trabajo, options: OPC, indexPath: ind }), ...ARGS_CARPETA], env }, [], () => avance?.(run.progress))
  return run
}
const bajar = (mas: Partial<CarpetaDeps> = {}) => bajarCarpetaEntera(DISCO, { datos: datos(), carpeta: path.join(base, 'NAPIA'), correr, ...mas })
/** Después, la lista tema por tema: cuántos saltea porque ya llegaron y cuántos baja. */
async function temaPorTema() {
  const rt = rutasTrabajo(datos(), DISCO.name), csv = path.join(datos(), 'listas', 'l.csv')
  fs.writeFileSync(csv, listCsv(DISCO.tracks, OPC))
  const r = new SockseekRun({ command: process.execPath, args: [FALSO, ...buildArgs({ csvPath: csv, outputDir: rt.trabajo, options: OPC, indexPath: rt.indice })], env: process.env }, listRows(DISCO.tracks, OPC), () => {})
  await r.done
  return r.progress.counts()
}
const trucho = (cual: string) => async (f: string) => ({ motivo: f.endsWith(cual) ? 'inflado' : null })

describe('la cortás a mano mientras revisa', () => {
  it.each([[0, 'antes de entregar el primero'], [1, 'después del primero'], [2, 'entre el segundo y el tercero'], [3, 'con todos entregados']])('%i revisados (%s): al retomarla llega lo que faltaba, una sola vez', async (k) => {
    let n = 0, bajo = false
    await bajar({ revisar: async () => { n++; return { motivo: null } }, cortado: () => bajo && n >= k, correr: (...a) => { const r = correr(...a); void r.done.then(() => { bajo = true }); return r } })
    expect(enLista()).toEqual(ARCHIVOS.slice(0, k))
    expect((await bajar()).llegaron).toBe(3 - k)
    expect(enLista()).toEqual(ARCHIVOS); entero()
    expect(await temaPorTema()).toMatchObject({ yaEstaba: 3, bajado: 0 })
  }, 30_000)

  it('con uno trucho: retomada, sigue apartado una sola vez, y las dos veces se dice', async () => {
    let n = 0
    const revisar = async (f: string) => { n++; return trucho(ARCHIVOS[0])(f) }
    expect(await bajar({ revisar, cortado: () => n >= 2 })).toMatchObject({ llegaron: 1, truchos: 1 })
    expect(await bajar({ revisar })).toMatchObject({ llegaron: 1, truchos: 1 })
    expect(enLista()).toEqual(ARCHIVOS.slice(1))
    expect(enLista(DESCARTADOS)).toEqual([ARCHIVOS[0]])
  }, 30_000)

  it('otra copia trucha del mismo tema, distinta, sí se guarda al lado: no se pierde nada', async () => {
    await bajar({ revisar: trucho(ARCHIVOS[0]) })
    fs.writeFileSync(path.join(raiz, 'de-ana', ARCHIVOS[0]), 'la de otro')
    await bajar({ revisar: trucho(ARCHIVOS[0]) })
    expect(enLista(DESCARTADOS)).toEqual(['01 - Uno (2).flac', ARCHIVOS[0]])
  }, 30_000)
})

/** Baja la carpeta sacando una foto en cada momento de la entrega. `otroDisco`: la carpeta de la lista está en otro disco. */
async function conFotos(otroDisco: boolean): Promise<string[]> {
  const fotos: string[] = [], dirFotos = path.join(raiz, 'fotos'), mio = (p: unknown) => String(p).startsWith(path.join(base, 'NAPIA')) || String(p).startsWith(indice())
  let mirando = false
  const foto = (que: string) => { if (!mirando) return; const d = path.join(dirFotos, `${String(fotos.length).padStart(2, '0')} ${que}`); mirando = false; fs.cpSync(base, d, { recursive: true, preserveTimestamps: true }); mirando = true; fotos.push(d) }
  const abiertos = new Map<number, string>(), abrir = fs.openSync
  vi.spyOn(fs, 'openSync').mockImplementation(((p: string, ...r: unknown[]) => { const fd = (abrir as (...x: unknown[]) => number)(p, ...r); abiertos.set(fd, String(p)); return fd }) as never)
  vi.spyOn(fs, 'renameSync').mockImplementation((a, b) => {
    if (!mio(b)) return real.rename(a, b)
    if (otroDisco && !mio(a)) throw Object.assign(new Error('EXDEV'), { code: 'EXDEV' })
    foto('antes de mover'); real.rename(a, b); foto('movido')
  })
  vi.spyOn(fs, 'copyFileSync').mockImplementation((a, b, m) => {
    if (!mio(b)) return real.copy(a, b, m)
    fs.writeFileSync(b, fs.readFileSync(a).subarray(0, 3)); foto('copia por la mitad'); real.rm(b); real.copy(a, b, m); foto('copiado')
  })
  vi.spyOn(fs, 'writeFileSync').mockImplementation(((p: number | string, texto: string, ...r: unknown[]) => {
    const donde = typeof p === 'number' ? abiertos.get(p) : p
    if (!mirando || !String(donde).startsWith(indice())) return (real.write as (...x: unknown[]) => void)(p, texto, ...r)
    foto('antes de anotar')
    real.write(String(donde), texto.slice(0, texto.length / 2)); foto('anotando')
    real.write(String(donde), ''); (real.write as (...x: unknown[]) => void)(p, texto, ...r); foto('anotado')
  }) as never)
  await bajar({ revisar: async () => { mirando = true; return { motivo: null } }, onCambio: (i) => { if (!i.fase) mirando = false } })
  vi.restoreAllMocks()
  expect(enLista()).toEqual(ARCHIVOS)
  expect(fotos.length).toBeGreaterThan(ARCHIVOS.length * 4)
  return fotos
}
const volverA = (foto: string) => { fs.rmSync(base, { recursive: true, force: true }); fs.cpSync(foto, base, { recursive: true, preserveTimestamps: true }) }

describe('se corta de golpe, en cualquier momento de la entrega', () => {
  it.each([['en el mismo disco', false], ['con la música en otro disco', true]] as const)('%s: retomada, están los tres, enteros y una sola vez', async (_n, otroDisco) => {
    const malas: string[] = []
    for (const f of await conFotos(otroDisco)) {
      volverA(f)
      await bajar()
      try { expect(enLista()).toEqual(ARCHIVOS); entero() } catch { malas.push(`${path.basename(f)}: ${enLista().join(', ')}`) }
    }
    expect(malas).toEqual([])
  }, 120_000)

  it('al reabrir NAPIA sigue tema por tema, sin pasar por la carpeta: los que ya se habían entregado no se bajan de nuevo', async () => {
    const malas: string[] = []
    for (const f of await conFotos(false)) {
      volverA(f)
      const habia = enLista().length, como = Object.values(await listaTemaPorTema(DISCO, datos())), c = { yaEstaba: como.filter((x) => x === 'yaEstaba').length, bajado: como.filter((x) => x === 'bajado').length }
      if (c.yaEstaba !== habia || c.bajado !== 3 - habia) malas.push(`${path.basename(f)}: había ${habia}, salteó ${c.yaEstaba}`)
    }
    expect(malas).toEqual([])
  }, 120_000)
})

describe('si no se puede anotar', () => {
  const tomado = () => Object.assign(new Error('EBUSY: tomado'), { code: 'EBUSY' })
  it.each([[1, 'antes de mover'], [2, 'después de mover']])('desde la vez %i (%s): el error sale, no queda entregado sin anotar, y tema por tema no lo repite', async (cual) => {
    let k = 0, mirando = false
    const abrir = fs.openSync
    vi.spyOn(fs, 'openSync').mockImplementation(((p: string, ...r: unknown[]) => { if (mirando && String(p).startsWith(indice()) && r[0] === 'w' && ++k >= cual) throw tomado(); return (abrir as (...x: unknown[]) => number)(p, ...r) }) as never)
    await expect(bajar({ revisar: async () => { mirando = true; return { motivo: null } } })).rejects.toThrow('tomado')
    vi.restoreAllMocks()
    expect(enLista()).toEqual([])
    expect(await temaPorTema()).toMatchObject({ yaEstaba: 0, bajado: 3 })
  }, 30_000)

  it('un índice que quedó vacío o con ceros (un corte de luz) se empieza de nuevo: antes no se anotaba nada más, sin decirlo', () => {
    fs.mkdirSync(path.dirname(indice()), { recursive: true })
    const f = path.join(raiz, 'Uno.flac'); fs.writeFileSync(f, 'x')
    for (const roto of ['', '\0\0\0\0']) {
      fs.writeFileSync(indice(), roto)
      anotarEnLista(indice(), { artist: 'Virus', title: 'Uno', path: f })
      expect([...yaEntregados(indice(), [tema(1, 'Uno', 'Virus')])]).toEqual([1])
    }
  })
})

it('confirmarEntregas: lo que quedó por entregar vale solo si el archivo está, y no en la carpeta de trabajo', () => {
  const rt = rutasTrabajo(datos(), DISCO.name), en = (d: string, t: string) => { fs.mkdirSync(d, { recursive: true }); return path.join(d, `${t}.flac`) }
  const uno = en(path.join(base, 'NAPIA'), 'Uno'), dos = en(path.join(base, 'NAPIA'), 'Dos'), tres = en(rt.carpeta, 'Tres')
  for (const f of [uno, tres]) fs.writeFileSync(f, 'x')
  for (const [title, p] of [['Uno', uno], ['Dos', dos], ['Tres', tres]]) anotarEnLista(rt.indice, { artist: 'Virus', title, path: p, porEntregar: true })
  const ya = () => [...yaEntregados(rt.indice, TITULOS.map((t, i) => tema(i + 1, t, 'Virus')))]
  expect(ya()).toEqual([])
  confirmarEntregas(rt.indice)
  expect(ya()).toEqual([1])
})
