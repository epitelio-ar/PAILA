// Volumen parejo, Recortar silencios y «Llevar a Serato» apretados de verdad: los pedidos de la app (electron/ipc/*.ts) sobre
// archivos de audio inventados, mirando la barra con las mismas cuentas que usan las pantallas. Lo que la persona pide ahí tiene
// que quedar en «Para aplicar» y seguir ahí después de pasar por Ordenar (E206). tests/barra-elegido.test.ts controla lo mismo
// leyendo el código; esta prueba lo corre: si un pedido anota como elegido una lista vacía, o anota antes de sumar, falla acá.
// Al final, lo de Serato y un BPM imposible en el mismo tema, con los pedidos de verdad: Ordenar aplica primero y la barra después.
// Salió de la revisión de E206 (24/12).
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { analyzeFile, analyzePrints } from '@paila/core/analysis/analyze'
import type { AnalysisRunner } from '@paila/core/analysis/pool'
import { Jobs } from '@paila/core/jobs'
import { guardarAjuste, leerAjuste } from '@paila/core/datos/ajustes'
import { readDjTag } from '@paila/core/djtag'
import { readSeratoTag } from '@paila/core/seratotag'
import { writeTags } from '@paila/core/tagio'
import { DEFAULT_PROFILE, rulesOf } from '@paila/shared/tidy-profiles'
import type { PendingChange, RevisionOrdenar, Visto } from '@paila/shared/types'
import type { Ctx } from '../apps/paila/electron/context'
import { loQueAplicaLaBarra, vistosDe } from '../apps/paila/ui/src/aplicarOpciones'
import { vistosDeOrdenar } from '../apps/paila/ui/src/ordenarAplicar'

const h = vi.hoisted(() => ({ pedidos: new Map<string, (...a: unknown[]) => unknown>(), datos: '' }))
vi.mock('electron', () => ({ app: { getPath: () => h.datos, getVersion: () => '0', once: () => {}, on: () => {}, isPackaged: false }, BrowserWindow: { getAllWindows: () => [] }, Notification: { isSupported: () => false }, dialog: {}, shell: {}, ipcMain: { handle: () => {} }, nativeImage: { createFromBuffer: () => ({ resize: () => ({ toDataURL: () => '' }), getSize: () => ({ width: 1, height: 1 }) }) } }))
vi.mock('../apps/paila/electron/pedidos', () => ({ pedido: (n: string, f: (...a: unknown[]) => unknown) => { h.pedidos.set(n, f) } }))
vi.mock('../apps/paila/electron/chequeo', () => ({ avisarClaves: () => {} }))

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const ffprobe = findFfprobe()!
const real: AnalysisRunner = { full: analyzeFile, prints: analyzePrints }

let dir: string, lib: Library
const M = (rel: string) => path.join(dir, 'M', ...rel.split('/'))
/** Un pedido de la interfaz, como lo recibe el proceso principal. */
const pedir = <T,>(n: string, ...a: unknown[]) => { const f = h.pedidos.get(n); if (!f) throw new Error(`no hay pedido ${n}`); return Promise.resolve(f(null, ...a)) as Promise<T> }
const id = (nombre: string) => (lib.db.prepare('SELECT id FROM files WHERE rel_path LIKE ?').get(`%${nombre}`) as { id: number }).id
const meta = (m: Record<string, string>) => Object.entries(m).flatMap(([k, v]) => ['-metadata', `${k}=${v}`])

