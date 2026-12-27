// Lo elegido a mano, los dos arreglos chicos que pidió la revisión de E199 (lo demás, en tests/elegido-a-mano.test.ts):
// 1) Duplicados y Organizar anotan como elegido solo lo que de verdad entró a la lista, como ya hacían los tags: antes anotaban todo
//    lo pedido, y una propuesta que PAILA tenía de antes para un tema que el pedido no sumó pasaba por elegida (y se volvía a tildar).
// 2) Una base a la que le falta la tabla de las marcas viejas (`revision_a_mano`) abre igual: la migración 70 la lee, y corre antes
//    que el repaso que la crea (core/db.ts). Sin audio: la base se arma con SQL.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { Changes } from '@paila/core/changes'
import { paraAplicar } from '@paila/core/aplicar'
import { armarRepetidos, cerrarArmado } from '@paila/core/revision-armar'
import { apagar, claveProp, sumadoAMano } from '@paila/core/revision-apagados'
import { MIGRATIONS } from '@paila/core/migrations'
import { proponerMover, proponerPapelera } from '@paila/core/propuestas'
import { guardarRepetidos } from '@paila/core/repetidos-guardados'
import type { DupGroup, DupItem } from '@paila/shared/types'

const TEMAS = ['A/uno.mp3', 'B/uno.mp3', 'A/dos.mp3', 'B/dos.mp3']
let abierta: { db: Db; dir: string } | null = null
afterEach(() => {
  const a = abierta
  abierta = null
  if (!a) return
  try { a.db.close() } catch { /* ya estaba cerrada (un test que falló a la mitad) */ }
  fs.rmSync(a.dir, { recursive: true, force: true })
})

/** Una base con dos pares de temas (sin archivos: nada de esto lee ni escribe audio). `archivo`: en el disco, para cerrarla y volver a abrirla. */
function base(archivo = false) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-elegido-entro-'))
  const donde = archivo ? path.join(dir, 'paila.db') : ':memory:'
  const db = openDb(donde)
  abierta = { db, dir }
  db.exec("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'PRUEBA', '', '2026-01-01T00:00:00.000Z')")
  db.exec("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '2026-01-01T00:00:00.000Z')")
  const poner = db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, codec, artist, title) VALUES (1, ?, 1000, 1000, 'musica', 'mp3', 'mp3', 'Artista', ?)")
  const id: Record<string, number> = {}
  for (const rel of TEMAS) id[rel] = Number(poner.run(rel, path.posix.basename(rel, '.mp3')).lastInsertRowid)
  return { db, dir, donde, id }
}
const cambiosDe = (db: Db, dir: string) => new Changes(db, () => null, 'ffmpeg-que-no-se-usa', path.join(dir, 'resguardo'))
/** Lo que la barra de arriba ofrece como «Para aplicar» (lo elegido) y lo que deja como «Ordenar propone» (lo que armó PAILA sola). */
const lista = (db: Db, dir: string) => paraAplicar(db, cambiosDe(db, dir)).map((c) => `${c.sola ? 'sola' : 'elegido'} ${c.field}:${c.fileId}`).sort()

