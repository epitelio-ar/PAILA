// NAPIA no da por mejor una copia que es OTRA MEZCLA que la tuya (la tuya mono y la otra estéreo, o al revés). Antes de bajar no se sabe:
// Soulseek no dice los canales, y el nombre es solo una pista. Se compara al llegar el archivo, con lo medido en los dos y la misma regla que
// la Bandeja (core/identidad/mezcla.ts); lo que es otra mezcla se aparta, se busca en otro usuario y no cuenta como bajado ni mejorado (si la
// misma no aparece, una queda para que la escuches: napia-para-escuchar.test.ts). Si la
// tuya no se midió, no se afirma nada. Con audio generado, el análisis de verdad y el sockseek de mentira: sin red y sin sonido.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { Wanted } from '@paila/core/wanted'
import { listaParaMejorar } from '@paila/core/wanted-napia'
import { napiaCsv } from '@paila/core/listexport'
import { parseCsv } from '@paila/core/listparse'
import { analyzeFile, analyzePrints } from '@paila/core/analysis/analyze'
import type { AnalysisRunner } from '@paila/core/analysis/pool'
import { anuncioDe } from '@paila/core/sockseek/anuncio'
import { revisarArchivo } from '@paila/core/sockseek/calidad'
import { ControlCalidad } from '@paila/core/sockseek/control'
import { DESCARTADOS } from '@paila/core/sockseek/carpetas'
import { ultimoDe } from '@paila/core/sockseek/enlace-armar'
import { entradaDe, resumir, Tanda } from '@paila/core/sockseek/tanda'
import { copiaDe, readPailaLibrary } from '@paila/core/sockseek/yatenes'
import { fraseParaEscuchar, fraseTrucho } from '@paila/shared/frases-calidad'
import type { CopiaTuya, TrackProgress } from '@paila/shared/napia'
import { filaCalidad } from '../apps/napia/ui/src/Calidad'
import { bajarLista, deps, ffmpeg } from './fixtures/napia-lista'
import { idDe } from './fixtures/temas'

const real: AnalysisRunner = { full: analyzeFile, prints: analyzePrints }
let dir = ''
const a = (n: string) => path.join(dir, 'audio', n)
/** El mismo ruido en mono (un canal), en dos canales iguales (`falso`) o con otro ruido sumado de cada lado (`estereo`). */
function audio(out: string, mezcla: 'mono' | 'falso' | 'estereo', args: string[] = ['-sample_fmt', 's16'], tags: string[] = []) {
  fs.mkdirSync(path.dirname(out), { recursive: true })
  const ruido = (s: number) => ['-f', 'lavfi', '-i', `anoisesrc=d=20:c=pink:r=44100:a=0.25:s=${s}`]
  const lados = mezcla === 'estereo' ? '[0]asplit[x][y];[x][1]amix=inputs=2:normalize=0[l];[y][2]amix=inputs=2:normalize=0[r];[l][r]join=inputs=2:channel_layout=stereo' : '[0][1]amix=inputs=2:normalize=0,aformat=channel_layouts=mono'
  execFileSync(ffmpeg, ['-v', 'error', '-y', ...ruido(3), ...ruido(7), ...ruido(8), '-filter_complex', lados, '-ac', mezcla === 'mono' ? '1' : '2', ...args, ...tags, out])
}
const D = (canales: number | null, parecido: number | null): CopiaTuya => ({ nota: 'D', kbps: 128, que: 'MP3 128 kbps · nota D', canales, parecido })
const MONO = D(1, 1), ESTEREO = D(2, 0.5), SIN_MEDIR = D(2, null)

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-mezcla-'))
  for (const m of ['mono', 'falso', 'estereo'] as const) audio(a(`${m}.flac`), m)
}, 120_000)
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('antes de bajar', () => {
  it('lo que anuncia Soulseek no trae los canales: aunque alguien los mandara, no se usan para afirmar nada', () => {
    const x = anuncioDe({ extension: 'flac', size: 3e7, length: 200, bitRate: 900, sampleRate: 44100, bitDepth: 16, channels: 1 })
    expect(Object.keys(x).filter((k) => /canal|mono|estereo|channel/i.test(k))).toEqual([])
  })
})

