// NAPIA 1.1.6 (el autor, 15/12, probando la 1.1.5): las causas de lo que anotó, sin reloj ni Soulseek.
// (1) La lista de mejorar calidad de PAILA no se toma como discos enteros (cada tema viene a reemplazar una copia tuya).
// (2) La carpeta entera no se clava: si nadie empieza a mandarla en un rato, se deja; después de dos discos sin suerte, el resto
//     va directo tema por tema.
// (3) Los discos de Deezer de más de 25 temas llegan enteros (Buscar y «Un disco»).
// (4) Una lista que sigue a otra no espera el cupo de búsquedas si sockseek lo cuenta él mismo (--search-ledger).
// (5) La X: sacar de la lista un tema que todavía no empezó a bajar (servidor-temas.ts, continua.ts `sacar`, Temas.tsx).
// (6) Un tema clavado en la cola de alguien prueba otra copia, sin cortar la lista (cola.ts).
// (7) El registro del flujo de cada lista y su resumen (registro-flujo.ts, flujo-resumen.ts).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { bajarCarpetaEntera, bajarCarpetasDeLista, discosDeLista, type CarpetaDeps } from '@paila/core/sockseek/disco-correr'
import { temasDe, type Pedir } from '@paila/core/sockseek/disco'
import { discoDeezer } from '@paila/core/buscar'
import type { EdicionDisco, NapiaList } from '@paila/shared/napia'
import { LIMITE, Presupuesto } from '@paila/core/sockseek/presupuesto'
import { LENTITUD, escalar } from '@paila/core/sockseek/lentitud'
import { buildArgs } from '@paila/core/sockseek/args'
import { aceptaVentana } from '@paila/core/sockseek/config'
import { bajarContinua } from './fixtures/napia-continua'
import { normal, trabajoDeTema } from '@paila/core/sockseek/servidor-temas'
import { resumir } from '@paila/core/sockseek/tanda'
import { ListaContinua } from '@paila/core/sockseek/continua'
import type { TrackProgress } from '@paila/shared/napia'
import { VigiaCola } from '@paila/core/sockseek/cola'
import { MAX_ARCHIVOS, RegistroFlujo, pasoDeAviso } from '@paila/core/sockseek/registro-flujo'
import { resumirFlujo } from '@paila/core/sockseek/flujo-resumen'

const tema = (artist: string, title: string, album: string, reemplaza = false) => ({ artist, title, album, duration: null, ...(reemplaza ? { reemplaza: { id: 1, nota: 'F', que: 'MP3 128' } as never } : {}) })

describe('la lista de mejorar calidad no es un disco entero', () => {
  it('los temas que vienen a reemplazar una copia tuya no arman discos; los demás sí', () => {
    const mejorar = [1, 2, 3, 4].map((n) => tema('Led Zeppelin', `Tema ${n}`, 'IV', true))
    expect(discosDeLista(mejorar, 3)).toEqual([])
    const comun = [1, 2, 3].map((n) => tema('Led Zeppelin', `Tema ${n}`, 'IV'))
    expect(discosDeLista([...mejorar, ...comun], 3).map((g) => g.temas.length)).toEqual([3])
  })
})

/** Un sockseek que nunca empieza a mandar nada (la cola de quien tiene el disco): solo termina si lo cortan. */
function colgado(veces: { n: number }): CarpetaDeps['correr'] {
  return (_csv, _trabajo, _indice, avance) => {
    veces.n++
    let cortar = () => {}
    const done = new Promise<{ cancelled: boolean }>((res) => { cortar = () => res({ cancelled: true }) })
    // encontró a quien lo tiene, pero está en su cola
    avance?.({ tracks: [{ artist: 'X', title: '', state: 'bajando', percent: 0, detail: null, path: null, format: null, fuente: 'alguien', anuncio: { libre: false, cola: 21747 } } as never], problem: null })
    return { done, cancel: async () => cortar() }
  }
}

