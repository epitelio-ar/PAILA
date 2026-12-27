// Se aplica LO QUE SE VIO también si la lista cambia MIENTRAS corre el Aplicar (core/aplicar.ts, core/lista-vista.ts; revisión de los
// arreglos de la junta, N1). El Aplicar va por pasos (papelera → tags → mover → tapas) y antes comparaba una sola vez, al empezar: si
// durante la papelera Ordenar rearmaba su lista por atrás, el paso de los tags o el de las tapas escribía lo que hubiera en ese número,
// que nadie vio, sin avisar. Y «Tildarlos» (los restos sin tildar) iba por número, sin comparar (N2). Sin audio: la base se arma con
// SQL y las herramientas que tocan archivos son de mentira. Con archivos de verdad: tests/lista-vista-medio-archivos.test.ts.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { Changes } from '@paila/core/changes'
import { aplicarTodo, paraAplicar, tildarVistos, type AplicarDeps } from '@paila/core/aplicar'
import { exigirVistos, T } from '@paila/core/lista-vista'
import { proponerPapelera, proponerReemplazos, sacarPropuestas } from '@paila/core/propuestas'
import { propuestasRuta } from '@paila/core/propuestas-rutas'
import type { Visto } from '@paila/shared/types'
import { vistosDe } from '../apps/paila/ui/src/aplicarOpciones'
import { montar } from './barra-apretar'

const TEMAS = ['A/uno.mp3', 'B/uno.mp3', 'A/dos.mp3', 'B/dos.mp3', 'C/tres.mp3']
const abiertas: { db: Db; dir: string }[] = []
afterEach(() => { vi.unstubAllGlobals(); for (const a of abiertas.splice(0)) { a.db.close(); fs.rmSync(a.dir, { recursive: true, force: true }) } })
const leer = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8')

function base() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-lista-medio-'))
  const db = openDb(path.join(dir, 'paila.db'))
  abiertas.push({ db, dir })
  db.exec("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'PRUEBA', '', '2026-01-01T00:00:00.000Z')")
  db.exec("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '2026-01-01T00:00:00.000Z')")
  const poner = db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, codec, artist, title, genre) VALUES (1, ?, 1000, 1000, 'musica', 'mp3', 'mp3', 'Artista', ?, 'Rock')")
  const id: Record<string, number> = {}
  for (const rel of TEMAS) id[rel] = Number(poner.run(rel, path.posix.basename(rel, '.mp3')).lastInsertRowid)
  const changes = new Changes(db, () => null, 'ffmpeg-que-no-se-usa', path.join(dir, 'resguardo'))
  const tapa = (rel: string, ref: string) => db.prepare("INSERT INTO pending_changes (file_id, field, before, after, created_at) VALUES (?, 'cover', NULL, ?, '2026-12-01T10:00:00.000Z') ON CONFLICT (file_id, field) DO UPDATE SET after = excluded.after").run(id[rel], JSON.stringify({ mime: 'image/jpeg', ref }))
  return { db, id, changes, tapa, lista: () => paraAplicar(db, changes) }
}
type Base = ReturnType<typeof base>

/** Un Aplicar con herramientas de mentira. `enLaPapelera`: lo que pasa por atrás mientras corre ese paso; `enLosTags`, durante el de los tags. */
function aplicarCon(x: Base, enLaPapelera: () => void, enLosTags: () => void = () => {}) {
  const escritos: string[][] = []
  // lo mismo que hace Changes.apply al empezar (core/changes.ts): relee lo pendiente y se queda con esos números
  const crudo = x.db.prepare('SELECT p.id, f.rel_path AS rel, p.field, p.after FROM pending_changes p JOIN files f ON f.id = p.file_id')
  const apply = async (ids: number[]) => {
    const van = (crudo.all() as { id: number; rel: string; field: string; after: string }[]).filter((c) => ids.includes(c.id))
    if (van.length) escritos.push(van.map((c) => `${c.rel} ${c.field} ${c.after}`))
    enLosTags()
    return { batchId: null, applied: van.length, failed: [] }
  }
  Object.assign(x.changes, { apply })
  const trash = { trash: async () => { enLaPapelera(); return { moved: 0, failed: [], batchId: null, carpetas: [] } } }
  return { deps: { db: x.db, changes: x.changes, trash, organizer: null } as unknown as AplicarDeps, escritos }
}
/** Un repetido a la papelera (para que haya un paso antes de los tags) y un género elegido. */
function conRepetidoYGenero() {
  const x = base()
  proponerPapelera(x.db, [{ id: x.id['B/uno.mp3'], kept: x.id['A/uno.mp3'] }], 'Duplicados')
  x.changes.stage([x.id['A/dos.mp3']], 'genre', 'Cumbia')
  const foto = x.lista()
  return { x, foto, genero: foto.find((p) => p.field === 'genre')! }
}

