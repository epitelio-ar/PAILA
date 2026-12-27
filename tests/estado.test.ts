// El estado de la colección (core/estado.ts; MASTERPLAN-5, etapa 1): cada parte sale de la base, no de marcas. Para cada una:
// hacer → baja a 0, deshacer → vuelve el número, rehacer → otra vez 0. Y "Dejar como está" queda en la base. Con archivos de verdad.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { Organizer } from '@paila/core/organizer'
import { Changes } from '@paila/core/changes'
import { Trash } from '@paila/core/trash'
import { Playlists } from '@paila/core/playlists'
import { OnlineCache } from '@paila/core/online/http'
import { cleanedRows, OfficialSearch, SIN_CLAVES } from '@paila/core/official-run'
import { artistKey, mainArtist, recKey } from '@paila/core/official-findings'
import { internet } from '@paila/core/estado-grupos'
import { guardarTapas } from '@paila/core/covers-guardadas'
import type { CoverProposal } from '@paila/shared/types'
import { planOrdenar } from '@paila/core/revision-armar'
import { sumadoAMano } from '@paila/core/revision-apagados'
import { albumGroups } from '@paila/core/albums'
import { coverFromBytes } from '@paila/core/tagio'
import { Estado, hayVeredicto, siguienteGrupo } from '@paila/core/estado'
import { guardarRegla, reglaElegida } from '@paila/core/estado-dejar'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
let dir: string, lib: Library, org: Organizer, ch: Changes, trash: Trash, estado: Estado
const M = (rel: string) => path.join(dir, 'M', ...rel.split('/'))
const tone = (rel: string, meta: Record<string, string>, freq = 440) => {
  fs.mkdirSync(path.dirname(M(rel)), { recursive: true })
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=1`, ...Object.entries(meta).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]), M(rel)])
}
const ids = new Map<string, number>() // por nombre de archivo de entrada (Organizar los mueve)
const idDe = (nombre: string) => ids.get(nombre) ?? (lib.db.prepare('SELECT id FROM files WHERE rel_path LIKE ?').get(`%${nombre}`) as { id: number }).id
/** Simula que PAILA ya escuchó todo (el análisis de verdad tarda): una fila vigente por tema, con su nota. */
const escuchar = (nota = 'A') => lib.db.prepare(
  `INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, grade, prints_at) SELECT id, 1, size, mtime, 'x', ?, 'x' FROM files WHERE true
   ON CONFLICT (file_id) DO UPDATE SET src_size = excluded.src_size, src_mtime = excluded.src_mtime`).run(nota)
const leer = async () => estado.listo()
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-estado-'))
  tone('Descargas/uno.mp3', { artist: 'La Renga', title: 'Uno', album: 'Disco A', date: '1996', track: '1' }, 300)
  tone('Descargas/dos.mp3', { artist: 'La Renga', title: 'Dos', album: 'Disco A', date: '1996', track: '2' }, 500)
  fs.copyFileSync(M('Descargas/uno.mp3'), M('Descargas/uno (1).mp3')) // la misma copia: un repetido seguro
  tone('Mezclas/sin artista.mp3', { title: 'Algo' }, 700)
  tone('Mezclas/roto.mp3', { artist: 'JosÃ© Feliciano', title: 'Feliz' }, 900) // letras rotas
  lib = new Library(path.join(dir, 'paila.db'), findFfprobe())
  await lib.addRoot(M(''), [{ rel: '', kind: 'musica' }])
  await lib.scan()
  const rootPath = (rid: number) => lib.roots().find((r) => r.id === rid)?.path ?? null
  org = new Organizer(lib.db, rootPath)
  ch = new Changes(lib.db, (i) => lib.trackPath(i), ffmpeg, path.join(dir, 'resguardo'))
  trash = new Trash(lib.db, rootPath, new Playlists(lib.db, (i) => lib.trackPath(i)))
  estado = new Estado(lib.db, { pathOf: (i) => lib.trackPath(i), organizer: org })
  for (const n of ['uno (1).mp3', 'Descargas/uno.mp3', 'dos.mp3', 'sin artista.mp3', 'roto.mp3']) ids.set(n, idDe(n))
  escuchar()
}, 60_000)
afterAll(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('estado de la colección: hacer, deshacer, rehacer', () => {
  it('sin veredicto con pocos datos, y los repetidos esperan a que PAILA termine de escuchar', () => {
    expect(hayVeredicto(49, 1000)).toBe(false)
    expect(hayVeredicto(50, 1000)).toBe(true)
    expect(hayVeredicto(3, 20)).toBe(true) // el 10 %
    lib.db.prepare('DELETE FROM analysis WHERE file_id = ?').run(idDe('dos.mp3'))
    const e = estado.leer()
    expect(e.grupos.repetidos).toMatchObject({ n: null, espera: 'escuchando' }) // 1 de 5 sin escuchar: más del 2 %
    escuchar()
  })

  it('repetidos: a la papelera baja a 0, restaurar lo vuelve a contar, y otra vez a la papelera', async () => {
    expect(estado.leer().grupos.repetidos.espera).toBe('calculando') // lee archivos: va aparte
    const copia = idDe('uno (1).mp3'), original = idDe('Descargas/uno.mp3')
    const antes = (await leer()).grupos.repetidos
    expect(antes.n).toBe(1)
    expect([[copia], [original]]).toContainEqual(antes.filas[0].ids) // una de las dos: la otra se queda
    const r = await trash.trash(antes.filas[0].ids, 'Duplicados')
    expect((await leer()).grupos.repetidos.n).toBe(0)
    await trash.restore(r.batchId!)
    expect((await leer()).grupos.repetidos.n).toBe(1)
    await trash.trash(antes.filas[0].ids, 'Duplicados')
    expect((await leer()).grupos.repetidos.n).toBe(0)
  }, 30_000)

  it('nombres: arreglar el artista baja, deshacerlo lo vuelve a contar, rehacer baja otra vez', async () => {
    const sin = idDe('sin artista.mp3')
    expect(estado.leer().grupos.nombres.filas.map((f) => f.ids[0]).sort()).toEqual([sin, idDe('roto.mp3')].sort())
    ch.stage([sin], 'artist', 'Alguien')
    await ch.apply()
    expect(estado.leer().grupos.nombres.n).toBe(1)
    await ch.undo(ch.batches()[0].batchId)
    expect(estado.leer().grupos.nombres.n).toBe(2)
    ch.stage([sin], 'artist', 'Alguien'); await ch.apply()
    expect(estado.leer().grupos.nombres.n).toBe(1)
  }, 30_000)

  it('internet: lo buscado no cuenta; si le cambiás el nombre, vuelve a contar (se busca con el nombre de hoy)', async () => {
    const cache = new OnlineCache(lib.db)
    const total = estado.leer().grupos.internet.n!
    expect(total).toBeGreaterThan(0)
    // la misma cuenta que la pantalla Completar desde internet (09/12): con una sola fuente contestada todavía falta la otra
    const search = (activas = SIN_CLAVES) => new OfficialSearch(lib.db, { ua: '', keys: () => ({}), activas })
    const faltan = (activas = SIN_CLAVES) => { const t = search(activas).todo(cleanedRows(lib.db)); return t.musicbrainz + t.deezer + t.discogs + t.acoustid + t.audd }
    const buscar = (fuente: 'musicbrainz' | 'deezer') => { for (const r of cleanedRows(lib.db)) if (r.artist?.trim() && r.title?.trim()) cache.put(fuente, recKey(r.artist, r.title), 'ok', []) }
    buscar('musicbrainz')
    for (const r of cleanedRows(lib.db)) if (r.artist?.trim()) cache.put('musicbrainz', artistKey(mainArtist(r.artist)), 'ok', [])
    expect(faltan()).toBeGreaterThan(0) // la pantalla: faltan las de Deezer
    expect(estado.leer().grupos.internet.n).toBe(total) // y el Inicio no dice "todo buscado" (lo decía: bastaba una fuente)
    expect(internet(lib.db, new Set(), { ...SIN_CLAVES, deezer: false }).n).toBe(0) // con Deezer apagado no queda nada, igual que en la pantalla
    expect(faltan({ ...SIN_CLAVES, deezer: false })).toBe(0)
    buscar('deezer')
    expect(faltan()).toBe(0)
    expect(estado.leer().grupos.internet.n).toBe(0)
    expect(internet(lib.db, new Set(), { ...SIN_CLAVES, discogs: true }).n).toBe(total) // con otra fuente prendida, vuelve a faltar ahí
    const dos = idDe('dos.mp3')
    ch.stage([dos], 'title', 'Dos (en vivo)'); await ch.apply()
    expect(estado.leer().grupos.internet.filas.map((f) => f.ids[0])).toEqual([dos])
    expect(faltan()).toBeGreaterThan(0)
    await ch.undo(ch.batches()[0].batchId)
    expect(estado.leer().grupos.internet.n).toBe(0)
    ch.stage([dos], 'title', 'Dos (en vivo)'); await ch.apply()
    expect(estado.leer().grupos.internet.n).toBe(1)
    escuchar()
  }, 30_000)

  it('carpetas: Organizar baja a 0, deshacerlo vuelve a decir cuántos están fuera, rehacer baja otra vez', async () => {
    const regla = reglaElegida(lib.db)
    expect(regla.dest).toBe('Biblioteca') // nunca se ordenó: la de fábrica
    const fuera = estado.leer().grupos.carpetas.n!
    expect(fuera).toBeGreaterThanOrEqual(3)
    expect(estado.leer().reglaGuardada).toBe(false)
    expect(estado.regla(regla).reglaGuardada).toBe(true) // la que la ventana recordaba de antes pasa a la base
    await org.apply(org.plan(regla))
    expect(estado.leer().grupos.carpetas.n).toBe(0)
    await org.undo(org.batches()[0].batchId)
    expect(estado.leer().grupos.carpetas.n).toBe(fuera)
    await org.apply(org.plan(regla))
    expect(estado.leer().grupos.carpetas.n).toBe(0)
    // otra regla elegida: se cuenta con esa
    guardarRegla(lib.db, { rule: '%genero%/%artista% - %titulo%', dest: 'Otra' })
    expect(estado.leer().grupos.carpetas.n).toBeGreaterThan(0)
    guardarRegla(lib.db, regla)
    expect(estado.leer().grupos.carpetas.n).toBe(0)
  }, 30_000)

  it('tapas: con una tapa para poner cuenta el disco; ponerla baja, deshacerla lo vuelve a contar', async () => {
    // con dos temas no es un disco: el tercero lo completa (y se va al terminar)
    const tercero = Number(lib.db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, codec, duration, artist, title, album, track) SELECT root_id, 'Descargas/tres.mp3', 1, 1, 'musica', 'mp3', 'mp3', 200, 'La Renga', 'Tres', 'Disco A', '3' FROM files LIMIT 1").run().lastInsertRowid)
    const disco = albumGroups(lib.db).find((g) => g.album === 'Disco A')!
    expect(estado.leer().grupos.tapas).toMatchObject({ n: 1, aparte: 1 }) // nunca revisado
    new OnlineCache(lib.db).put('tapas', `veredicto|${disco.key}`, 'ok', { poner: true })
    // «hay una para poner» sin la tapa guardada: no hay nada que ofrecer, sigue sin revisar (26/12)
    expect(estado.leer().grupos.tapas).toMatchObject({ n: 1, aparte: 1 })
    guardarTapas(lib.db, [{ key: disco.key, dir: disco.dir, artist: disco.artist, album: disco.album, fileIds: disco.tracks.map((t) => t.id), current: null, folderImage: null, state: 'falta', stagedCount: 0,
      proposed: { sha: 'abc', width: 1200, height: 1200, bytes: 1, source: 'Cover Art Archive' } }] as unknown as CoverProposal[], new Map())
    expect(estado.leer().grupos.tapas).toMatchObject({ n: 1, aparte: 0 })
    const poner = async () => { for (const t of disco.tracks.filter((x) => x.id !== tercero)) ch.stage([t.id], 'cover', coverFromBytes(PNG)); await ch.apply() }
    await poner()
    expect(estado.leer().grupos.tapas.n).toBe(0)
    await ch.undo(ch.batches()[0].batchId)
    expect(estado.leer().grupos.tapas.n).toBe(1)
    await poner()
    expect(estado.leer().grupos.tapas.n).toBe(0)
    lib.db.prepare('DELETE FROM files WHERE id = ?').run(tercero)
    escuchar()
  }, 30_000)

  it('suena mal: cuenta las notas D y F; "Dejar como está" lo saca, queda en la base, y se puede volver a contar', () => {
    const f = idDe('roto.mp3')
    lib.db.prepare("UPDATE analysis SET grade = 'F' WHERE file_id = ?").run(f)
    expect(estado.leer().grupos.sonido).toMatchObject({ n: 1, dejados: 0 })
    expect(estado.dejar('sonido', [f]).grupos.sonido).toMatchObject({ n: 0, dejados: 1 })
    // otra ventana (o la base traída a otra compu) ve lo mismo: no es una marca de la pantalla
    expect(new Estado(lib.db, { pathOf: () => null, organizer: org }).leer().grupos.sonido.n).toBe(0)
    expect(estado.dejar('sonido', [f], false).grupos.sonido.n).toBe(1)
    expect(siguienteGrupo(estado.leer())).toBe('internet') // lo que sigue: el tema que cambió de nombre, sin buscar
  })

  it('"Dejar como está" en carpetas: Organizar ya no lo mueve, y no vuelve a contar', async () => {
    guardarRegla(lib.db, { rule: '%genero%/%artista% - %titulo%', dest: 'Otra' })
    const antes = estado.leer().grupos.carpetas
    const uno = antes.filas[0].ids[0]
    const despues = estado.dejar('carpetas', [uno]).grupos.carpetas
    expect(despues.n).toBe(antes.n! - 1)
    expect(org.plan(reglaElegida(lib.db)).skipped.find((s) => s.fileId === uno)?.reason).toMatch(/dejaste como está/)
    expect(() => estado.dejar('otra cosa' as never, [uno])).toThrow(/desconocida/)
    // una regla rota no deja al Inicio sin las otras partes
    const e = estado.regla({ rule: '%nada%/%titulo%', dest: 'X' })
    expect(e.grupos.carpetas).toMatchObject({ n: null, espera: 'error', error: expect.stringMatching(/%nada%/) })
    expect(e.grupos.nombres.n).toBe(1)
  })
})

// Diagnóstico del autor (05/12): con el análisis corriendo, la ventana pedía el estado con cada tema y contarlo todo (el plan de
// Organizar, las carpetas del disco) frenaba el proceso principal: con 5.000 temas PAILA quedaba clavada. Con respiro, lo que
// PAILA hace sola se cuenta como mucho una vez por respiro; lo que hacés vos, siempre en el momento.
describe('estado de la colección: respiro mientras PAILA analiza', () => {
  it('lo que escucha PAILA espera el respiro (y avisa al terminarlo); lo que hacés vos se cuenta al toque', async () => {
    let t = 1_000_000
    let avisos = 0
    const e = new Estado(lib.db, { pathOf: (i) => lib.trackPath(i), organizer: org, respiro: 30_000, ahora: () => t, onCambio: () => { avisos++ } })
    await e.listo() // los repetidos de una ventana nueva se calculan aparte y avisan al terminar
    avisos = 0
    const f = idDe('dos.mp3')
    lib.db.prepare("UPDATE analysis SET grade = 'A' WHERE file_id = ?").run(f)
    e.dejar('sonido', [f], false)
    const antes = e.leer().grupos.sonido.n!
    // el análisis le pone una F: sin respiro, se contaría ya
    lib.db.prepare("UPDATE analysis SET grade = 'F' WHERE file_id = ?").run(f)
    lib.db.prepare("UPDATE files SET probed_at = 'z' WHERE id = ?").run(f) // cambia la firma, como cada tema analizado
    t += 5_000
    expect(e.leer().grupos.sonido.n).toBe(antes) // lo último, sin volver a contar
    await new Promise((r) => setTimeout(r, 30))
    expect(avisos).toBe(0) // el aviso va recién al terminar el respiro (falta ~25 s de verdad: no llega en el test)
    t += 30_000
    expect(e.leer().grupos.sonido.n).toBe(antes + 1) // pasado el respiro, cuenta
    // "Dejar como está" (algo tuyo) cuenta en el momento, aunque no haya pasado el respiro
    t += 1_000
    expect(e.dejar('sonido', [f]).grupos.sonido.n).toBe(antes)
    lib.db.prepare("UPDATE analysis SET grade = 'A' WHERE file_id = ?").run(f)
    e.dejar('sonido', [f], false)
  })

  it('cuando termina de escuchar no espera el respiro: el Inicio seguía 30 s en «0 de 14 temas» con todo escuchado (26/12)', () => {
    const f = idDe('dos.mp3'), t = 1_000_000
    let analizando = true
    const fila = lib.db.prepare('SELECT * FROM analysis WHERE file_id = ?').get(f) as Record<string, string | number | null>
    lib.db.prepare('DELETE FROM analysis WHERE file_id = ?').run(f) // vuelve a la cola
    const e = new Estado(lib.db, { pathOf: (i) => lib.trackPath(i), organizer: org, respiro: 30_000, trabajando: () => analizando, ahora: () => t, onCambio: () => {} })
    const { total, escuchados } = e.leer()
    expect(escuchados).toBe(total - 1)
    lib.db.prepare(`INSERT INTO analysis (${Object.keys(fila).join(', ')}) VALUES (${Object.keys(fila).map(() => '?').join(', ')})`).run(...Object.values(fila))
    expect(e.leer().escuchados).toBe(total - 1) // sigue analizando: va lo último
    analizando = false
    expect(e.leer().escuchados).toBe(total) // con el reloj quieto: sin esperar nada
  })

  it('pasado el respiro avisa a la ventana para que pida de nuevo', async () => {
    let avisos = 0
    // reloj quieto: con la PC cargada, entre listo() y leer() pasaban más de 40 ms reales, el respiro ya había terminado,
    // se contaba en el momento y no quedaba aviso programado (falló en el verificar del 05/12)
    const t = 1_000_000
    const e = new Estado(lib.db, { pathOf: (i) => lib.trackPath(i), organizer: org, respiro: 40, ahora: () => t, onCambio: () => { avisos++ } })
    await e.listo()
    avisos = 0
    lib.db.prepare("UPDATE files SET probed_at = 'zz' WHERE id = ?").run(idDe('dos.mp3'))
    e.leer() // dentro del respiro: queda programado el aviso
    e.leer() // un solo aviso, aunque pida varias veces
    await vi.waitFor(() => expect(avisos).toBe(1), { timeout: 5000 })
    await new Promise((r) => setTimeout(r, 100))
    expect(avisos).toBe(1)
  })

  it('carpetas: el Inicio cuenta sobre cómo va a quedar el artista que elegiste (09/12), y lo que PAILA propone sola no lo cambia (27/12)', () => {
    guardarRegla(lib.db, { rule: '%artista%/%titulo%', dest: 'Biblioteca' })
    const e = new Estado(lib.db, { pathOf: (i) => lib.trackPath(i), organizer: org })
    const antes = e.leer().grupos.carpetas.n!
    ch.stage([idDe('dos.mp3')], 'artist', 'Otro Artista Distinto')
    const fila = () => e.leer().grupos.carpetas.filas.find((f) => f.ids[0] === idDe('dos.mp3'))?.detalle
    // PAILA lo propuso sola: lo cuenta Ordenar, que es donde se aplica
    expect(fila()).not.toContain('Otro Artista Distinto')
    sumadoAMano(lib.db, { cambios: [{ id: idDe('dos.mp3'), field: 'artist' }] })
    const g = e.leer().grupos.carpetas
    expect(g.n).toBe(planOrdenar({ db: lib.db, organizer: org }).moves.length)
    // y adónde va: a la carpeta del artista que va a quedar (con los tags de hoy, como contaba antes el Inicio, iba a la del viejo)
    const hoy = org.plan(reglaElegida(lib.db)).moves.find((m) => m.fileId === idDe('dos.mp3'))?.to ?? ''
    expect(hoy).not.toContain('Otro Artista Distinto')
    expect(g.filas.find((f) => f.ids[0] === idDe('dos.mp3'))?.detalle).toContain('Otro Artista Distinto')
    ch.discard()
    expect(e.leer().grupos.carpetas.n).toBe(antes)
  })
})