function tono(rel: string, m: Record<string, string>, freq: number, vol: number) {
  fs.mkdirSync(path.dirname(M(rel)), { recursive: true })
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=3`, '-af', `volume=${vol}`, '-c:a', 'libmp3lame', '-b:a', '128k', ...meta(m), M(rel)])
}
/** Tres segundos de silencio, doce de sonido y nueve de silencio: lo que deja un video bajado. */
function conSilencio(rel: string, m: Record<string, string>) {
  fs.mkdirSync(path.dirname(M(rel)), { recursive: true })
  const src = ['anullsrc=r=44100:cl=stereo:d=3', 'sine=frequency=440:sample_rate=44100:duration=12', 'anullsrc=r=44100:cl=stereo:d=9']
  const graph = src.map((_, i) => `[${i}:a]aformat=sample_fmts=fltp:channel_layouts=stereo[p${i}]`).join(';') + ';[p0][p1][p2]concat=n=3:v=0:a=1[o]'
  execFileSync(ffmpeg, ['-v', 'error', '-y', ...src.flatMap((s) => ['-f', 'lavfi', '-i', s]), '-filter_complex', graph, '-map', '[o]', '-c:a', 'libmp3lame', '-b:a', '192k', ...meta(m), M(rel)])
}

/** La barra de arriba y lo que propone Ordenar, de la lista que devuelve la app: «dato:archivo». */
async function seVe() {
  const l = await pedir<PendingChange[]>('changes:list')
  const que = (ps: PendingChange[]) => ps.map((p) => `${p.field}:${path.posix.basename(p.rel)}`).sort()
  return { lista: l, barra: que(loQueAplicaLaBarra(l)), propone: que(l.filter((p) => p.sola && !p.error)) }
}
const aplicar = (vistos: Visto[]) => pedir<{ applied: number; failed: { rel: string; error: string }[] }>('changes:apply', vistos)

beforeAll(async () => {
  dir = h.datos = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-barra-pedidos-'))
  vi.spyOn(os, 'homedir').mockReturnValue(path.join(dir, 'casa'))
  fs.mkdirSync(path.join(dir, 'casa', 'Music'), { recursive: true })
  // un disco de tres temas con volúmenes distintos (Volumen parejo); el primero, con un BPM imposible en el tag
  tono('Banda/Disco/01 - Uno.mp3', { artist: 'Banda', album: 'Disco', title: 'Uno', track: '1', date: '2001' }, 300, 0.1)
  tono('Banda/Disco/02 - Dos.mp3', { artist: 'Banda', album: 'Disco', title: 'Dos', track: '2', date: '2001' }, 400, 0.9)
  tono('Banda/Disco/03 - Tres.mp3', { artist: 'Banda', album: 'Disco', title: 'Tres', track: '3', date: '2001' }, 500, 0.4)
  writeTags(M('Banda/Disco/01 - Uno.mp3'), { bpm: '0' })
  conSilencio('Bajados/Zutano - Video.mp3', { artist: 'Zutano', title: 'Video' })
  lib = new Library(path.join(dir, 'paila.db'), ffprobe)
  await lib.addRoot(path.join(dir, 'M'), [{ rel: '', kind: 'musica' }])
  await lib.scan()
  await lib.analyze(real, ffmpeg, 2)
  guardarAjuste(lib.db, 'tidy.reglas', JSON.stringify(rulesOf(DEFAULT_PROFILE)))
  // la grilla del primero, para que «Llevar a Serato» tenga qué escribir
  const uno = id('01 - Uno.mp3')
  lib.db.prepare("INSERT INTO dj_grid (file_id, method, bpm, segments, error_ms, variable, bar_energy, src_size, made_at) VALUES (?, 'degara', 120, ?, NULL, 0, NULL, (SELECT size FROM files WHERE id = ?), '2026-12-24')").run(uno, JSON.stringify([{ start: 0.1, bpm: 120, beats: 4 }]), uno)

  const { createServices } = await import('../apps/paila/electron/context')
  const services = createServices({ lib, ffprobe, ffmpeg, userData: dir, version: '0' })
  const c = { ...services, lib, userData: dir, ffprobe, ffmpeg, jobs: new Jobs(() => {}), win: () => null, send: () => {}, withPaused: async (fn: () => unknown) => fn(),
    setting: (k: string) => leerAjuste(lib.db, k), setSetting: (k: string, v: string) => guardarAjuste(lib.db, k, v), candidates: new Map(), urlCandidato: () => '' } as unknown as Ctx
  for (const [archivo, registrar] of [['tags', 'registerTags'], ['albums', 'registerAlbums'], ['recortar', 'registerRecortar'], ['llevar', 'registerLlevar']] as const) {
    ((await import(`../apps/paila/electron/ipc/${archivo}.ts`)) as Record<string, (c: Ctx) => void>)[registrar](c)
  }
}, 600_000)
afterAll(() => { vi.restoreAllMocks(); lib?.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('lo que la persona pide en su pantalla queda en «Para aplicar»', () => {
  it('Volumen parejo: los tres temas del disco y el suelto', async () => {
    await pedir('gain:plan')
    expect(await pedir<number>('gain:stage', false)).toBe(4)
    expect(await seVe()).toMatchObject({ barra: ['replaygain:01 - Uno.mp3', 'replaygain:02 - Dos.mp3', 'replaygain:03 - Tres.mp3', 'replaygain:Zutano - Video.mp3'], propone: [] })
  }, 120_000)

  it('Recortar silencios: el tema elegido', async () => {
    const plan = await pedir<{ items: { fileId: number }[] }>('recortar:buscar')
    expect(plan.items.map((i) => i.fileId)).toEqual([id('Zutano - Video.mp3')])
    await pedir('recortar:pasar', plan.items.map((i) => i.fileId))
    const v = await seVe()
    expect(v.barra.filter((x) => x.startsWith('trim:'))).toEqual(['trim:Zutano - Video.mp3'])
    expect(v.propone).toEqual([])
  }, 120_000)

  it('Llevar a Serato, dentro de los archivos: las marcas', async () => {
    const r = await pedir<{ staged?: number }>('dj:export', 'serato', 'todo', [], { intoFiles: true, grid: true, suggestedCues: false, pailaWhenMoving: false })
    expect(r.staged).toBe(1)
    const v = await seVe()
    expect(v.barra.filter((x) => x.startsWith('serato:'))).toEqual(['serato:01 - Uno.mp3'])
    expect(v.propone).toEqual([])
  }, 120_000)

  it('y pasar por «Nombres y tags → Analizar» y por Ordenar no la mueve: el BPM imposible queda del lado de Ordenar', async () => {
    const antes = (await seVe()).barra
    expect(antes).toHaveLength(6) // cuatro de volumen, un recorte y las marcas de Serato
    await pedir('tidy:analyze')
    expect((await seVe()).barra).toEqual(antes)
    const rev = await pedir<RevisionOrdenar>('ordenar:armar')
    const v = await seVe()
    expect(v.barra).toEqual(antes)
    expect(v.propone).toContain('bpm:01 - Uno.mp3')
    expect(Object.values(rev.grupos).flat().filter((f) => f.campo === 'bpm').map((f) => [f.antes, f.despues, f.on, !!f.aMano])).toEqual([['0', null, true, false]])
  }, 120_000)
})

describe('lo de Serato elegido y el BPM imposible del mismo tema, en dos Aplicar', () => {
  it('Ordenar borra el BPM y después la barra escribe las marcas: el «0» no vuelve al archivo', async () => {
    const uno = id('01 - Uno.mp3'), archivo = lib.trackPath(uno)!
    expect(readDjTag(archivo).bpm).toBe('0')
    const rev = await pedir<RevisionOrdenar>('ordenar:leer')
    const r1 = await aplicar(vistosDeOrdenar(rev).filter((v) => v.fileId === uno && rev.grupos.nom.some((f) => f.id === v.id && f.campo === 'bpm')))
    expect([r1.applied, r1.failed]).toEqual([1, []])
    expect(readDjTag(archivo).bpm).toBeNull()
    const marcas = loQueAplicaLaBarra((await seVe()).lista).filter((p) => p.fileId === uno && p.field === 'serato')
    const r2 = await aplicar(vistosDe(marcas))
    expect([r2.applied, r2.failed]).toEqual([1, []])
    expect(readDjTag(archivo).bpm).toBeNull() // antes: «0» otra vez
    const escrito = JSON.parse(readSeratoTag(archivo)!) as { m2?: string; bg?: string; bpm?: string }
    expect([!!escrito.m2 || !!escrito.bg, escrito.bpm]).toEqual([true, undefined])
  }, 120_000)
})