describe('la lista cambia mientras corre el Aplicar', () => {
  it('el mismo número con otro valor: se vio «Cumbia» y durante la papelera pasa a «Latin»: no se escribe ninguno, y se avisa', async () => {
    const { x, foto } = conRepetidoYGenero()
    const { deps, escritos } = aplicarCon(x, () => x.changes.stageMany([{ id: x.id['A/dos.mp3'], field: 'genre', value: 'Latin' }]))
    const r = await aplicarTodo(deps, { vistos: vistosDe(foto) })
    expect(escritos).toEqual([])
    expect(r).toMatchObject({ cambiaron: 1, failed: [{ fileId: x.id['A/dos.mp3'], rel: 'A/dos.mp3', error: T.cambio }] })
    // lo nuevo sigue en la lista, sin marca de falla: nadie lo probó
    expect(x.lista().filter((p) => p.field === 'genre').map((p) => [p.after, p.error ?? null])).toEqual([['Latin', null]])
  })

  it('un número reusado: el género de «A/dos» sale y entra, con su número, el título de otro tema: no se escribe, y se avisa con el nombre que se vio', async () => {
    const { x, foto, genero } = conRepetidoYGenero()
    const { deps, escritos } = aplicarCon(x, () => { x.changes.discard([genero.id]); x.changes.stageMany([{ id: x.id['C/tres.mp3'], field: 'title', value: 'Otro título' }]) })
    const r = await aplicarTodo(deps, { vistos: vistosDe(foto) })
    expect(x.lista().find((p) => p.field === 'title')!.id).toBe(genero.id) // de verdad es el mismo número
    expect(escritos).toEqual([])
    expect(r).toMatchObject({ cambiaron: 1, failed: [{ rel: 'A/dos.mp3', error: T.cambio }] })
  })

  it('las tapas se comparan otra vez en su paso: cambió la imagen mientras se escribían los tags, y la tapa nueva no se pone', async () => {
    const x = base()
    x.changes.stage([x.id['A/dos.mp3']], 'genre', 'Cumbia')
    x.tapa('A/uno.mp3', 'aaa'); x.tapa('C/tres.mp3', 'ccc')
    const { deps, escritos } = aplicarCon(x, () => {}, () => { x.tapa('A/uno.mp3', 'bbb') })
    const r = await aplicarTodo(deps, { vistos: vistosDe(x.lista()) })
    expect(escritos).toEqual([['A/dos.mp3 genre Cumbia'], ['C/tres.mp3 cover {"mime":"image/jpeg","ref":"ccc"}']]) // lo que no cambió, sí
    expect(r).toMatchObject({ cambiaron: 1, failed: [{ rel: 'A/uno.mp3', error: T.cambio }] })
  })

  it('se suma a lo que ya había cambiado antes de empezar, y sin lista de vistos (herramientas) se cuida igual', async () => {
    const { x, foto } = conRepetidoYGenero()
    x.changes.stage([x.id['C/tres.mp3']], 'genre', 'Tango')
    const vistos = [...vistosDe(foto), { id: 999, huella: 'no-esta', fileId: x.id['B/dos.mp3'], rel: 'B/dos.mp3' }]
    const pisar = (value: string) => () => { x.changes.stageMany([{ id: x.id['A/dos.mp3'], field: 'genre', value }]) }
    const uno = aplicarCon(x, pisar('Latin'))
    expect((await aplicarTodo(uno.deps, { vistos })).cambiaron).toBe(2)
    const dos = aplicarCon(x, pisar('Salsa'))
    const r = await aplicarTodo(dos.deps)
    expect(dos.escritos).toEqual([['C/tres.mp3 genre Tango']])
    expect(r).toMatchObject({ cambiaron: 1, failed: [{ rel: 'A/dos.mp3', error: T.cambio }] })
  })

  it('si nada cambia se escribe todo y no se avisa nada; y lo de un tema que este Aplicar mandó a la papelera no es «cambió»', async () => {
    const { x } = conRepetidoYGenero()
    x.changes.stage([x.id['B/uno.mp3']], 'genre', 'Tango') // también tenía un cambio el repetido que se va
    const seVa = () => { x.db.prepare("UPDATE files SET trashed_at = '2026-12-01T10:00:00.000Z' WHERE id = ?").run(x.id['B/uno.mp3']); x.db.prepare('DELETE FROM pending_changes WHERE file_id = ?').run(x.id['B/uno.mp3']) } // core/trash.ts, logTrash
    const { deps, escritos } = aplicarCon(x, seVa)
    const r = await aplicarTodo(deps, { vistos: vistosDe(x.lista()) })
    expect(escritos).toEqual([['A/dos.mp3 genre Cumbia']])
    expect(r.failed).toEqual([])
    expect(r.cambiaron).toBeUndefined()
  })
})