describe('al llegar, con el archivo en la mano', () => {
  it('otra mezcla se aparta y se busca otra fuente; la misma mezcla (también en dos canales iguales) sí mejora la tuya; sin medir la tuya, no se afirma nada', async () => {
    const real1 = await revisarArchivo(a('estereo.flac'), 'buena', deps)
    const estereo = D(real1.canales!, real1.parecido!)
    const r = await bajarLista(path.join(dir, 'lista'), 'buena', {
      Uno: [['ana', a('estereo.flac')], ['beto', a('falso.flac')]], // la tuya es mono: la estéreo no; la de dos canales iguales sí
      Dos: [['caro', a('mono.flac')]], // la tuya es estéreo y solo aparece en mono
      Tres: [['dani', a('mono.flac')]], // la tuya no se midió: como hasta ahora
      Cuatro: [['eva', a('estereo.flac'), 'como:A - Cuatro (Mono).flac']], // el nombre dice mono, pero mide estéreo como la tuya: sirve
      Cinco: [['fede', a('estereo.flac'), 'como:A - Cinco (Mono).flac']], // el nombre dice mono como la tuya, pero mide estéreo: no
      Seis: [['gabi', a('estereo.flac')]], // no viene a reemplazar nada
    }, { tuyas: { Uno: MONO, Dos: ESTEREO, Tres: SIN_MEDIR, Cuatro: estereo, Cinco: MONO } })
    const c = (t: string) => r.porTitulo(t).calidad
    expect(c('Uno')).toMatchObject({ estado: 'reemplazado', descartadas: 1, motivo: 'otraMezcla', mezcla: 'mono-estereo' })
    expect(r.porTitulo('Uno').fuente).toBe('beto')
    expect(c('Dos')).toMatchObject({ estado: 'paraEscuchar', motivo: 'otraMezcla', mezcla: 'estereo-mono', descartadas: 0 })
    expect(c('Tres')).toMatchObject({ estado: 'buena', descartadas: 0 })
    expect(c('Cuatro')).toMatchObject({ estado: 'buena', descartadas: 0 })
    expect(c('Cinco')).toMatchObject({ estado: 'paraEscuchar', motivo: 'otraMezcla', mezcla: 'mono-estereo' })
    expect(c('Seis')).toMatchObject({ estado: 'buena', tuya: null })
    // no se borra nada, y lo que es otra mezcla no cuenta como bajado ni como mejorado
    expect(fs.readdirSync(path.join(r.carpeta, DESCARTADOS))).toHaveLength(1)
    const resumen = resumir(r.tracks)
    expect(resumen).toMatchObject({ total: 6, bajados: 4, reemplazados: 1, sinMejor: 0, soloFalsa: 0, paraEscuchar: 2 })
    const tanda = new Tanda(), it = tanda.sumar({ name: 'Lista', source: 'x', tracks: [], skipped: [] })
    tanda.empezar(it.id, r.carpeta); tanda.terminar(it.id, { resumen, cortada: false })
    const e = entradaDe(it, r.tracks, new Date().toISOString(), new Date().toISOString())!
    expect(e.llegaron!.map((t) => t.title).sort()).toEqual(['Cuatro', 'Seis', 'Tres', 'Uno'])
    expect(e.faltan).toEqual([])
    expect(e.paraEscuchar!.find((f) => f.title === 'Dos')).toMatchObject({ detalle: 'Puede ser otra mezcla: el tuyo mide estéreo y el nuevo, mono' })
    // lo que se ve en NAPIA y lo que se le cuenta a PAILA: el motivo, y nunca «trucho»
    expect(filaCalidad(r.porTitulo('Dos'))).toMatchObject({ label: 'Para escuchar', sub: 'Puede ser otra mezcla: el tuyo mide estéreo y el nuevo, mono. Está en la Bandeja de PAILA para que decidas' })
    const u = ultimoDe(r.porTitulo('Dos'))!
    expect(u).toMatchObject({ estado: 'llego', escuchar: true })
    expect(fraseParaEscuchar(u.es)).toBe('Para que escuches: Puede ser otra mezcla: el tuyo mide estéreo y el nuevo, mono')
  }, 180_000)

  it('si se busca la versión de estudio de una tuya en vivo, que sea otra mezcla es lo esperado', async () => {
    const una = async (buscaEstudio: boolean) => {
      const base = path.join(dir, `estudio-${buscaEstudio}`), trabajo = path.join(base, 'trabajo'), f = path.join(trabajo, 'A - Uno.flac')
      fs.mkdirSync(trabajo, { recursive: true }); fs.copyFileSync(a('estereo.flac'), f)
      const control = new ControlCalidad({ trabajo, carpeta: path.join(base, 'Lista'), calidad: 'buena', revisar: (x, q) => revisarArchivo(x, q, deps), tuya: () => MONO, buscaEstudio: () => buscaEstudio })
      const t: TrackProgress = { artist: 'A', title: 'Uno', state: 'bajado', percent: 100, detail: null, path: f, format: 'flac', fuente: 'ana' }
      control.ver([t]); await control.vacio()
      return t
    }
    const espera = await una(false)
    expect(espera.calidad).toMatchObject({ estado: 'trucho', motivo: 'otraMezcla' })
    const u = ultimoDe(espera)!
    expect(u).toMatchObject({ estado: 'trucho', apartada: true })
    expect(fraseTrucho(u.es, u.apartada)).toBe('Puede ser otra mezcla: el tuyo mide mono y el nuevo, estéreo. NAPIA busca otra copia')
    expect(filaCalidad(espera)).toMatchObject({ label: 'Otra mezcla', sub: 'Puede ser otra mezcla (el tuyo mide mono y el nuevo, estéreo): cuando termine la lista, se busca otra fuente.' })
    expect((await una(true)).calidad).toMatchObject({ estado: 'buena' })
  }, 60_000)
})

