// Las notas de cada elección (core/sockseek/apuntes.ts, 13/12) y la memoria de servicio de punta a punta (fama.ts): lo que lee
// NAPIA de sockseek 3.1.0-napia.5 (download_start con los primeros resultados, download_failed), que nada de lo anotado lleve el
// nombre de un usuario ni de su carpeta, el tope de tamaño, y con el sockseek de mentira: quien no conecta dos veces queda al fondo.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Apuntes, MAX_RESULTADOS, carpetaDe } from '@paila/core/sockseek/apuntes'
import { Progress, falloDe, type EventoIntento } from '@paila/core/sockseek/progress'
import { Fama, esSinConexion } from '@paila/core/sockseek/fama'
import { LENTITUD, escalar } from '@paila/core/sockseek/lentitud'
import type { TrackProgress } from '@paila/shared/napia'
import { hacerAudios } from './fixtures/napia-lista'
import { bajarContinua } from './fixtures/napia-continua'

const ev = (type: string, data: Record<string, unknown>) => JSON.stringify({ type, data })
const leer = (dir: string) => fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(dir, f), 'utf8').trim().split('\n')).map((l) => JSON.parse(l) as Record<string, unknown>)

describe('lo que dice sockseek 3.1.0-napia.5', () => {
  it('download_start con los primeros resultados y download_failed llegan a quien escucha', () => {
    const p = new Progress([{ artist: 'Soda Stereo', title: 'Persiana Americana' }])
    const vistos: EventoIntento[] = []
    p.alEvento = (e) => vistos.push(e)
    const cand = (u: string, size: number) => ({ username: u, filename: `@@x\\Musica\\${u}\\Persiana Americana.flac`, size, extension: 'flac', length: 290, sampleRate: 44100, bitDepth: 16, freeSlot: true, uploadSpeed: 2_000_000, queueLength: 0 })
    p.stdout(ev('download_start', { artist: 'Soda Stereo', title: 'Persiana Americana', username: 'ana', filename: '@@x\\Musica\\ana\\Persiana Americana.flac', size: 35_000_000, extension: 'flac', candidates: [cand('ana', 35_000_000), cand('beto', 30_000_000)] }))
    p.stdout(ev('download_failed', { artist: 'Soda Stereo', title: 'Persiana Americana', username: 'ana', filename: '@@x\\a.flac', attempt: 1, maxAttempts: 1, error: 'Soulseek.ConnectionException', message: 'Failed to establish a direct or indirect transfer connection to ana' }))
    expect(vistos.map((e) => e.tipo)).toEqual(['inicio', 'fallo'])
    const inicio = vistos[0] as Extract<EventoIntento, { tipo: 'inicio' }>
    expect(inicio.candidatos!.map((c) => [c.usuario, c.anuncio.peso, c.anuncio.duracion])).toEqual([['ana', 35_000_000, 290], ['beto', 30_000_000, 290]])
    expect(esSinConexion(vistos[1], false)).toBe(true)
    // un sockseek más viejo: sin resultados, igual avisa
    const q = new Progress([{ artist: 'A', title: 'T' }]); const v2: EventoIntento[] = []; q.alEvento = (e) => v2.push(e)
    q.stdout(ev('download_start', { artist: 'A', title: 'T', username: 'zoe', filename: 'x\\T.mp3', size: 1000 }))
    expect((v2[0] as Extract<EventoIntento, { tipo: 'inicio' }>).candidatos).toBeNull()
  })

  it('qué cuenta como «no se pudo conectar»: ni un rechazo, ni un corte con el servidor', () => {
    expect(falloDe('Soulseek.ConnectionException', 'Failed to establish a direct or indirect transfer connection to x')).toBe('sinConexion')
    expect(falloDe('System.TimeoutException', 'Operation timed out')).toBe('sinConexion')
    expect(falloDe('Soulseek.TransferRejectedException', 'Transfer rejected: Queue full')).toBe('rechazo')
    expect(falloDe('Soulseek.TransferRejectedException', 'File not shared.')).toBe('rechazo')
    expect(falloDe('System.IO.IOException', 'disk full')).toBe('otro')
    const t = { artist: 'A', title: 'T', state: 'bajando', percent: 0, detail: null, path: null, format: null } as TrackProgress
    const fallo = (o: Partial<Extract<EventoIntento, { tipo: 'fallo' }>> = {}): EventoIntento => ({ tipo: 'fallo', tema: t, usuario: 'ana', archivo: 'x', error: 'Soulseek.ConnectionException', mensaje: 'Failed to establish', intento: 1, maxIntentos: 1, ...o })
    expect(esSinConexion(fallo(), false)).toBe(true)
    expect(esSinConexion(fallo(), true)).toBe(false) // había un problema con el servidor
    expect(esSinConexion(fallo({ intento: 1, maxIntentos: 3 }), false)).toBe(false) // sockseek reintenta: se cortó el servidor
    expect(esSinConexion(fallo({ error: 'Soulseek.TransferRejectedException', mensaje: 'Queue full' }), false)).toBe(false)
  })
})

