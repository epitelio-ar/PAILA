// Tests de Track ID (core/trackid.ts): decidir si un audio es un set o un tema, reconocer un audio de afuera contra la
// biblioteca por cómo suena, lo que falta por internet (AcoustID y el reconocedor, con servicios de mentira) y los temas
// sin nombre de la biblioteca de a muchos. Con audio de verdad (melodías inventadas). Y la pantalla: nombre y pestañas.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { encodeFingerprint } from '@paila/core/analysis/chromaprint'
import { setPrint } from '@paila/core/analysis/setprint'
import { SetLists } from '@paila/core/setlists'
import { TrackId, confianza, elegirGrabaciones, esSet, porInternet, sinNombreUtil, ventanas, yaLoDice, conNombreHoy, parteDe, parteDelArchivo, ajustarParte, separadaPorPailaRuta, type Reconocedores } from '@paila/core/trackid'
import { KeyError } from '@paila/core/online/http'
import { fuenteDe, todaLaMusica } from '@paila/core/todalamusica'
import { TODA_LA_MUSICA } from '@paila/shared/types'
import type { AcoustHit } from '@paila/core/online/sources'
import type { TrackIdGuess } from '@paila/shared/types'
import type { Recognizers } from '@paila/core/setlists-scan'


const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const ffprobe = findFfprobe()!
let dir: string, lib: Library, tid: TrackId
const melody = (seed: number, secs: number) =>
  `aevalsrc='0.4*sin(2*PI*(220*pow(2,mod(floor(t*2)*${seed}+floor(t/3)*${seed * 3 + 1},12)/12))*t)+0.3*sin(2*PI*(330*pow(2,mod(floor(t*4)*${seed + 5},7)/12))*t)':s=44100:d=${secs}`
