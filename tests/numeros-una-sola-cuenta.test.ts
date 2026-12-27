// Una sola cuenta por dato (pedido del autor, 26/12: «los números no coinciden»). Una biblioteca inventada, y cada dato pedido desde
// todas las pantallas que lo muestran: tiene que dar igual. Si dos cuentan cosas distintas de verdad, el nombre lo dice (y se prueba).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { Changes } from '@paila/core/changes'
import { Organizer } from '@paila/core/organizer'
import { Space } from '@paila/core/space'
import { TrackId } from '@paila/core/trackid'
import { fotoMensual } from '@paila/core/foto-mensual'
import { guardarRepetidos, repetidosAlDia } from '@paila/core/repetidos-guardados'
import { guardarTapas, tapasAlDia, tapasGuardadas } from '@paila/core/covers-guardadas'
import { albumGroups } from '@paila/core/albums'
import { OnlineCache } from '@paila/core/online/http'
import { leerAjuste } from '@paila/core/datos/ajustes'
import { SIN_CLAVES } from '@paila/core/official-run'
import { resumenMudanza } from '@paila/shared/mudanza'
import { estadoNombres } from '@paila/core/estado-nombres'
import { reglasGuardadas } from '@paila/core/tidy-reglas'
import { leerRevision } from '@paila/core/revision'
import { carpetas, internet, nombres, repetidos, sonido, tapas } from '@paila/core/estado-grupos'
import { dejadosDe, dejarComoEsta, guardarRegla } from '@paila/core/estado-dejar'
import { PROBLEM_TESTS } from '@paila/shared/trackinfo'
import type { CoverProposal, DupGroup, Track } from '@paila/shared/types'
import { esNueva } from '../apps/paila/ui/src/AlbumsCovers'

let dir: string, db: Db, organizer: Organizer, changes: Changes
const NADIE: ReadonlySet<number> = new Set()
const REGLA = { rule: '%artista%/%titulo%', dest: 'Biblioteca' }
const id = (rel: string) => (db.prepare('SELECT id FROM files WHERE rel_path = ?').get(rel) as { id: number }).id