describe('Duplicados y Organizar anotan como elegido solo lo que de verdad entró a la lista', () => {
  /** Los dos pares, guardados como los deja la búsqueda de Duplicados; y Ordenar, al entrar, propone sola las copias de B. */
  function conLoDeOrdenar() {
    const x = base()
    const item = (rel: string): DupItem => ({ id: x.id[rel], rel, ext: 'mp3', size: 1000, kbps: 128, duration: 1, grade: 'B', kind: 'musica' } as DupItem)
    const grupo = (n: string): DupGroup => ({ level: 'exact', label: 'exact', why: 'prueba', items: [item(`A/${n}.mp3`), item(`B/${n}.mp3`)], keep: x.id[`A/${n}.mp3`], similarity: null, warning: null })
    guardarRepetidos(x.db, [grupo('uno'), grupo('dos')])
    armarRepetidos(x.db)
    cerrarArmado({ db: x.db, organizer: null as never })
    return x
  }

  it('un repetido pedido que no entra (es la copia que se queda) no vuelve elegida, ni tildada, la propuesta que PAILA ya tenía de ese tema', () => {
    const { db, dir, id } = conLoDeOrdenar()
    const uno = id['B/uno.mp3'], dos = id['B/dos.mp3']
    apagar(db, [claveProp(dos, 'papelera')]) // la persona destilda una en Ordenar
    expect(lista(db, dir)).toEqual([`sola papelera:${uno}`])
    // un pedido de Duplicados que trae esos dos temas como «se queda» (y sin su grupo): no suma nada a la lista
    const pedido = [{ id: uno, kept: uno }, { id: dos, kept: dos }]
    const entraron = proponerPapelera(db, pedido, 'Duplicados')
    expect(entraron).toEqual([])
    sumadoAMano(db, { papelera: entraron }) // lo que hace la pantalla (ipc/aplicar.ts, propuestas:repetidos)
    expect(lista(db, dir)).toEqual([`sola papelera:${uno}`]) // nada elegido, y la destildada sigue destildada: Aplicar no la lleva
    // con lo que se anotaba antes (todo lo pedido), las dos pasaban por elegidas y la destildada volvía a tildarse
    sumadoAMano(db, { papelera: pedido.map((p) => p.id) })
    expect(lista(db, dir)).toEqual([`elegido papelera:${uno}`, `elegido papelera:${dos}`].sort())
  })

  it('proponer devuelve lo que quedó en la lista: no la copia que se queda ni un tema que ya está en la papelera', () => {
    const { db, dir, id } = base()
    db.prepare("UPDATE files SET trashed_at = '2026-01-02T00:00:00.000Z' WHERE id = ?").run(id['B/dos.mp3'])
    const pedido = [{ id: id['B/uno.mp3'], kept: id['A/uno.mp3'] }, { id: id['A/uno.mp3'], kept: id['A/uno.mp3'] }, { id: id['B/dos.mp3'], kept: id['A/dos.mp3'] }]
    expect(proponerPapelera(db, pedido, 'Duplicados')).toEqual([id['B/uno.mp3']])
    const mueve = (rel: string) => ({ fileId: id[rel], rootId: 1, from: rel, to: `Biblioteca/${rel}` })
    expect(proponerMover(db, [mueve('A/dos.mp3'), mueve('B/dos.mp3')])).toEqual([id['A/dos.mp3']])
    // volver a proponer lo mismo también cuenta: sigue en la lista
    expect(proponerMover(db, [mueve('A/dos.mp3')])).toEqual([id['A/dos.mp3']])
    sumadoAMano(db, { papelera: [id['B/uno.mp3']], mover: [id['A/dos.mp3']] })
    expect(lista(db, dir)).toEqual([`elegido mover:${id['A/dos.mp3']}`, `elegido papelera:${id['B/uno.mp3']}`])
  })

  it('las dos pantallas anotan lo que devolvió proponer, no lo pedido (core/carpetas-cuenta.ts y core/repetidos-guardados.ts)', () => {
    const ipc = fs.readFileSync(path.join(__dirname, '..', 'apps', 'paila', 'electron', 'ipc', 'aplicar.ts'), 'utf8')
    const carpetas = fs.readFileSync(path.join(__dirname, '..', 'packages', 'core', 'carpetas-cuenta.ts'), 'utf8')
    const repetidos = fs.readFileSync(path.join(__dirname, '..', 'packages', 'core', 'repetidos-guardados.ts'), 'utf8')
    expect(repetidos).toMatch(/const entraron = proponerPapelera\(db, [^\n]+\n\s*sumadoAMano\(db, \{ papelera: entraron \}\)/)
    expect(ipc).toMatch(/\bsumarCarpetas\(db, plan, conChoques\)/)
    expect(ipc).not.toMatch(/sumadoAMano\(/)
    expect(carpetas).toMatch(/const entraron = proponerMover\(db, [^\n]+\n\s*sumadoAMano\(db, \{ mover: entraron \}\)/)
    expect(ipc).toMatch(/\bsumarRepetidos\(db, items, grupo\)/)
    for (const f of [carpetas, repetidos]) expect(f.match(/sumadoAMano\(/g)).toHaveLength(1)
  })
})

describe('una base a la que le falta la tabla de las marcas viejas (revision_a_mano)', () => {
  // Pasó el 13/12 con otra tabla: dos ramas usaron el mismo número de migración y una base quedó sin la tabla de una de las dos.
  it('PAILA abre igual: la migración crea primero la tabla que le falta, y no inventa ninguna marca', () => {
    const v = MIGRATIONS.findIndex((m) => m.includes('CREATE TABLE IF NOT EXISTS elegido_a_mano'))
    const x = base(true)
    proponerPapelera(x.db, [{ id: x.id['B/uno.mp3'], kept: x.id['A/uno.mp3'] }], 'Duplicados')
    // como quedó la base de la versión anterior, y además sin la tabla de las marcas viejas
    x.db.exec(`DROP TABLE elegido_a_mano; DROP TABLE revision_a_mano; PRAGMA user_version = ${v}`)
    x.db.close()
    const db = openDb(x.donde) // la versión nueva la abre: corre la migración (antes: «no such table: revision_a_mano»)
    abierta = { db, dir: x.dir }
    expect((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(MIGRATIONS.length)
    // la tabla que crea es la de siempre (la de la v62), vacía
    expect(db.prepare("SELECT sql FROM sqlite_master WHERE name = 'revision_a_mano'").get()).toEqual({ sql: 'CREATE TABLE revision_a_mano (clave TEXT PRIMARY KEY, at TEXT NOT NULL)' })
    expect(MIGRATIONS.filter((m) => m.includes('CREATE TABLE IF NOT EXISTS revision_a_mano (clave TEXT PRIMARY KEY, at TEXT NOT NULL);'))).toHaveLength(2)
    expect(db.prepare('SELECT COUNT(*) AS n FROM elegido_a_mano').get()).toEqual({ n: 0 })
    // lo que había en la lista queda como «lo propone Ordenar», y lo que se elige de ahí en más se anota como siempre
    expect(lista(db, x.dir)).toEqual([`sola papelera:${x.id['B/uno.mp3']}`])
    sumadoAMano(db, { papelera: [x.id['B/uno.mp3']] })
    expect(lista(db, x.dir)).toEqual([`elegido papelera:${x.id['B/uno.mp3']}`])
  })

  it('hay una sola migración que arma `elegido_a_mano` desde las marcas viejas, y es la 70 (si al unir choca el número, se renumera)', () => {
    expect(MIGRATIONS.map((m, i) => (m.includes('JOIN revision_a_mano') ? i + 1 : 0)).filter(Boolean)).toEqual([70])
    // la 71 marca lo que ya estaba en la lista y solo podía haber elegido la persona (tests/barra-elegido.test.ts); ninguna otra la nombra
    expect(MIGRATIONS.map((m, i) => (m.includes('elegido_a_mano') ? i + 1 : 0)).filter(Boolean)).toEqual([70, 71])
  })
})
