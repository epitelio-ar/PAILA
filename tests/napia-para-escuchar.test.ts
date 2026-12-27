// Si NAPIA solo encuentra tu tema en otra mezcla (la tuya es mono porque perdió el estéreo, y la buena es la estéreo), lo decide la persona:
// al terminar la lista, la mejor de las apartadas SOLO por eso va a la Bandeja, una por tema, «para mirar» y sin tildar. No cuenta como
// bajado ni como reemplazo, y volver a pedir la lista no la baja otra vez (core/sockseek/para-escuchar.ts). De punta a punta: tu copia medida
// por PAILA, el sockseek de mentira, el análisis de verdad y la Bandeja. Con audio generado, sin red y sin sonido.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { Inbox } from '@paila/core/inbox'
import { InboxFlow } from '@paila/core/inboxflow'
import { Wanted } from '@paila/core/wanted'
import { describeCandidate, type Replacer } from '@paila/core/replace'
import { analyzeFile, analyzePrints } from '@paila/core/analysis/analyze'
import type { AnalysisRunner } from '@paila/core/analysis/pool'
import { DESCARTADOS } from '@paila/core/sockseek/carpetas'
import { armarEnlace } from '@paila/core/sockseek/enlace-armar'
import { finDe } from '@paila/core/sockseek/fines'
import { noSeConsiguio } from '@paila/core/sockseek/orden-tanda'
import { entradaDe, resumir, Tanda } from '@paila/core/sockseek/tanda'
import { LENTITUD } from '@paila/core/sockseek/lentitud'
import { copiaDe, readPailaLibrary } from '@paila/core/sockseek/yatenes'
import type { CopiaTuya, RunStatus } from '@paila/shared/napia'
import { deps, ffmpeg } from './fixtures/napia-lista'
import { bajarContinua } from './fixtures/napia-continua'
import { temaConMezcla } from './fixtures/mezclas'