describe('lo medido en tu copia viaja de PAILA a NAPIA', () => {
  it('el CSV lo lleva y se vuelve a leer igual; lo que no se midió viaja vacío', () => {
    const items = [MONO, ESTEREO, SIN_MEDIR, D(null, null)].map((tuya, i) => ({ artist: 'A', title: `T${i}`, album: null, duration: 200, tuya }))
    expect(parseCsv(napiaCsv(items)).entries.map((e) => [e.tengo!.canales, e.tengo!.parecido])).toEqual([[1, 1], [2, 0.5], [2, null], [null, null]])
  })

  it('por los tres caminos: «Faltan o suenan mal», un tema suelto y lo que NAPIA mira sola en la base; y si el archivo cambió después del análisis, no se afirma', async () => {
    const M = (rel: string) => path.join(dir, 'M', rel), malo = (t: string) => ['-metadata', 'artist=Banda', '-metadata', `title=${t}`]
    audio(M('uno.mp3'), 'mono', ['-b:a', '64k'], malo('Uno')); audio(M('dos.mp3'), 'estereo', ['-b:a', '64k'], malo('Dos'))
    const bd = path.join(dir, 'paila.db'), lib = new Library(bd, deps.ffprobe)
    try {
      await lib.addRoot(path.join(dir, 'M'), [{ rel: '', kind: 'musica' }]); await lib.scan(); await lib.analyze(real, ffmpeg, 2)
      const ids = ['uno.mp3', 'dos.mp3'].map((r) => idDe(lib, r))
      const medido = (csv: string) => Object.fromEntries(parseCsv(csv).entries.map((e) => [e.title, [e.tengo?.canales ?? null, e.tengo?.parecido ?? null]]))
      const w = new Wanted(lib.db), deLaLista = () => medido(w.export('napia-csv', { que: 'calidad' } as never).text)
      const sola = () => Object.fromEntries(readPailaLibrary([bd])!.map((t) => [t.title, [copiaDe(t).canales, copiaDe(t).parecido]]))
      for (const m of [medido(listaParaMejorar(lib.db, ids)), sola(), deLaLista()]) {
        expect(m.Uno[0]).toBe(1)
        expect(m.Dos[0]).toBe(2)
        expect(m.Dos[1]).toBeLessThan(0.99)
      }
      lib.db.prepare('UPDATE files SET mtime = mtime + 5000 WHERE id = ?').run(ids[1])
      for (const m of [medido(listaParaMejorar(lib.db, ids)), sola()]) expect(m.Dos).toEqual([2, null])
    } finally { lib.close() }
  }, 120_000)
})