describe('la carpeta entera no se clava', () => {
  const datos = () => fs.mkdtempSync(path.join(os.tmpdir(), 'napia-116-'))
  it('si en el tiempo de espera nadie empezó a mandarla, se deja (sin probar con otros nombres) y la lista sigue', async () => {
    const d = datos(), veces = { n: 0 }
    const list: NapiaList = { name: 'Plan B - Love and Sex', source: 'Deezer', skipped: [], tracks: [{ artist: 'Plan B', title: 'Candy', album: 'Love and Sex', duration: null }],
      disco: { artista: 'Alma fuerte', titulo: 'Love and Sex', edicion: { fuente: 'deezer', id: '1', artista: 'Plan B', titulo: 'Love and Sex', anio: null, pais: null, formato: 'Digital', temas: 1, tipo: 'album' } } }
    const antes = Date.now()
    const r = await bajarCarpetaEntera(list, { datos: d, carpeta: path.join(d, 'salida'), correr: colgado(veces), esperaMs: 50 })
    expect(Date.now() - antes).toBeLessThan(5000)
    expect(r.llegaron).toBe(0)
    expect(veces.n).toBe(1) // «Alma fuerte» tiene otro nombre («Almafuerte»), pero la encontró: otro nombre es la misma cola
    fs.rmSync(d, { recursive: true, force: true })
  })
  it('en una lista común, después de dos discos seguidos sin que llegue nada, el resto va tema por tema', async () => {
    const d = datos(), veces = { n: 0 }
    const discos = discosDeLista(['A', 'B', 'C', 'D'].flatMap((disco) => [1, 2, 3].map((n) => tema(`Banda ${disco}`, `Tema ${n}`, `Disco ${disco}`))), 3)
    expect(discos).toHaveLength(4)
    const list: NapiaList = { name: 'Mi lista', source: 'Archivo', skipped: [], tracks: [] }
    await bajarCarpetasDeLista(list, discos, { datos: d, carpeta: path.join(d, 'salida'), correr: colgado(veces), esperaMs: 30 })
    expect(veces.n).toBe(2)
    fs.rmSync(d, { recursive: true, force: true })
  })
})

describe('los discos de Deezer de más de 25 temas llegan enteros', () => {
  const temas = (desde: number, hasta: number) => Array.from({ length: hasta - desde }, (_, i) => ({ id: desde + i, title: `Tema ${desde + i + 1}`, duration: 180, artist: { name: 'Ca7riel & Paco Amoroso' } }))
  const respuesta = (url: string): unknown => {
    if (/\/album\/30\/tracks\?index=25/.test(url)) return { data: temas(25, 30) }
    if (/\/album\/30(\?|$)/.test(url)) return { id: 30, title: 'Disco de 30', nb_tracks: 30, artist: { name: 'Ca7riel & Paco Amoroso' }, tracks: { data: temas(0, 25) } }
    throw new Error(`sin internet: ${url}`)
  }
  it('«Un disco»: la lista oficial de Deezer tiene los 30', async () => {
    const pedir: Pedir = async (url) => respuesta(url)
    const ts = await temasDe({ fuente: 'deezer', id: '30', artista: 'Ca7riel & Paco Amoroso' } as EdicionDisco, pedir)
    expect(ts).toHaveLength(30)
    expect(ts[29]).toMatchObject({ n: 30, title: 'Tema 30' })
  })
  it('Buscar: el disco de un resultado o de un link tiene los 30', async () => {
    const l = await discoDeezer('30', (async (url: string) => respuesta(url)) as never)
    expect(l.temas).toHaveLength(30)
  })
})

describe('listas seguidas sin esperar el cupo (sockseek 3.1.0-napia.11)', () => {
  // la lista anterior acaba de hacer sus 34 búsquedas: hasta la 1.1.5, NAPIA esperaba que salieran de la ventana (hasta 220 s)
  const lleno = () => { const p = new Presupuesto(LIMITE); p.anotar(Date.now(), LIMITE.busquedas); return p }
  const o = { lentitud: escalar(LENTITUD, 0.02), atasco: { espera: 1500 }, pausa: 50 }

  it('con el registro de sockseek arranca ya, con el cupo entero (sockseek espera lo justo si hace falta)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-ventana-'))
    try {
      const t0 = Date.now()
      const r = await bajarContinua(dir, 'buena', { Uno: [], Dos: [] }, { ...o, presupuesto: lleno(), ventanaPropia: true })
      expect(Date.now() - t0).toBeLessThan(15_000)
      expect(r.corridas.length).toBeGreaterThan(0)
      expect(r.corridas[0][r.corridas[0].indexOf('--searches-per-time') + 1]).toBe('34')
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  }, 30_000)

  it('sin el registro (un sockseek más viejo), sigue esperando el cupo como antes', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-ventana-'))
    let corto = false
    try {
      const t0 = Date.now()
      // se corta a los 2 s: si no hubiera esperado, ya habría arrancado la corrida
      const r = await bajarContinua(dir, 'buena', { Uno: [], Dos: [] }, { ...o, presupuesto: lleno(), frenar: () => (corto ||= Date.now() - t0 > 2000) })
      expect(r.corridas).toHaveLength(0)
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  }, 30_000)

  it('el registro va en los argumentos solo con un sockseek que lo entiende', () => {
    expect(aceptaVentana('3.1.0-napia.11')).toBe(true)
    expect(aceptaVentana('3.1.0-napia.10')).toBe(false)
    expect(aceptaVentana('3.1.0')).toBe(false)
    const a = buildArgs({ csvPath: 'x.csv', outputDir: null, options: { calidad: 'buena' } as never, ventana: 'C:/datos/busquedas-soulseek.txt' })
    expect(a.join(' ')).toContain('--search-ledger C:/datos/busquedas-soulseek.txt')
    expect(buildArgs({ csvPath: 'x.csv', outputDir: null, options: { calidad: 'buena' } as never })).not.toContain('--search-ledger')
  })
})