interface T { rel: string; artist?: string | null; title?: string | null; album?: string | null; flags?: string; codec?: string; huella?: boolean }
const TEMAS: T[] = [
  // tres que dicen ser sin pérdida: uno seguro, uno que lo parece y un ALAC (adentro de un .m4a)
  { rel: 'Biblioteca/Ana/Uno.flac', artist: 'Ana', title: 'Uno', flags: 'fake_lossless' },
  { rel: 'Biblioteca/Ana/Dos.flac', artist: 'Ana', title: 'Dos', flags: 'maybe_transcoded' },
  { rel: 'Biblioteca/Ana/Tres.m4a', artist: 'Ana', title: 'Tres', flags: 'fake_lossless', codec: 'alac' },
  // copias: idénticas, «suena igual», parecidas y otra versión
  ...['igual a', 'igual b', 'suena a', 'suena b', 'pareja a', 'pareja b', 'version a', 'version b'].map((t) => ({ rel: `Biblioteca/Beto/${t}.mp3`, artist: 'Beto', title: t })),
  // dos discos: uno con la tapa encontrada, otro con el veredicto viejo y sin ninguna tapa para ofrecer
  { rel: 'Biblioteca/Caro/c1.mp3', artist: 'Caro', title: 'c1', album: 'Con Tapa' }, { rel: 'Biblioteca/Caro/c2.mp3', artist: 'Caro', title: 'c2', album: 'Con Tapa' }, { rel: 'Biblioteca/Caro/c3.mp3', artist: 'Caro', title: 'c3', album: 'Con Tapa' },
  { rel: 'Biblioteca/Dani/d1.mp3', artist: 'Dani', title: 'd1', album: 'Sin Oferta' }, { rel: 'Biblioteca/Dani/d2.mp3', artist: 'Dani', title: 'd2', album: 'Sin Oferta' }, { rel: 'Biblioteca/Dani/d3.mp3', artist: 'Dani', title: 'd3', album: 'Sin Oferta' },
  // fuera de su carpeta (dos) y uno que solo cambia de nombre
  { rel: 'Descargas/Elsa - Lejos.mp3', artist: 'Elsa', title: 'Lejos' }, { rel: 'Descargas/Fede - Lejos.mp3', artist: 'Fede', title: 'Lejos' },
  { rel: 'Biblioteca/Gaby/01 Cerca.mp3', artist: 'Gaby', title: 'Cerca' },
  // sin un nombre que diga qué tema es (uno todavía sin huella), y uno con las letras rotas
  { rel: 'Varios/audio 1.mp3', artist: null, title: null, huella: true }, { rel: 'Varios/audio 2.mp3', artist: 'Hugo', title: 'Track 5', huella: true },
  { rel: 'Varios/audio 3.mp3', artist: 'Unknown Artist', title: 'Algo' }, { rel: 'Varios/audio 4.mp3', artist: 'Various Artists', title: 'Fiesta', huella: true },
  { rel: 'Biblioteca/JosÃ© Luis/Bueno.mp3', artist: 'JosÃ© Luis', title: 'Bueno' },
]
const grupo = (nivel: DupGroup['level'], a: string, b: string, keep: boolean): DupGroup => ({ level: nivel, keep: keep ? id(a) : null, why: 'x',
  items: [a, b].map((rel) => ({ id: id(rel), rel, ext: 'mp3', size: 1000, kbps: 320, duration: 200, grade: 'A', kind: 'musica', tagged: true, artist: 'Beto', title: rel, playlists: [] })) }) as unknown as DupGroup

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-numeros-'))
  db = openDb(path.join(dir, 'paila.db'))
  db.exec("INSERT INTO volumes (id, serial, last_mount) VALUES (1, 'X', 'C:\\\\'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', 'x')")
  const f = db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, codec, duration, artist, title, album) VALUES (1, ?, 1000, 1000, 'musica', ?, ?, 200, ?, ?, ?)")
  const a = db.prepare("INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, grade, flags, chromaprint, prints_at) VALUES (?, 1, 1000, 1000, 'x', ?, ?, ?, 'x')")
  for (const t of TEMAS) {
    const ext = t.rel.split('.').pop()!
    const k = Number(f.run(t.rel, ext, t.codec ?? ext, t.artist ?? null, t.title ?? null, t.album ?? null).lastInsertRowid)
    a.run(k, t.flags ? 'D' : 'A', t.flags ?? null, t.huella ? 'huella' + k : null)
  }
  organizer = new Organizer(db, () => null)
  changes = new Changes(db, () => null, 'ffmpeg-que-no-se-usa', path.join(dir, 'resguardo'))
  guardarRegla(db, REGLA)
  const B = (t: string) => `Biblioteca/Beto/${t}.mp3`
  guardarRepetidos(db, [grupo('exact', B('igual a'), B('igual b'), true), grupo('quality', B('suena a'), B('suena b'), true), grupo('probable', B('pareja a'), B('pareja b'), false), grupo('version', B('version a'), B('version b'), false)])
  const discos = albumGroups(db)
  const p = (album: string): CoverProposal => { const g = discos.find((x) => x.album === album)!; return { key: g.key, dir: g.dir, artist: g.artist, album, tracks: 3, current: null, without: 3, folder: null, proposed: { sha: 'abc', width: 1200, height: 1200, bytes: 1, source: 'prueba' }, embed: 3, folderFile: false, windowsFolder: false, why: null } }
  // la de «Sin Oferta» era de un servicio que ya no da tapas: se borró la oferta y quedó anotado que había una para poner
  guardarTapas(db, [p('Con Tapa'), { ...p('Sin Oferta'), proposed: { sha: 'def', width: 1200, height: 1200, bytes: 1, source: 'Deezer' } }], new Map())
  for (const g of discos) new OnlineCache(db).put('tapas', `veredicto|${g.key}`, 'ok', { poner: true })
})
afterAll(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

const tema = () => (db.prepare('SELECT f.id, f.ext, f.codec, a.flags, a.grade FROM files f LEFT JOIN analysis a ON a.file_id = f.id').all() as unknown as Track[])

describe('el mismo dato, el mismo número en todas las pantallas', () => {
  it('sin pérdida que no lo parecen: el Inicio y Espacio', () => {
    const inicio = tema().filter(PROBLEM_TESTS.fake_lossless).length
    expect(inicio).toBe(3)
    expect(new Space(db, () => []).savings().fakeLossless.count).toBe(inicio)
    expect(sonido(db, NADIE).n).toBe(inicio) // acá todo lo que suena mal es eso
  })

  it('duplicados: el Inicio, la foto del mes y Espacio', async () => {
    const i = repetidos(repetidosAlDia(db)!.grupos, NADIE), foto = fotoMensual(db).repetidos!
    expect([i.n, i.aparte]).toEqual([1, 2])
    expect([foto.copias, foto.aDecidir]).toEqual([i.n, i.aparte])
    expect(await new Space(db, () => []).duplicateSavings(() => null)).toMatchObject({ copias: i.n, aDecidir: i.aparte, bytes: 1000 })
  })

  it('tapas para poner: el Inicio y Tapas; un disco sin ninguna para ofrecer está sin revisar', () => {
    const g = tapasGuardadas(db)!, pantalla = tapasAlDia(db, g.props, g.at).filter(esNueva)
    expect(pantalla.map((p) => p.album)).toEqual(['Con Tapa'])
    const i = tapas(db, NADIE)
    expect([i.n! - i.aparte!, i.aparte]).toEqual([pantalla.length, 1])
  })

  it('temas fuera de su carpeta: el Inicio, Carpetas y Ordenar', () => {
    const i = carpetas(db, organizer, REGLA), plan = organizer.plan(REGLA, true), { mudan, renombran } = resumenMudanza(plan)
    // los dos de Descargas y el de «Various Artists» (va a Varios Artistas); el de Gaby solo pierde el número
    expect(mudan.map((m) => path.posix.basename(m.from)).sort()).toEqual(['Elsa - Lejos.mp3', 'Fede - Lejos.mp3', 'audio 4.mp3'])
    expect([i.n! - i.aparte!, i.aparte]).toEqual([mudan.length, renombran.length])
    expect(renombran.map((m) => m.from)).toEqual(['Biblioteca/Gaby/01 Cerca.mp3'])
    // lo que se saltea dice por qué, cada uno el suyo
    expect(plan.skipped.map((s) => s.motivo).sort()).toEqual(['sinTags', 'sinTags', 'sinTags'])
  })

  it('sin un nombre que diga qué tema es: Track ID, el Inicio, Ordenar y Carpetas', () => {
    const track = new TrackId(db, () => null, 'x').sinNombre()
    const inicio = nombres(db, NADIE), rev = leerRevision(db, changes, organizer), ordenar = rev.decidir.filter((c) => c.tipo === 'quien')
    // el de las letras rotas tiene nombre: el Inicio lo dice aparte
    expect([track.length, inicio.n! - (inicio.aparte ?? 0)]).toEqual([4, 4])
    expect(inicio.aparte).toBe(1)
    // Ordenar no pregunta por el que ya va a su carpeta («Various Artists», «Unknown Artist»…): decía «no se tocan hasta que elijas» y los movía
    const mueve = new Set(organizer.plan(REGLA, true).moves.map((m) => m.fileId))
    const van = track.filter((t) => mueve.has(t.fileId)).length
    expect(van).toBeGreaterThan(0)
    expect(ordenar.length).toBe(4 - van)
    expect(rev.decidirN?.quien).toBe(4 - van)
    expect(ordenar.filter((c) => c.tipo === 'quien' && mueve.has(c.fileId))).toEqual([])
    // y «y N sin nombre» de Nombres oficiales
    expect(estadoNombres(db, [], SIN_CLAVES).unnamed).toBe(4)
  })

  it('sin nombre, con uno «dejado como está»: no lo cuenta ninguna pantalla (Nombres oficiales lo contaba)', () => {
    const uno = id('Varios/audio 1.mp3')
    dejarComoEsta(db, 'nombres', [uno])
    try {
      const inicio = nombres(db, dejadosDe(db, 'nombres')), oficiales = estadoNombres(db, [], SIN_CLAVES)
      expect([new TrackId(db, () => null, 'x').sinNombre().length, inicio.n! - (inicio.aparte ?? 0), oficiales.unnamed]).toEqual([3, 3, 3])
      // los que se pueden reconocer por cómo suenan son otra cuenta: los que no tienen artista o título, dejados o no
      expect(oficiales.reconocer).toBe(1)
    } finally { dejarComoEsta(db, 'nombres', [uno], false) }
  })

  it('nombres sin buscar: el Inicio y Nombres oficiales, con las reglas elegidas', () => {
    for (const reglas of [null, ['basura']]) {
      if (reglas) db.prepare("INSERT INTO settings (key, value) VALUES ('tidy.reglas', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").run(JSON.stringify(reglas))
      const e = estadoNombres(db, reglasGuardadas((k) => leerAjuste(db, k)), SIN_CLAVES)
      expect(internet(db, NADIE, SIN_CLAVES).n).toBe(e.temas)
    }
  })
})