describe('una falla se anota en el renglón que falló, no en el que hoy tiene su número', () => {
  /** Un reemplazo de Sonido que falla. Devuelve lo que falló y cómo quedó la lista. */
  async function reemplazoQueFalla(enElMedio: (x: Base) => void) {
    const x = base()
    proponerReemplazos(x.db, [{ fileId: x.id['A/uno.mp3'], archivo: 'C:/Bandeja/uno.flac', despues: 'A/uno.flac', frase: 'FLAC' }])
    const { deps } = aplicarCon(x, () => {})
    deps.reemplazar = async (props) => { enElMedio(x); return { hechos: 0, tanda: null, failed: props.map((p) => ({ p, error: 'estaba en uso' })) } }
    const r = await aplicarTodo(deps, { vistos: vistosDe(x.lista()) })
    return { failed: r.failed.map((f) => `${f.rel}: ${f.error}`), lista: x.lista().map((p) => `${p.id} ${p.rel} ${p.error ?? 'sin falla'}`) }
  }
  it('si sigue siendo el mismo, queda marcado con su motivo', async () => {
    expect(await reemplazoQueFalla(() => {})).toEqual({ failed: ['A/uno.mp3: estaba en uso'], lista: ['-1 A/uno.mp3 estaba en uso'] })
  })
  it('si el número se reusó en el medio, la falla se dice igual pero el renglón nuevo no queda marcado', async () => {
    const r = await reemplazoQueFalla((x) => { sacarPropuestas(x.db); proponerPapelera(x.db, [{ id: x.id['B/dos.mp3'], kept: x.id['A/dos.mp3'] }], 'Duplicados') })
    expect(r).toEqual({ failed: ['A/uno.mp3: estaba en uso'], lista: ['-1 B/dos.mp3 sin falla'] })
  })
})

describe('«Tildarlos» va con lo que se vio (N2)', () => {
  const resto = (x: Base, rel: string) => x.db.prepare("INSERT INTO propuestas_rutas (tipo, root_id, rel, dato, size, mtime, error, creada) VALUES ('limpieza', 1, ?, ?, 1, 1, NULL, '2026-12-01T10:00:00.000Z')").run(rel, JSON.stringify({ origen: 'organizar', que: 'documento', sinTildar: true }))
  const tildados = (x: Base) => propuestasRuta(x.db).filter((p) => !p.dato.sinTildar).map((p) => p.rel)
  /** Aprieta ese botón de la barra, contestada por lo mismo que corre la app (ipc/aplicar.ts, propuestas:tildar). Devuelve los carteles. */
  async function apretarTildarlos(x: Base, lista = x.lista()) {
    const tildarRestos = vi.fn(async (vistos: Visto[]) => { const cambiaron = tildarVistos(x.db, x.changes, exigirVistos(vistos)); return { pendientes: x.lista(), cambiaron } })
    const dispatchEvent = vi.fn()
    vi.stubGlobal('window', { paila: { tildarRestos }, dispatchEvent })
    const barra = montar({ pending: lista })
    await barra.apretar(/^2 archivos sueltos$/)
    await barra.apretar(/^Tildarlos para la papelera$/)
    await vi.waitFor(() => expect(dispatchEvent).toHaveBeenCalled()) // la barra relee la lista, haya tildado o no
    return barra.toasts()
  }

  it('con la lista al día tilda los que se ven, sin ningún cartel', async () => {
    const x = base()
    resto(x, 'A/librito.pdf'); resto(x, 'A/video.mp4')
    expect(await apretarTildarlos(x)).toEqual([])
    expect(tildados(x)).toEqual(['A/librito.pdf', 'A/video.mp4'])
  })
  it('con una lista vieja y el número reusado no tilda el que nadie vio, tilda el que sigue igual, y lo dice', async () => {
    const x = base()
    resto(x, 'A/librito.pdf'); resto(x, 'A/video.mp4')
    const vieja = x.lista()
    x.db.exec("DELETE FROM propuestas_rutas WHERE rel = 'A/video.mp4'"); resto(x, 'A/fotos de la familia.pdf')
    expect(x.lista().map((p) => p.id).sort()).toEqual(vieja.map((p) => p.id).sort()) // de verdad es el mismo número
    expect(await apretarTildarlos(x, vieja)).toEqual(['1 archivo no se tildó porque la lista cambió desde que la viste. Ya está al día: mirala de nuevo.'])
    expect(tildados(x)).toEqual(['A/librito.pdf'])
  })
  it('la app lo pide así: con la lista de vistos, y sin lista da error', () => {
    expect(leer('apps/paila/electron/ipc/aplicar.ts')).toContain("pedido('propuestas:tildar', (_e, vistos: unknown) => { const cambiaron = tildarVistos(db, changes, exigirVistos(vistos));")
  })
})