describe('la X: sacar de la lista un tema que todavía no bajó', () => {
  it('encuentra el trabajo del tema como lo nombra sockseek (sin tildes, sin «feat.», sin lo de entre paréntesis)', () => {
    const jobs = [
      { jobId: 'a', kind: 'song', lifecycleState: 'Pending', queryText: 'Ariana Grande - Borderline' },
      { jobId: 'b', kind: 'song', lifecycleState: 'Pending', queryText: 'Los Redondos - Ji Ji Ji' },
      { jobId: 'c', kind: 'song', lifecycleState: 'Terminal', queryText: 'Los Redondos - Juguetes Perdidos' },
      { jobId: 'd', kind: 'job-list', lifecycleState: 'Running', queryText: 'Los Redondos - Ji Ji Ji' },
    ]
    expect(normal('Ariana Grande feat. Missy Elliott - Borderline (Remastered)')).toBe('ariana grande - borderline')
    expect(trabajoDeTema(jobs, 'Ariana Grande feat. Missy Elliott', 'Borderline')?.jobId).toBe('a')
    expect(trabajoDeTema(jobs, 'Los Redondos', 'Jí Jí Jí')?.jobId).toBe('b')
    expect(trabajoDeTema(jobs, 'Los Redondos', 'Juguetes Perdidos')).toBeNull() // ya terminó
    expect(trabajoDeTema(jobs, 'Charly García', 'Demoliendo Hoteles')).toBeNull()
  })

  it('lo sacado no cuenta como sin terminar', () => {
    const t = (state: TrackProgress['state'], sacado = false) => ({ state, calidad: null, sacado })
    expect(resumir([t('bajado'), t('espera'), t('cancelado', true)])).toMatchObject({ total: 2, bajados: 1, sinTerminar: 1 })
  })

  it('sacar un tema que espera la próxima corrida: no entra más; uno ya bajado no se saca', async () => {
    const rows = ['Uno', 'Dos', 'Tres'].map((title) => ({ artist: 'Prueba', title, album: null, duration: null }))
    const corridas: string[][] = []
    const lista = new ListaContinua({
      rows, indice: path.join(os.tmpdir(), 'napia-x-indice.csv'), control: { ver() {}, vacio: async () => {}, reintentos: () => [], terminar() {}, reabrir() {}, cerrarReintentos() {}, retomar() {}, cerrarApartadas: async () => {}, vetadosDe: () => [] } as never,
      frenar: () => false, lentitud: escalar(LENTITUD, 0.02), atasco: { espera: 60_000 }, ventanaPropia: true,
      correr: (c) => {
        corridas.push(c.tracks.map((x) => x.title))
        for (const x of c.tracks) Object.assign(x, { state: 'bajado', percent: 100 })
        return { progress: { tracks: c.tracks, log: [] }, done: Promise.resolve({ exitCode: 0, cancelled: false }), porTema: true, tema: async () => true } as never
      },
    })
    const [uno, dos] = lista.tracks
    expect(await lista.sacar(dos)).toBe(true)
    expect(dos).toMatchObject({ sacado: true, state: 'cancelado' })
    await lista.bajar()
    expect(corridas).toEqual([['Uno', 'Tres']])
    expect(await lista.sacar(uno)).toBe(false) // ya llegó
  })
})

describe('la cola de alguien no clava un tema', () => {
  const tema = (o: Partial<TrackProgress>): TrackProgress => ({ artist: 'A', title: 'T', state: 'bajando', percent: 0, detail: null, path: null, format: null, fuente: 'ana', archivo: 'x.flac', bytes: 0, ...o })
  it('pasado el minuto sin recibir nada, pide otra copia una sola vez; si llegó algo, o pasó a otra copia, empieza de cero', () => {
    const v = new VigiaCola(60_000)
    const cola = tema({}), llega = tema({ title: 'U', bytes: 5000 }), espera = tema({ title: 'V', state: 'espera', fuente: null })
    expect(v.aOtraCopia([cola, llega, espera], 0)).toEqual([])
    expect(v.aOtraCopia([cola, llega, espera], 59_000)).toEqual([])
    expect(v.aOtraCopia([cola, llega, espera], 60_000)).toEqual([cola])
    expect(v.aOtraCopia([cola], 200_000)).toEqual([]) // ya se pidió para esa copia
    Object.assign(cola, { fuente: 'beto' }) // sockseek pasó a otra copia: cuenta de nuevo
    expect(v.aOtraCopia([cola], 210_000)).toEqual([])
    expect(v.aOtraCopia([cola], 270_000)).toEqual([cola])
  })
})