const real: AnalysisRunner = { full: analyzeFile, prints: analyzePrints }
const LENTA = { ...LENTITUD, cada: 100 }, ATASCO = { espera: 60_000 }
let dir = '', lib: Library, flow: InboxFlow, tuyas: Record<string, CopiaTuya>
const a = (n: string) => path.join(dir, 'audio', n)
const MP3 = (k: number) => ['-b:a', `${k}k`], FLAC = ['-sample_fmt', 's16']
const archivos = (d: string) => (fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f !== DESCARTADOS).sort() : [])

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-escuchar-'))
  const mia = (t: string, nota: number, k = 64) => temaConMezcla(path.join(dir, 'M', `A - ${t}.mp3`), nota, 'mono', MP3(k), t, 'A')
  mia('Uno', 220); mia('Dos', 294); mia('Tres', 196, 320)
  temaConMezcla(a('uno-320.mp3'), 220, 'estereo', MP3(320), 'Uno', 'A'); temaConMezcla(a('uno.flac'), 220, 'estereo', FLAC, 'Uno', 'A')
  temaConMezcla(a('dos.flac'), 294, 'estereo', FLAC, 'Dos', 'A'); temaConMezcla(a('dos-mono.flac'), 294, 'mono', FLAC, 'Dos', 'A')
  temaConMezcla(a('tres.mp3'), 196, 'estereo', MP3(192), 'Tres', 'A')
  const bd = path.join(dir, 'paila.db')
  lib = new Library(bd, deps.ffprobe)
  await lib.addRoot(path.join(dir, 'M'), [{ rel: '', kind: 'musica' }]); await lib.scan(); await lib.analyze(real, ffmpeg, 2)
  tuyas = Object.fromEntries(readPailaLibrary([bd])!.map((t) => [t.title, copiaDe(t)]))
  const wanted = new Wanted(lib.db), raiz = (id: number) => lib.roots().find((r) => r.id === id && r.available)?.path ?? null
  flow = new InboxFlow(lib.db, new Inbox(lib.db, deps.ffprobe, path.join(dir, 'work'), ffmpeg, wanted, raiz), wanted, {} as Replacer, { ffprobe: deps.ffprobe, describe: (f: string) => describeCandidate(real, deps.ffprobe, ffmpeg, f), inRekordbox: () => [] })
}, 240_000)
afterAll(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('lo que solo aparece en otra mezcla', () => {
  it('una por tema, la mejor, llega a la Bandeja para mirar; no es bajado ni reemplazo; y pedir la lista otra vez no la baja de nuevo', async () => {
    const base = path.join(dir, 'lista')
    const bajar = () => bajarContinua(base, 'buena', {
      Uno: [['ana', a('uno-320.mp3')], ['beto', a('uno.flac')]], // las dos son estéreo: queda la mejor
      Dos: [['caro', a('dos.flac')], ['dani', a('dos-mono.flac')]], // después aparece la misma mezcla: esa es la que va
      Tres: [['eva', a('tres.mp3')]], // otra mezcla y además no es mejor que la tuya: eso no es una duda
    }, { lentitud: LENTA, atasco: ATASCO, tuyas })
    const r = await bajar()
    const uno = r.porTitulo('Uno')
    expect(uno).toMatchObject({ state: 'bajado', fuente: 'beto', calidad: { estado: 'paraEscuchar', motivo: 'otraMezcla', mezcla: 'mono-estereo', descartadas: 1 } })
    expect(path.dirname(uno.path!)).toBe(r.carpeta)
    expect(r.porTitulo('Dos').calidad).toMatchObject({ estado: 'reemplazado' })
    expect(r.porTitulo('Tres').calidad).toMatchObject({ estado: 'sinMejor', motivo: 'noEsMejor' })
    expect(archivos(r.carpeta)).toHaveLength(2)
    expect(archivos(path.join(r.carpeta, DESCARTADOS))).toHaveLength(3)

    // las cuentas: aparte, y las mismas en el resumen, el Historial y lo que ve PAILA mientras baja y al terminar
    const resumen = resumir(r.tracks)
    expect(resumen).toMatchObject({ total: 3, bajados: 1, reemplazados: 1, sinMejor: 1, paraEscuchar: 1, sinTerminar: 0 })
    const tanda = new Tanda(), it = tanda.sumar({ name: 'Lista', source: 'x', tracks: [], skipped: [] })
    tanda.empezar(it.id, r.carpeta); tanda.terminar(it.id, { resumen, cortada: false })
    const e = entradaDe(it, r.tracks, new Date().toISOString(), new Date().toISOString())!
    expect(e.llegaron.map((t) => t.title)).toEqual(['Dos'])
    expect(e.faltan.map((t) => t.title)).toEqual(['Tres'])
    expect(e.paraEscuchar).toEqual([{ artist: 'A', title: 'Uno', path: uno.path, detalle: 'Puede ser otra mezcla: el tuyo mide mono y el nuevo, estéreo' }])
    expect(finDe(e)).toMatchObject({ bajados: 1, paraEscuchar: 1, noConseguidos: [] })
    expect(armarEnlace({ running: true, listName: 'Lista', tracks: r.tracks, counts: r.lista.counts(), problem: null, calidad: null } as unknown as RunStatus, { carpeta: null, fin: null, enEspera: 0, falta: null }).bajados).toBe(1)
    expect(noSeConsiguio(uno)).toBe(true) // la misma mezcla no apareció

    // en la Bandeja: para mirar, con el motivo, y nada propuesto para reemplazar ni para apartar
    const b = await flow.evaluate(uno.path!)
    expect(b).toMatchObject({ decision: 'mirar', check: { mezcla: 'mono-estereo' } })
    expect(b.why).toContain('el tuyo mide mono y el nuevo, estéreo')
    expect(flow.plan(r.carpeta)).toMatchObject({ replace: [], reject: [] })
    expect(flow.autoItem(r.carpeta, uno.path!)).toBeNull()

    // la misma lista otra vez: Uno se saltea, y no aparece otra copia
    const antes = [archivos(r.carpeta), fs.statSync(uno.path!).mtimeMs]
    const otra = await bajar()
    expect(otra.porTitulo('Uno')).toMatchObject({ state: 'yaEstaba', path: expect.stringContaining(path.basename(uno.path!)) })
    expect([archivos(r.carpeta), fs.statSync(uno.path!).mtimeMs]).toEqual(antes)
    expect(resumir(otra.tracks)).toMatchObject({ bajados: 0, yaEstaban: 2, paraEscuchar: 0 })
  }, 240_000)

  it('si cortaste la lista no se entrega: falta buscar la misma mezcla', async () => {
    let cortar = false
    const r = await bajarContinua(path.join(dir, 'cortada'), 'buena', { Uno: [['ana', a('uno.flac')], ['beto', a('uno-320.mp3')]] },
      { lentitud: LENTA, atasco: ATASCO, tuyas, demora: () => { cortar = true; return 0 }, frenar: () => cortar })
    expect(r.porTitulo('Uno').calidad!.estado).not.toBe('paraEscuchar')
    expect(archivos(r.carpeta)).toEqual([])
    expect(archivos(path.join(r.carpeta, DESCARTADOS))).toHaveLength(1)
  }, 120_000)
})