describe('las notas de cada elección', () => {
  let dir: string
  beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-apuntes-')) })
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('anota la búsqueda, cada intento y la calidad, sin el nombre de nadie', () => {
    const carpeta = path.join(dir, 'uno')
    let puerto: 'abierto' | 'cerrado' | null = 'cerrado'
    const ap = new Apuntes({ carpeta, contexto: () => ({ puerto, servidor: null }), ahora: () => new Date('2026-12-13T21:00:00Z') })
    const p = new Progress([{ artist: 'Soda Stereo', title: 'Persiana Americana' }])
    p.alEvento = ap.escuchar('Mi lista', () => 291)
    const cand = (u: string, size: number, dirU = `@@${u}\\Música\\Soda Stereo\\Signos`) => ({ username: u, filename: `${dirU}\\03 - Persiana Americana.flac`, size, extension: 'flac', length: 290, freeSlot: true, uploadSpeed: 2_000_000, queueLength: 0 })
    const cands = [cand('anita_secreta', 35_000_000), cand('beto_secreto', 30_000_000), cand('beto_secreto', 9_000_000, '@@beto_secreto\\Música\\Soda Stereo\\Signos'), ...Array.from({ length: 25 }, (_, i) => cand(`u${i}`, 20_000_000))]
    p.stdout(ev('download_start', { artist: 'Soda Stereo', title: 'Persiana Americana', username: 'anita_secreta', filename: cands[0].filename, size: 35_000_000, extension: 'flac', candidates: cands }))
    p.stdout(ev('download_failed', { artist: 'Soda Stereo', title: 'Persiana Americana', username: 'anita_secreta', filename: cands[0].filename, attempt: 1, maxAttempts: 1, error: 'Soulseek.ConnectionException', message: 'Failed to establish a direct or indirect transfer connection to anita_secreta' }))
    puerto = 'abierto'
    p.stdout(ev('download_start', { artist: 'Soda Stereo', title: 'Persiana Americana', username: 'beto_secreto', filename: cands[1].filename, size: 30_000_000, extension: 'flac', candidates: cands }))
    p.stdout(ev('track_state', { artist: 'Soda Stereo', title: 'Persiana Americana', terminalOutcome: 'Succeeded', downloadPath: 'C:/x/03.flac', extension: 'flac' }))
    const t = p.tracks[0]
    ap.calidad(t, 'beto_secreto', { tipo: 'buena', bytes: 30_000_000, ms: 10_000 })

    const filas = leer(carpeta)
    const texto = JSON.stringify(filas)
    for (const nombre of ['anita_secreta', 'beto_secreto', 'Signos', 'Música', 'Mi lista']) expect(texto).not.toContain(nombre)
    expect(filas.map((f) => f.ev)).toEqual(['busqueda', 'inicio', 'intento', 'inicio', 'intento', 'calidad'])
    const [busqueda, , fallo, , bajado, calidad] = filas
    // la búsqueda una sola vez (no se repite en el segundo intento), con 20 resultados, sus datos y cuántos hay en esa carpeta
    expect(busqueda.tema).toBe('Soda Stereo - Persiana Americana')
    expect(busqueda.pedida).toBe(291)
    const res = busqueda.resultados as Record<string, unknown>[]
    expect(res).toHaveLength(MAX_RESULTADOS)
    expect(res[0]).toMatchObject({ ext: 'flac', peso: 35_000_000, dur: 290, libre: true, vel: 2_000_000, titulo: true, enCarpeta: 1 })
    expect(res[1].u).toBe(res[2].u) // el mismo usuario: el mismo código
    expect(res[1].c).toBe(res[2].c) // y la misma carpeta
    expect(res[1].enCarpeta).toBe(2)
    expect(res[0].u).not.toBe(res[1].u)
    expect(String(res[0].u)).toMatch(/^[0-9a-f]{12}$/)
    // cada intento: el puesto, cómo terminó y el puerto en ese momento
    expect(fallo).toMatchObject({ ev: 'intento', puesto: 0, res: 'sinConexion', servidorCortado: false, puerto: 'cerrado' })
    expect(bajado).toMatchObject({ ev: 'intento', puesto: 1, res: 'bajado', bytes: 30_000_000, puerto: 'abierto' })
    expect(calidad).toMatchObject({ ev: 'calidad', entrega: 'buena', u: res[1].u })
  })

  it('la calidad se anota con la nota que se le pasa (la de esta revisión), no con la que tenía el tema', () => {
    const carpeta = path.join(dir, 'nota')
    const ap = new Apuntes({ carpeta, contexto: () => ({ puerto: null, servidor: null }) })
    const t = { artist: 'Charly García', title: 'Demoliendo Hoteles', state: 'bajado', percent: 100, detail: null, calidad: { estado: 'otraFuente', nota: 'F', es: null, motivo: 'sinPerdidaFalso', descartadas: 1, intentos: 1, tuya: null } } as TrackProgress
    ap.calidad(t, 'beto_secreto', { tipo: 'buena' }, 'B')
    ap.calidad(t, 'beto_secreto', { tipo: 'lenta' }, null)
    ap.calidad(t, 'beto_secreto', { tipo: 'buena' }) // sin el dato: la del tema, como antes
    expect(leer(carpeta).map((f) => [f.entrega, f.nota])).toEqual([['buena', 'B'], ['lenta', null], ['buena', 'F']])
  })

  it('el mismo usuario da el mismo código en esta compu (la sal se guarda), y otro en otra compu', () => {
    const a = new Apuntes({ carpeta: path.join(dir, 'sal') }), b = new Apuntes({ carpeta: path.join(dir, 'sal') })
    expect(a.codigo('ana')).toBe(b.codigo('ana'))
    expect(new Apuntes({ carpeta: path.join(dir, 'otra-compu') }).codigo('ana')).not.toBe(a.codigo('ana'))
    expect(carpetaDe('@@x\\Música\\A\\01.flac')).toBe('@@x\\Música\\A')
  })

  it('con tope: lo de más de 90 días se borra, y si todo pasa del tope, lo más viejo primero (nunca hoy)', () => {
    const carpeta = path.join(dir, 'tope')
    fs.mkdirSync(carpeta, { recursive: true })
    for (const d of ['2026-08-01', '2026-12-01', '2026-12-10', '2026-12-12']) fs.writeFileSync(path.join(carpeta, `${d}.jsonl`), 'x'.repeat(400) + '\n')
    fs.writeFileSync(path.join(carpeta, 'otra-cosa.txt'), 'no se toca')
    const ap = new Apuntes({ carpeta, sal: 'fija', maxBytes: 1000, ahora: () => new Date('2026-12-13T10:00:00Z') })
    ap.limpiar()
    expect(fs.readdirSync(carpeta).sort()).toEqual(['2026-12-10.jsonl', '2026-12-12.jsonl', 'otra-cosa.txt'])
    // el día de hoy lleno: no se anota más hasta mañana
    fs.writeFileSync(path.join(carpeta, '2026-12-13.jsonl'), 'x'.repeat(2000) + '\n')
    const p = new Progress([{ artist: 'A', title: 'T' }])
    p.alEvento = ap.escuchar('L')
    p.stdout(ev('download_start', { artist: 'A', title: 'T', username: 'zoe', filename: 'x\\T.mp3', size: 1000 }))
    expect(fs.readFileSync(path.join(carpeta, '2026-12-13.jsonl'), 'utf8')).not.toContain('inicio')
  })
})

