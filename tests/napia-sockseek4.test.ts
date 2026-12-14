// NAPIA con sockseek 4.0 (beta) corriendo de una vez, como la 3.x. Los avisos son los que mandó la beta.7 de verdad en modo
// simulado el 08/12 (--mock-files-dir, sin cuenta ni red): nombran el tema con `query` ("Artista - Título") y su `jobId`, sin
// artista y título sueltos, y el track_state no dice dónde quedó el archivo (se busca en la carpeta de trabajo: `ubicar`).
// Además: la 4.0 no tiene --concurrent-jobs.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { Progress } from '@paila/core/sockseek/progress'
import { Reparto, ubicar } from '@paila/core/sockseek/carpetas'
import { ACCION_VACIA_4, buildArgs } from '@paila/core/sockseek/args'

const ev = (type: string, data: Record<string, unknown>) => JSON.stringify({ type, timestamp: '2026-12-08T19:53:48Z', data })
const A = '01a25738-2736-7e4e-a591-ce327991feb8', D = '01a25738-2736-711e-9caf-4097485fa0af', N = '01a25738-2736-7cb5-b075-270614175957'
const SALIDA = [
  ev('track_list', { total: 3, pending: 3, existing: 0, notFound: 0 }),
  ev('search_start', { jobId: A, query: 'Artista Uno - Tema A' }),
  ev('track_state', { jobId: N, query: 'Nadie - No Existe', lifecycleState: 'Terminal', activityPhase: 'None', terminalOutcome: 'Failed', skipReason: 'None', failureReason: 'NoSearchResults', rawResultCount: 0 }),
  ev('download_start', { jobId: D, query: 'Artista Dos - Tema D', username: 'local', filename: 'Usuario2\\Musica\\Artista Dos - Tema D.mp3', size: 802525, extension: 'mp3' }),
  ev('download_progress', { jobId: D, transferId: 'x', bytesTransferred: 401262, totalBytes: 802525, percent: 50 }),
  ev('download_start', { jobId: A, query: 'Artista Uno - Tema A', username: 'local', filename: 'Usuario1\\Musica\\Artista Uno - Tema A.mp3', size: 802525, extension: 'mp3' }),
  ev('track_state', { jobId: A, query: 'Artista Uno - Tema A', lifecycleState: 'Terminal', activityPhase: 'None', terminalOutcome: 'Succeeded', skipReason: 'None', rawResultCount: 2 }),
  '',
  'Completed: 2 succeeded, 1 failed.',
]

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-ss4-'))
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

describe('sockseek 4.0: los avisos con query y jobId', () => {
  const p = new Progress([{ artist: 'Artista Uno', title: 'Tema A' }, { artist: 'Artista Dos', title: 'Tema D' }, { artist: 'Nadie', title: 'No Existe' }])
  for (const l of SALIDA) p.stdout(l)
  const [a, d, n] = p.tracks

  it('reconoce cada tema por su query y sigue con el jobId (sin sumar temas de más)', () => {
    expect(p.tracks).toHaveLength(3)
    expect(a.state).toBe('bajado')
    expect(n).toMatchObject({ state: 'noEncontrado', motivo: 'NoSearchResults' })
    expect(p.busquedas).toBe(1)
  })

  it('el avance de la bajada va por el jobId; la fuente y el nombre en Soulseek, del download_start', () => {
    expect(d).toMatchObject({ state: 'bajando', percent: 50, fuente: 'local', archivo: 'Usuario2\\Musica\\Artista Dos - Tema D.mp3', format: 'mp3' })
    expect(a.archivo).toBe('Usuario1\\Musica\\Artista Uno - Tema A.mp3')
  })

  it('el resumen del final, que la 4.0 dice en la salida normal', () => { expect(p.summary).toEqual({ ok: 2, failed: 1 }) })

  it('NoMatchingResults (la 4.0; en la 3.x, NoSuitableFileFound) es «lo tienen, pero no en la calidad pedida», no un error', () => {
    const q = new Progress([{ artist: 'El Bordo', title: 'La banda' }])
    q.stdout(ev('track_state', { jobId: '9', query: 'El Bordo - La banda', lifecycleState: 'Terminal', terminalOutcome: 'Failed', failureReason: 'NoMatchingResults' }))
    expect(q.tracks[0]).toMatchObject({ state: 'noEncontrado', motivo: 'NoMatchingResults' })
    expect(q.tracks[0].detail).toMatch(/calidad/)
  })

  it('la vuelta «solo el título» (query sin artista) y el título sin lo de entre paréntesis (--remove-brackets)', () => {
    const q = new Progress([{ artist: 'Cielo Razzo', title: 'Esa brisa' }, { artist: 'Dillom', title: 'Duo (en vivo)' }])
    q.stdout(ev('search_start', { jobId: '1', query: 'Esa brisa' }))
    q.stdout(ev('search_start', { jobId: '2', query: 'Dillom - Duo' }))
    expect(q.tracks).toHaveLength(2)
    expect(q.tracks.map((t) => t.state)).toEqual(['buscando', 'buscando'])
  })
})

describe('sockseek 4.0: dónde quedó lo bajado', () => {
  const trabajo = path.join(tmp, 'trabajo'), lista = path.join(tmp, 'lista')
  const dir = path.join(trabajo, 'lista', 'temas')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'Artista Uno - Tema A.mp3'), 'x')
  fs.writeFileSync(path.join(dir, 'Artista Dos - Tema D.mp3.incomplete'), 'x')

  it('ubicar lo busca en la carpeta de trabajo por el nombre que tenía en Soulseek; lo que está a medio bajar no cuenta', () => {
    expect(ubicar(trabajo, 'Usuario1\\Musica\\Artista Uno - Tema A.mp3')).toBe(path.join(dir, 'Artista Uno - Tema A.mp3'))
    expect(ubicar(trabajo, 'Usuario2\\Musica\\Artista Dos - Tema D.mp3')).toBeNull()
  })

  it('el reparto le pone la ruta a lo bajado sin ruta y lo pasa a la carpeta de la lista', () => {
    const t = { state: 'bajado', path: null as string | null, archivo: 'Usuario1\\Musica\\Artista Uno - Tema A.mp3' }
    new Reparto(trabajo, lista).repartir([t])
    expect(t.path).toBe(path.join(lista, 'Artista Uno - Tema A.mp3'))
    expect(fs.existsSync(t.path!)).toBe(true)
  })
})

describe('sockseek 4.0: los argumentos', () => {
  const base = { csvPath: 'l.txt', outputDir: null, options: { calidad: 'buena' } as never, lista: true, jobs: 10, juntas: 2 }
  it('sin --concurrent-jobs (no existe en la 4.0); la 3.x lo sigue teniendo', () => {
    expect(buildArgs({ ...base, v4: true })).not.toContain('--concurrent-jobs')
    expect(buildArgs(base)).toContain('--concurrent-jobs')
    expect(buildArgs({ ...base, v4: true })).toContain('--concurrent-searches')
  })
  it('la acción vacía al terminar dice scope=file (con scope=track la 4.0 no arranca)', () => {
    const a = buildArgs({ ...base, v4: true, sinAcciones: true })
    expect(a[a.indexOf('--on-complete') + 1]).toBe(ACCION_VACIA_4)
    expect(ACCION_VACIA_4).toMatch(/^when=success scope=file hidden -- \S/)
  })
})