const make = (out: string, seed: number, secs = 150, extra: string[] = []) => {
  fs.mkdirSync(path.dirname(out), { recursive: true })
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', melody(seed, secs), '-ac', '2', ...extra, out])
  return out
}
const id = (end: string) => lib.tracks().find((r) => String(r[2]).endsWith(end))![0] as number
const hit = (score: number, ...temas: [string, string][]): AcoustHit => ({ score, recordings: temas.map(([a, t]) => ({ source: 'acoustid', title: t, length: null, credit: [{ name: a, join: '' }], odd: false })) }) as AcoustHit
const acoustid = (res: AcoustHit[] | Error) => ({ lookup: async () => { if (res instanceof Error) throw res; return res } })
const audd = (r: { artist: string; title: string } | null) => ({ pedidos: 0, async recognize() { this.pedidos++; return r ? { ...r, album: null, year: null } : null } })
const fp = new Uint32Array(400).fill(7)

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-trackid-'))
  const M = path.join(dir, 'M')
  // con nombre (tags): el mismo audio que "audio 0001"; sin nombre: dos audios sueltos
  make(path.join(M, 'Con nombre.mp3'), 3, 150, ['-metadata', 'artist=Los Primeros', '-metadata', 'title=Uno', '-b:a', '192k'])
  make(path.join(M, 'sueltos', 'audio 0001.wav'), 3)
  make(path.join(M, 'sueltos', 'audio 0002.wav'), 5)
  lib = new Library(path.join(dir, 'paila.db'), ffprobe)
  await lib.addRoot(M, [{ rel: '', kind: 'musica' }])
  await lib.scan()
  const ins = lib.db.prepare("INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, chromaprint, prints_at) VALUES (?, 1, ?, ?, '', ?, '')")
  for (const t of lib.tracks()) {
    const fid = t[0] as number
    const f = lib.db.prepare('SELECT size, mtime FROM files WHERE id = ?').get(fid) as { size: number; mtime: number }
    const p = await setPrint({ ffmpeg, file: lib.trackPath(fid)!, channels: 2, duration: 150, seconds: 120 })
    ins.run(fid, f.size, f.mtime, encodeFingerprint(p.fp))
  }
  tid = new TrackId(lib.db, (x) => lib.trackPath(x), ffmpeg)
}, 120_000)
afterAll(() => { lib?.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('Track ID: ¿set o tema?', () => {
  it('un audio largo es un set; uno de la duración de un tema, no', () => {
    expect(esSet('audio de whatsapp.ogg', 55 * 60)).toBe(true)
    expect(esSet('Set en vivo en la terraza.mp3', 25 * 60)).toBe(true)
    expect(esSet('audio 0001.wav', 200)).toBe(false)
    expect(esSet('Artista - Tema largo.mp3', 20 * 60)).toBe(false)
  })
})

describe('Track ID: por internet', () => {
  it('AcoustID: la grabación más segura primero, sin repetir y sin lo que no llega al mínimo', async () => {
    const r = await porInternet(fp, 200, { acoustid: acoustid([hit(0.7, ['B', 'Dos']), hit(0.95, ['A', 'Uno'], ['a', 'uno']), hit(0.3, ['C', 'Tres'])]), audd: null }, async () => null)
    expect(r.guesses.map((g) => [g.artist, g.title, g.confidence])).toEqual([['A', 'Uno', 'alta'], ['B', 'Dos', 'media']])
  })
  it('el reconocedor solo se usa si AcoustID no lo conoce', async () => {
    const a = audd({ artist: 'X', title: 'Y' })
    await porInternet(fp, 200, { acoustid: acoustid([hit(0.9, ['A', 'Uno'])]), audd: a }, async () => new Uint8Array(2000))
    expect(a.pedidos).toBe(0)
    const r = await porInternet(fp, 200, { acoustid: acoustid([]), audd: a }, async () => new Uint8Array(2000))
    expect(a.pedidos).toBe(1)
    expect(r.guesses).toEqual([{ source: 'audd', fileId: null, artist: 'X', title: 'Y', confidence: 'media' }])
  })
  it('una clave que no anda se avisa y corta ese servicio', async () => {
    const r = await porInternet(fp, 200, { acoustid: acoustid(new KeyError('clave mala')), audd: null }, async () => null)
    expect(r.guesses).toEqual([])
    expect(r.claveMala).toBe('acoustid')
    expect(r.note).toContain('clave mala')
  })
})

describe('Track ID: un audio cualquiera', () => {
  it('un pedazo de un tema que ya está en la biblioteca: dice cuál es, sin preguntar afuera', async () => {
    const suelto = make(path.join(dir, 'afuera', 'no sé qué es.wav'), 3, 100)
    const a = audd({ artist: 'X', title: 'Y' })
    const r = await tid.archivo(suelto, { internet: true, recognizers: { acoustid: acoustid([hit(0.9, ['Z', 'Z'])]), audd: a } as unknown as Recognizers })
    expect(r.tipo).toBe('tema')
    expect(r.guesses[0].source).toBe('biblioteca')
    expect([id('Con nombre.mp3'), id('audio 0001.wav')]).toContain(r.guesses[0].fileId)
    expect(r.guesses.some((g) => g.source !== 'biblioteca')).toBe(false)
    expect(a.pedidos).toBe(0)
  }, 60_000)
  it('uno que no está en la biblioteca: sin clave lo dice; con clave, lo que contesta AcoustID', async () => {
    const raro = make(path.join(dir, 'afuera', 'raro.wav'), 23, 60)
    const sin = await tid.archivo(raro, { internet: false })
    expect(sin.guesses).toEqual([])
    expect(sin.note).toContain('AcoustID')
    const con = await tid.archivo(raro, { internet: true, recognizers: { acoustid: acoustid([hit(0.9, ['Artista', 'Tema raro'])]), audd: null } as unknown as Recognizers })
    expect(con.guesses).toEqual([{ source: 'acoustid', fileId: null, artist: 'Artista', title: 'Tema raro', confidence: 'alta' }])
  }, 60_000)
  it('muy corto: no se busca', async () => {
    const r = await tid.archivo(make(path.join(dir, 'afuera', 'cortito.wav'), 9, 8))
    expect(r.guesses).toEqual([])
    expect(r.note).toBeTruthy()
  }, 60_000)
})

describe('Track ID: los temas sin nombre de la biblioteca', () => {
  it('lista los que no tienen ni artista ni título', () => {
    expect(tid.sinNombre().map((r) => r.rel).sort()).toEqual(['sueltos/audio 0001.wav', 'sueltos/audio 0002.wav'])
  })
  it('de a muchos: el que suena igual que uno con nombre toma ese nombre; el otro, lo que diga internet', async () => {
    const rec: Reconocedores = { acoustid: acoustid([hit(0.88, ['Los Segundos', 'Dos'])]), audd: null }
    const r = await tid.varios(tid.sinNombre().map((x) => x.fileId), { recognizers: rec as unknown as Recognizers })
    const de = (end: string) => r.temas.find((t) => t.rel.endsWith(end))!.guesses
    expect(de('0001.wav')[0]).toMatchObject({ source: 'biblioteca', fileId: id('Con nombre.mp3'), artist: 'Los Primeros', title: 'Uno' })
    expect(de('0002.wav')).toEqual([{ source: 'acoustid', fileId: null, artist: 'Los Segundos', title: 'Dos', confidence: 'alta' }])
  }, 60_000)
  it('sin claves no inventa nada', async () => {
    const r = await tid.varios([id('audio 0002.wav')])
    expect(r.temas[0].guesses).toEqual([])
  })
})

describe('Track ID: la pantalla', () => {
  const ui = (f: string) => fs.readFileSync(path.join(__dirname, '..', 'apps', 'paila', 'ui', 'src', f), 'utf8')
  it('se llama «Track ID», con «¿Qué tema es?» debajo y su ⓘ, en castellano y en inglés', () => {
    const s = ui('TrackId.tsx')
    expect(s).toMatch(/titulo: \{ es: 'Track ID', en: 'Track ID' \}/)
    expect(s).toMatch(/sub: \{ es: '¿Qué tema es\?', en: 'What track is this\?' \}/)
    expect(s).toContain('<Cabecera nivel={2} titulo={T.titulo} sub={T.sub} info={T.info} />')
    expect(ui('nav.ts')).toMatch(/page: 'tracklist', label: tr\(\{ es: 'Track ID', en: 'Track ID' \}\)/)
    expect(ui('nav.ts')).not.toContain('Tracklist de sets')
  })
  it('un solo lugar: un audio, los sets de la biblioteca y los temas sin nombre', () => {
    const s = ui('TrackId.tsx')
    for (const k of ["key: 'audio'", "key: 'sets'", "key: 'sin'", '<Tracklist onStaged={onStaged} embebido />']) expect(s).toContain(k)
    expect(ui('App.tsx')).toContain('tracklist: () => <TrackId onStaged={alProponer} />')
  })
})

// Corrida supervisada con la biblioteca real (docs/pruebas/2026-12-13-trackid-real.md): un error de cada clase, con un test.
describe('Track ID: lo que apareció con la biblioteca real (13/12)', () => {
  const rec = (title: string, length: number | null, odd = true, credit: [string, string][] = [['Dawn Penn', '']]) =>
    ({ source: 'acoustid', title, length, odd, credit: credit.map(([name, join]) => ({ name, join })) })
  it('AcoustID trae decenas de grabaciones del mismo tema: se propone la forma más común, sin el apóstrofo perdido ni otra versión', () => {
    const res = [{ score: 0.97, recordings: [
      rec("You Don't Love Me (No, No, No)", 195.5), rec("You Dont Love Me (No, No, No)", 191.3), rec("You Don't Love Me (No No No) (original radio mix)", 196.6),
      rec("You Don't Love Me (No, No, No)", 199, false), rec("You Don't Love Me (No, No, No)", 200), rec("You Don't Love Me", 196),
      rec("You Don't Love Me (No, No, No) (Extended)", 420), rec("You Don't Love Me (No No No)", 201),
    ] }] as unknown as AcoustHit[]
    const g = elegirGrabaciones(res, 199.4)
    expect(g[0]).toEqual({ source: 'acoustid', fileId: null, artist: 'Dawn Penn', title: "You Don't Love Me (No, No, No)", confidence: 'alta' })
    expect(g.map((x) => x.title)).not.toContain("You Dont Love Me (No, No, No)")
    expect(g.map((x) => x.title)).not.toContain("You Don't Love Me (No, No, No) (Extended)") // dura otra cosa
    expect(g.length).toBeLessThanOrEqual(3)
  })
  it('el crédito como lo escribe PAILA: «feat.» siempre igual, y «[unknown]» o «Various Artists» no son un artista', () => {
    const r = (credit: [string, string][]) => elegirGrabaciones([{ score: 0.99, recordings: [rec('Parce', 248, false, credit)] }] as unknown as AcoustHit[], 248)[0].artist
    expect(r([['Maluma', ' ft. '], ['Lenny Tavárez', ' & '], ['Justin Quiles', '']])).toBe('Maluma feat. Lenny Tavárez & Justin Quiles')
    expect(r([['Maluma', ' featuring '], ['Lenny Tavárez', '']])).toBe('Maluma feat. Lenny Tavárez')
    expect(r([['[unknown]', '']])).toBeNull()
    expect(r([['Various Artists', '']])).toBeNull()
  })
  it('una grabación suelta al lado de un tema con muchas (mal enganchada en AcoustID) va como dudosa', () => {
    const res = [{ score: 0.97, recordings: [
      rec('Crazy in Love', 236, false, [['Beyoncé', ' feat. '], ['Jay-Z', '']]), rec('Crazy in Love', 236, true, [['Beyoncé', ' feat. '], ['Jay-Z', '']]),
      rec('Crazy in Love', 238, true, [['Beyoncé', ' feat. '], ['Jay-Z', '']]), rec('Lost in France', 234, false, [['Bonnie Tyler', '']]),
    ] }] as unknown as AcoustHit[]
    const g = elegirGrabaciones(res, 236)
    expect(g.map((x) => [x.artist, x.title, x.confidence])).toEqual([['Beyoncé feat. Jay-Z', 'Crazy in Love', 'alta'], ['Bonnie Tyler', 'Lost in France', 'baja']])
  })
  it('un tema con nombre que internet dice que es de otro artista: como mucho «probable»; si comparten un artista, no', () => {
    const g = (artist: string) => ({ source: 'acoustid' as const, fileId: null, artist, title: 'Mentira', confidence: 'alta' as const })
    expect(conNombreHoy({ artist: 'Kinder Malo, Louly, Omar Varela, Zava', title: 'Mentira' }, g('Ana Mena feat. RK')).confidence).toBe('media')
    expect(conNombreHoy({ artist: 'YSY A, BAXIAN, SPONSOR DIOS', title: 'Surfeando el Tsunami' }, g('Ysy A')).confidence).toBe('alta')
    expect(conNombreHoy({ artist: 'Duki, Khea', title: 'She Don\'t Give a Fo' }, g('Duki & KHEA')).confidence).toBe('alta')
    expect(conNombreHoy({ artist: null, title: null }, g('Ana Mena feat. RK')).confidence).toBe('alta') // sin nombre: nada que contradecir
  })
  it('un loop no es el mismo tema: cada ventana caía al principio del otro tema (house con bombo solo)', () => {
    const w = (at: number, pos: number) => ({ at, pos, matched: 27 })
    // vinilo sin nombre contra «Emerson (UK) - Stranger»: todas las ventanas en el segundo 2 del otro, y dos seguidas al final
    expect(confianza([w(0, 2), w(10, 2), w(20, 2), w(30, 2), w(40, 1), w(475, -12), w(485, -2), w(495, 2), w(505, 2)], 55).confidence).toBe('baja')
    // dos ventanas seguidas comparten 20 s: un loop de 40 s alcanza (no es más que baja)
    expect(confianza([w(406, 52), w(416, 61)], 60).confidence).toBe('baja')
    // el mismo tema: las ventanas avanzan con el audio
    expect(confianza([0, 10, 20, 40, 50, 60, 70, 80].map((t) => w(t, t)), 9)).toMatchObject({ n: 8, confidence: 'alta' })
    // otra versión que comparte medio minuto: media
    expect(confianza([w(100, 30), w(110, 40), w(120, 50)], 50).confidence).toBe('media')
  })
  it('un pedazo corto que coincide entero no es «baja» (una música de teatro de 25 s, de un tema de la biblioteca)', () => {
    const corto = Math.round(25 * 8.07)
    expect(ventanas(corto)).toBe(1)
    expect(confianza([{ at: 0, pos: 1, matched: 22 }], ventanas(corto)).confidence).toBe('media')
    expect(ventanas(Math.round(120 * 8.07))).toBeGreaterThan(8)
  })
  it('sin nombre útil: sin título, con uno de relleno o sin artista de verdad; un número sí es un título', () => {
    expect(sinNombreUtil('Las pastillas del abuelo', 'Track 5')).toBe(true)
    expect(sinNombreUtil('El Bordo', 'Pista 12')).toBe(true)
    expect(sinNombreUtil('El Bordo', 'Track11')).toBe(true)
    expect(sinNombreUtil('Unknown Artist', 'I Wish')).toBe(true)
    expect(sinNombreUtil('[unknown]', 'Sometimes')).toBe(true)
    expect(sinNombreUtil('VA', 'Penn, Dawn / You Don\'t Love Me')).toBe(true)
    expect(sinNombreUtil(null, null)).toBe(true)
    for (const [a, t] of [['Taylor Swift', '22'], ['Lady Gaga', '911'], ['Ysy A, Veeyam', '0800'], ['Trickfinger', '4:30']]) expect(sinNombreUtil(a, t)).toBe(false)
  })
  it('lo que dice lo mismo que ya tiene no es una propuesta', () => {
    expect(yaLoDice({ artist: '[unknown]', title: 'Mmbl' }, { artist: null, title: 'MMBL' })).toBe(true)
    expect(yaLoDice({ artist: 'Unknown Artist', title: 'I Wish' }, { artist: 'Fulano', title: 'I Wish' })).toBe(false) // trae el artista
    expect(yaLoDice({ artist: 'Las pastillas del abuelo', title: 'Track 5' }, { artist: 'Las Pastillas del Abuelo', title: 'Lo más lindo' })).toBe(false)
    expect(yaLoDice({ artist: null, title: null }, { artist: null, title: 'Algo' })).toBe(false)
  })
  it('la lista de «Sin nombre» suma los de título de relleno', () => {
    const dos = id('audio 0002.wav')
    try {
      lib.db.prepare("UPDATE files SET artist = 'El Bordo', title = 'Pista 12' WHERE id = ?").run(dos)
      expect(tid.sinNombre().map((r) => r.fileId)).toContain(dos)
      lib.db.prepare("UPDATE files SET artist = 'Taylor Swift', title = '22' WHERE id = ?").run(dos)
      expect(tid.sinNombre().map((r) => r.fileId)).not.toContain(dos)
    } finally { lib.db.prepare('UPDATE files SET artist = NULL, title = NULL WHERE id = ?').run(dos) }
  })
  it('un audio que solo está en la biblioteca SIN nombre (o es el mismo archivo): igual se busca por internet', async () => {
    const pedazo = make(path.join(dir, 'afuera', 'el de 0002.wav'), 5, 100)
    const r = await tid.archivo(pedazo, { internet: true, recognizers: { acoustid: acoustid([hit(0.93, ['Los Segundos', 'Dos'])]), audd: null } as unknown as Recognizers })
    expect(r.guesses.find((g) => g.source === 'biblioteca')?.fileId).toBe(id('audio 0002.wav'))
    expect(r.guesses).toContainEqual({ source: 'acoustid', fileId: null, artist: 'Los Segundos', title: 'Dos', confidence: 'alta' })
  }, 60_000)
})

// Decisión del autor (13/12): hay discos que salen también en instrumental y acapella oficiales (Kase.O, «El Círculo»)
describe('Track ID: instrumentales y acapellas', () => {
  const g = (title: string, over: Partial<TrackIdGuess> = {}): TrackIdGuess => ({ source: 'acoustid', fileId: null, artist: 'Kase.O', title, confidence: 'alta', ...over })
  it('se reconoce la parte por el título, el nombre o la carpeta', () => {
    expect(parteDe('Esto No Para (Instrumental)')).toBe('instrumental')
    expect(parteDe('Shadow (Acappella)')).toBe('acapella')
    expect(parteDe('Talamanca (Acapella Mix)')).toBe('acapella')
    expect(parteDe('NO_VOCALS_130BPM_CMajor_DEM4_charly_garc_a___yo_ya_s')).toBe('instrumental')
    expect(parteDe('VOCALS_150BPM_GMinor_DEM4_ale_ceberio')).toBe('acapella')
    expect(parteDe('Liquid Instrumentalism')).toBeNull()
    expect(parteDe('Esto No Para')).toBeNull()
    expect(parteDelArchivo('Biblioteca/Kase.O/2020 - El Circulo (Instrumentales)/Esto No Para.mp3', 'Esto No Para')).toBe('instrumental')
  })
  it('1 · la instrumental oficial se propone tal como se publicó, con su disco, y va primero', () => {
    const r = ajustarParte([g('Esto No Para'), g('Esto No Para (Instrumental)', { album: 'El Círculo (Instrumentales)' })], 'instrumental')
    expect(r[0]).toMatchObject({ title: 'Esto No Para (Instrumental)', album: 'El Círculo (Instrumentales)', confidence: 'alta' })
    expect(r).toHaveLength(1) // la versión con voz + «(Instrumental)» dice lo mismo: queda la oficial
    // y la huella la encuentra aunque el archivo no diga nada (sin nombre): tal cual, con su disco
    expect(ajustarParte([g('Esto No Para (Instrumental)', { album: 'El Círculo (Instrumentales)' })], null)[0].album).toBe('El Círculo (Instrumentales)')
    // un tema común no se lleva el disco (puede ser un compilado)
    expect(ajustarParte([g('Esto No Para', { album: 'Rap de acá vol. 3' })], null)[0].album).toBeUndefined()
    // el disco de AcoustID: el de verdad antes que un compilado
    const res = [{ score: 0.98, recordings: [
      { source: 'acoustid', title: 'Esto No Para (Instrumental)', length: 244, odd: true, release: 'Hip Hop Instrumentals 2020', credit: [{ name: 'Kase.O', join: '' }] },
      { source: 'acoustid', title: 'Esto No Para (Instrumental)', length: 244, odd: false, release: 'El Círculo (Instrumentales)', credit: [{ name: 'Kase.O', join: '' }] },
    ] }] as unknown as AcoustHit[]
    expect(elegirGrabaciones(res, 244)[0].album).toBe('El Círculo (Instrumentales)')
  })
  it('1 · de a muchos: una instrumental que suena como la versión con voz de la biblioteca busca igual la oficial en internet', async () => {
    const uno = id('audio 0001.wav')
    try {
      lib.db.prepare("UPDATE files SET title = 'Uno (Instrumental)' WHERE id = ?").run(uno)
      const rec = { acoustid: acoustid([{ score: 0.95, recordings: [{ source: 'acoustid', title: 'Uno (Instrumental)', length: 150, odd: false, release: 'Uno (Instrumentales)', credit: [{ name: 'Los Primeros', join: '' }] }] }] as unknown as AcoustHit[]), audd: null }
      const r = await tid.varios([uno], { recognizers: rec as unknown as Recognizers })
      expect(r.temas[0].guesses[0]).toMatchObject({ source: 'acoustid', artist: 'Los Primeros', title: 'Uno (Instrumental)', album: 'Uno (Instrumentales)', confidence: 'alta' })
    } finally { lib.db.prepare('UPDATE files SET title = NULL WHERE id = ?').run(uno) }
  }, 60_000)
  it('2 · lo que separó PAILA queda con el nombre que le puso PAILA: no se propone nada', async () => {
    expect(separadaPorPailaRuta('Acapellas e instrumentales (PAILA)/La Renga - Panic show (Acapella).flac')).toBe(true)
    expect(separadaPorPailaRuta('Stems (PAILA)/Tan Bionica - Ciudad Magica (Instrumental) 122 BPM Am.flac')).toBe(true)
    expect(separadaPorPailaRuta('Mis separaciones/Tan Bionica - Ciudad Magica (Instrumental) 122 BPM Am.flac')).toBe(true) // su forma de nombrar
    expect(separadaPorPailaRuta('Biblioteca/Kase.O/2020 - El Circulo (Instrumentales)/Yemen (Instrumental).mp3')).toBe(false)
    // por el registro de Separar voz, aunque esté en otra carpeta y con otro nombre
    const dos = id('audio 0002.wav'), root = (lib.db.prepare('SELECT root_id AS r FROM files WHERE id = ?').get(dos) as { r: number }).r
    lib.db.prepare("INSERT INTO stems_made (batch, source_id, source_rel, part, root_id, rel, size, mtime, model, at) VALUES (1, 1, 'x.mp3', 'acapella', ?, 'sueltos/audio 0002.wav', 0, 0, 'mdx-inst-hq3', '')").run(root)
    try {
      const t2 = new TrackId(lib.db, (x) => lib.trackPath(x), ffmpeg) // otra, para no usar lo que ya sabía
      expect(t2.sinNombre().map((x) => x.fileId)).not.toContain(dos)
      const r = await t2.varios([dos], { recognizers: { acoustid: acoustid([hit(0.95, ['Alguien', 'Algo'])]), audd: null } as unknown as Recognizers })
      expect(r.temas[0].guesses).toEqual([])
    } finally { lib.db.prepare("DELETE FROM stems_made WHERE rel = 'sueltos/audio 0002.wav'").run() }
  }, 60_000)
  it('3 · dice instrumental o acapella pero solo se encontró la versión con voz: el nombre del tema con «(Instrumental)», como mucho probable', async () => {
    expect(ajustarParte([g('Esto No Para', { album: 'El círculo' })], 'acapella')[0]).toEqual({ source: 'acoustid', fileId: null, artist: 'Kase.O', title: 'Esto No Para (Acapella)', confidence: 'media' })
    const uno = id('audio 0001.wav')
    try {
      lib.db.prepare("UPDATE files SET title = 'Uno (Instrumental)' WHERE id = ?").run(uno)
      const r = await tid.varios([uno], { recognizers: { acoustid: acoustid([]), audd: null } as unknown as Recognizers })
      expect(r.temas[0].guesses[0]).toMatchObject({ source: 'biblioteca', fileId: id('Con nombre.mp3'), artist: 'Los Primeros', title: 'Uno (Instrumental)', confidence: 'media' })
      expect(r.temas[0].guesses[0].album).toBeUndefined()
    } finally { lib.db.prepare('UPDATE files SET title = NULL WHERE id = ?').run(uno) }
  }, 60_000)
})

describe('Track ID: un set de afuera, como «Sets de tu biblioteca»', () => {
  it('las carpetas donde ya reconoce dos temas se escuchan enteras (de la biblioteca se conocen solo los primeros 120 s)', async () => {
    const uno = id('audio 0001.wav'), dos = id('audio 0002.wav')
    const h = (fileId: number, at: number) => ({ at, fileId, pos: at, rate: 1, matched: 25, contrast: 0.3 })
    const long = await new SetLists(lib.db, (x) => lib.trackPath(x), ffmpeg).carpetasEnteras([h(uno, 0), h(uno, 10), h(dos, 200), h(dos, 210)], {})
    expect(long.map((l) => l.fileId).sort()).toEqual([uno, dos].sort())
    // la huella entera: los 150 s del tema, no los 120 de la biblioteca
    for (const l of long) expect(l.fp.length / 8).toBeGreaterThan(140)
    // con un solo tema reconocido en la carpeta, no (puede ser casualidad)
    expect(await new SetLists(lib.db, (x) => lib.trackPath(x), ffmpeg).carpetasEnteras([h(uno, 0), h(uno, 10)], {})).toEqual([])
  }, 60_000)
  it('Track ID las usa al escuchar un set', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'packages', 'core', 'trackid.ts'), 'utf8')
    expect(src).toMatch(/carpetasEnteras\(hits, opts\)[\s\S]{0,120}scanSet\(lib, fp, seconds, read, \{ exclude: this\.noEsRespuesta, long/)
  })
})

describe('Track ID desde el clic derecho o la ficha: cualquier tema de la biblioteca', () => {
  it('un tema con nombre no se reconoce a sí mismo: se compara con los demás', async () => {
    const r = await tid.varios([id('Con nombre.mp3')])
    expect(r.temas).toHaveLength(1)
    expect(r.temas[0].guesses.every((g) => g.fileId !== id('Con nombre.mp3'))).toBe(true)
  }, 60_000)
})

describe('«Toda tu música» como lo que se lleva (core/todalamusica.ts)', () => {
  const playlists = { tree: () => [{ id: 7, name: 'Fiesta' }], trackIds: (n: number) => (n === 7 ? [1, 2] : []) }
  it('con la clave TODA_LA_MUSICA salen todos los temas de la colección Música; con un número, la playlist', () => {
    const toda = fuenteDe(lib.db, playlists, TODA_LA_MUSICA)
    expect(toda.name).toBe('Toda tu música')
    expect([...toda.ids].sort()).toEqual([id('Con nombre.mp3'), id('audio 0001.wav'), id('audio 0002.wav')].sort())
    expect(fuenteDe(lib.db, playlists, 7)).toEqual({ name: 'Fiesta', ids: [1, 2] })
  })
  it('lo que está en la papelera no va', () => {
    const dos = id('audio 0002.wav')
    lib.db.prepare("UPDATE files SET trashed_at = 'x' WHERE id = ?").run(dos)
    expect(todaLaMusica(lib.db)).not.toContain(dos)
    lib.db.prepare('UPDATE files SET trashed_at = NULL WHERE trashed_at = ?').run('x')
  })
})