describe('el registro del flujo de cada lista', () => {
  it('anota lo que importa de cada aviso de sockseek (del avance, solo el primer byte de cada copia)', () => {
    const vistos = new Set<string>(), primero = (k: string) => (vistos.has(k) ? false : (vistos.add(k), true))
    expect(pasoDeAviso('search_start', { artist: 'A', title: 'T' }, 5, primero)).toEqual({ t: 5, que: 'busca', tema: 'A - T' })
    expect(pasoDeAviso('download_start', { artist: 'A', title: 'T', username: 'ana', filename: 'x.flac', size: 30_000_000, queueLength: 412, freeSlot: false, uploadSpeed: 90_000, candidates: [{}, {}, {}] }, 9, primero))
      .toMatchObject({ que: 'elige', de: 'ana', cola: 412, libre: false, copias: 3 })
    const prog = { artist: 'A', title: 'T', jobId: 'j', totalBytes: 30_000_000 }
    expect(pasoDeAviso('download_progress', { ...prog, bytesTransferred: 0 }, 10, primero)).toBeNull()
    expect(pasoDeAviso('download_progress', { ...prog, bytesTransferred: 100 }, 11, primero)).toMatchObject({ que: 'primerByte' })
    expect(pasoDeAviso('download_progress', { ...prog, bytesTransferred: 900 }, 12, primero)).toBeNull()
    expect(pasoDeAviso('track_state', { artist: 'A', title: 'T', terminalOutcome: 'None', activityPhase: 'Downloading' }, 13, primero)).toBeNull()
    expect(pasoDeAviso('track_state', { artist: 'A', title: 'T', terminalOutcome: 'Failed', failureReason: 'NoSearchResults' }, 14, primero)).toMatchObject({ que: 'termina', como: 'Failed', motivo: 'NoSearchResults' })
  })

  it('un archivo por lista, y se guardan solo los últimos', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-flujo-'))
    try {
      for (let i = 0; i < MAX_ARCHIVOS + 3; i++) new RegistroFlujo(dir, `Lista ${i}`, new Date(Date.UTC(2026, 11, 15, 0, 0, i)))
      const r = new RegistroFlujo(dir, 'Mi lista: rock/pop', new Date(Date.UTC(2026, 11, 15, 1)))
      r.aviso('search_start', { artist: 'A', title: 'T' })
      r.napia('otraCopia', { tema: 'A - T', de: 'ana' })
      expect(fs.readdirSync(dir)).toHaveLength(MAX_ARCHIVOS)
      expect(path.basename(r.archivo)).toBe('2026-12-15-01-00-00 Mi lista rock pop.jsonl')
      expect(fs.readFileSync(r.archivo, 'utf8').trim().split('\n').map((l) => JSON.parse(l).que)).toEqual(['empieza', 'busca', 'otraCopia'])
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  })

  it('el resumen dice dónde se fue el tiempo: buscar, la cola de la persona y bajar', () => {
    const r = resumirFlujo([
      { t: 0, que: 'empieza' }, { t: 0, que: 'busca', tema: 'A - Uno' }, { t: 8_000, que: 'elige', tema: 'A - Uno', copias: 12 },
      { t: 70_000, que: 'otraCopia', tema: 'A - Uno' }, { t: 71_000, que: 'elige', tema: 'A - Uno', copias: 12 },
      { t: 75_000, que: 'primerByte', tema: 'A - Uno' }, { t: 95_000, que: 'termina', tema: 'A - Uno', como: 'Succeeded' },
      { t: 1_000, que: 'busca', tema: 'B - Dos' }, { t: 30_000, que: 'falla', tema: 'B - Dos', error: 'TransferRejected' },
      { t: 31_000, que: 'termina', tema: 'B - Dos', como: 'Failed' },
    ])
    expect(r.temas.find((t) => t.tema === 'A - Uno')).toMatchObject({ buscar: 71_000, cola: 4_000, bajar: 20_000, total: 95_000, intentos: 2 })
    expect(r.fallas).toEqual({ TransferRejected: 1 })
    expect(r.napia).toEqual({ otraCopia: 1 })
    expect(r.duracion).toBe(31_000)
  })
})