describe('de punta a punta con el sockseek de mentira: quien no conecta', () => {
  let dir: string
  let a: (n: string) => string
  const lentitud = escalar(LENTITUD, 0.02), atasco = { espera: 1500 }
  beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-noconecta-')); a = hacerAudios(dir) }, 120_000)
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('no conectó dos veces y nunca dio nada: en la lista siguiente ya no se le prueba primero (sin perder ningún tema)', async () => {
    const fama = new Fama()
    const eventos: EventoIntento[] = []
    // muda no conecta nunca; zoe sí. Primera lista: dos temas, los dos prueban primero con muda
    const uno = await bajarContinua(path.join(dir, 'uno'), 'buena', {
      Uno: [['muda', a('m320.mp3'), 'noConecta'], ['zoe', a('m320.mp3')]],
      Dos: [['muda', a('m320.mp3'), 'noConecta'], ['zoe', a('m320.mp3')]],
    }, { jobs: 1, lentitud, atasco, fama, alEvento: (e) => eventos.push(e) })
    expect(uno.tracks.map((t) => [t.title, t.state, t.fuente])).toEqual([['Uno', 'bajado', 'zoe'], ['Dos', 'bajado', 'zoe']])
    expect(eventos.filter((e) => e.tipo === 'fallo').length).toBe(2)
    expect(fama.clase('muda')).toBe('dudoso')
    expect(fs.readFileSync(path.join(dir, 'uno', 'notas.txt'), 'utf8')).toContain('-muda')
    // segunda lista: muda va al fondo, se baja de zoe sin un solo intento fallido
    eventos.length = 0
    const dos = await bajarContinua(path.join(dir, 'dos'), 'buena', { Tres: [['muda', a('m320.mp3'), 'noConecta'], ['zoe', a('m320.mp3')]] }, { jobs: 1, lentitud, atasco, fama, alEvento: (e) => eventos.push(e) })
    expect(dos.porTitulo('Tres')).toMatchObject({ state: 'bajado', fuente: 'zoe' })
    expect(eventos.filter((e) => e.tipo === 'fallo')).toHaveLength(0)
    // y si es el único que lo tiene, se le prueba igual (al fondo no es vetado)
    const tres = await bajarContinua(path.join(dir, 'tres'), 'buena', { Cuatro: [['muda', a('m320.mp3'), 'noConecta']] }, { jobs: 1, lentitud, atasco, fama })
    expect(tres.porTitulo('Cuatro').state).toBe('fallo')
  }, 120_000)
})
