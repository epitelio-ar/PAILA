// «Esto lo eligió la persona» vale solo para la propuesta concreta que eligió (core/revision-apagados.ts). Pasó el 23/12: sumó 7
// repetidos en Duplicados, los descartó con «Descartar todo» y, al entrar a Ordenar, PAILA los volvió a proponer sola; la marca
// vieja seguía guardada y todas las pantallas decían «Para aplicar: 7 en 7 temas», con Aplicar en verde, sobre algo que él había
// descartado. Acá: una marca muere con su propuesta (descartada, sacada, aplicada, pisada con otro contenido), lo que se eligió y
// sigue pendiente sobrevive a que Ordenar se rearme, y lo destildado sigue destildado. Sin audio: la base se arma con SQL.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { Changes } from '@paila/core/changes'
import { descartar, paraAplicar } from '@paila/core/aplicar'
import { armarCarpetas, armarRepetidos, cerrarArmado, elegirCarpetas } from '@paila/core/revision-armar'
import { aMano, apagar, claveCambio, claveProp, sumadoAMano } from '@paila/core/revision-apagados'
import { MIGRATIONS } from '@paila/core/migrations'
import { proponerMover, proponerPapelera, sacarPropuestas } from '@paila/core/propuestas'
import { guardarRepetidos } from '@paila/core/repetidos-guardados'
import { CRITERIO } from '@paila/core/identidad/politica' // las propuestas de repetidos con otro criterio se retiran (core/propuestas.ts): acá se prueban las marcas
import { leerRevision } from '@paila/core/revision'
import { esDeOrdenar, type DupGroup, type DupItem, type OrganizePlan } from '@paila/shared/types'
import { elegidosEnOrdenar } from '../apps/paila/ui/src/ordenarAplicar'

const REGLA = { rule: '%artista%/%titulo%', dest: 'Biblioteca' } // idioma-ok: una regla de prueba

interface Base { db: Db; changes: Changes; dir: string; id: Record<string, number> }
let b: Base | null = null
afterEach(() => { if (b) { b.db.close(); fs.rmSync(b.dir, { recursive: true, force: true }); b = null } })

/** Una base con esos temas (sin archivos: nada de esto lee ni escribe audio). */
function base(temas: string[]): Base {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-elegido-'))
  const db = openDb(':memory:')
  db.exec("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'PRUEBA', '', '2026-01-01T00:00:00.000Z')")
  db.exec("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '2026-01-01T00:00:00.000Z')")
  const poner = db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, codec, artist, title) VALUES (1, ?, 1000, 1000, 'musica', 'mp3', 'mp3', 'Artista', ?)")
  const id: Record<string, number> = {}
  for (const rel of temas) id[rel] = Number(poner.run(rel, path.posix.basename(rel, '.mp3')).lastInsertRowid)
  const changes = new Changes(db, () => null, 'ffmpeg-que-no-se-usa', path.join(dir, 'resguardo'))
  return { db, changes, dir, id }
}
const item = (id: number, rel: string): DupItem => ({ id, rel, ext: 'mp3', size: 1000, kbps: 128, duration: 1, grade: 'B', kind: 'musica' } as DupItem)
const grupo = (items: DupItem[], keep: number): DupGroup => ({ level: 'exact', label: 'exact', why: 'prueba', items, keep, similarity: null, warning: null })
const lista = (x: Base) => paraAplicar(x.db, x.changes)
/** Lo que la barra de arriba ofrece como «Para aplicar» (lo elegido) y lo que deja como «Ordenar propone» (lo que armó PAILA sola). */
const elegidos = (x: Base) => lista(x).filter((c) => !c.sola).map((c) => `${c.field}:${c.fileId}`).sort()
const solas = (x: Base) => lista(x).filter((c) => c.sola).map((c) => `${c.field}:${c.fileId}`).sort()
/** Lo que hace Ordenar al entrar, sin los nombres: los repetidos comprobados, las carpetas y la limpieza del final. */
const entrarAOrdenar = (x: Base, plan?: OrganizePlan) => { armarRepetidos(x.db); cerrarArmado({ db: x.db, organizer: null as never }, plan) }
const plan = (moves: { fileId: number; from: string; to: string }[]): OrganizePlan => ({ moves: moves.map((m) => ({ ...m, rootId: 1 })), clashes: [], extras: [] } as unknown as OrganizePlan)

/** Dos pares de repetidos comprobados, guardados como los deja la búsqueda de Duplicados. */
function conRepetidos(): Base & { copias: number[] } {
  const x = base(['A/uno.mp3', 'B/uno.mp3', 'A/dos.mp3', 'B/dos.mp3'])
  const { id } = x
  guardarRepetidos(x.db, [grupo([item(id['A/uno.mp3'], 'A/uno.mp3'), item(id['B/uno.mp3'], 'B/uno.mp3')], id['A/uno.mp3']),
    grupo([item(id['A/dos.mp3'], 'A/dos.mp3'), item(id['B/dos.mp3'], 'B/dos.mp3')], id['A/dos.mp3'])])
  return { ...x, copias: [id['B/uno.mp3'], id['B/dos.mp3']] }
}
/** «Sumar N archivos a lo que vas a aplicar», en Duplicados (ipc/aplicar.ts, propuestas:repetidos). */
function sumarEnDuplicados(x: Base & { copias: number[] }) {
  const { id } = x
  proponerPapelera(x.db, [{ id: id['B/uno.mp3'], kept: id['A/uno.mp3'] }, { id: id['B/dos.mp3'], kept: id['A/dos.mp3'] }], 'Duplicados', Object.values(id))
  sumadoAMano(x.db, { papelera: x.copias })
}

describe('una marca vieja no vuelve «elegido» lo que PAILA propone sola', () => {
  it('sumar repetidos en Duplicados, «Descartar todo» y entrar a Ordenar: los propone PAILA, nadie los eligió (lo del 23/12)', () => {
    const x = conRepetidos(); b = x
    sumarEnDuplicados(x)
    expect(elegidos(x)).toEqual(x.copias.map((c) => `papelera:${c}`).sort())
    descartar(x.db, x.changes) // «Descartar todo», en la barra de arriba
    expect(lista(x)).toEqual([])
    entrarAOrdenar(x)
    // están de nuevo en la lista, pero como lo que arma Ordenar sola: la barra no los ofrece como «Para aplicar»
    expect(solas(x)).toEqual(x.copias.map((c) => `papelera:${c}`).sort())
    expect(elegidos(x)).toEqual([])
    // y entrar otra vez (la limpieza del final ya pasó) no cambia nada
    entrarAOrdenar(x)
    expect(elegidos(x)).toEqual([])
  })

  it('sacarlos de la lista desde su pantalla (o descartar esos solos) también termina la elección', () => {
    const x = conRepetidos(); b = x
    sumarEnDuplicados(x)
    sacarPropuestas(x.db, { tipo: 'papelera', fileIds: [x.copias[0]] }) // «Dejar como está» o «Sacar de la lista», en Duplicados
    descartar(x.db, x.changes, lista(x).filter((c) => c.fileId === x.copias[1]).map((c) => c.id)) // descartar por número
    armarRepetidos(x.db)
    expect(solas(x)).toEqual(x.copias.map((c) => `papelera:${c}`).sort())
    expect(elegidos(x)).toEqual([])
  })

  it('un tema que salió de la base y volvió (se aplicó y se deshizo) tampoco arrastra la marca', () => {
    const x = conRepetidos(); b = x
    sumarEnDuplicados(x)
    // lo que hace la papelera al aplicar (core/trash.ts): el tema queda marcado y su propuesta sale
    for (const c of x.copias) { x.db.prepare("UPDATE files SET trashed_at = '2026-01-02T00:00:00.000Z' WHERE id = ?").run(c); x.db.prepare('DELETE FROM propuestas WHERE file_id = ?').run(c) }
    // y lo que hace deshacer desde el Historial: vuelve a estar
    for (const c of x.copias) x.db.prepare('UPDATE files SET trashed_at = NULL WHERE id = ?').run(c)
    entrarAOrdenar(x)
    expect(solas(x)).toEqual(x.copias.map((c) => `papelera:${c}`).sort())
    expect(elegidos(x)).toEqual([])
  })

  it('un cambio de tags elegido a mano y descartado: si PAILA lo propone después, es de ella', () => {
    const x = base(['A/uno.mp3']); b = x
    const uno = x.id['A/uno.mp3']
    x.changes.stageMany([{ id: uno, field: 'title', value: 'Uno (vivo)' }])
    sumadoAMano(x.db, { cambios: [{ id: uno, field: 'title' }] }) // escrito en la ficha
    expect(elegidos(x)).toEqual([`title:${uno}`])
    x.changes.discard()
    x.changes.stageMany([{ id: uno, field: 'title', value: 'Uno (vivo)' }]) // lo que hace Ordenar con las reglas de nombres
    expect(solas(x)).toEqual([`title:${uno}`])
    expect(elegidos(x)).toEqual([])
  })

  it('avisar «elegido» de algo que no quedó en la lista no deja una marca esperando', () => {
    const x = base(['A/uno.mp3']); b = x
    const uno = x.id['A/uno.mp3']
    // el valor escrito a mano es el que ya tiene: no queda ningún cambio, pero la pantalla avisa igual (ipc/tags.ts)
    x.changes.stageMany([{ id: uno, field: 'title', value: 'uno' }])
    sumadoAMano(x.db, { cambios: [{ id: uno, field: 'title' }], papelera: [uno], mover: [uno] })
    expect(lista(x)).toEqual([])
    x.changes.stageMany([{ id: uno, field: 'title', value: 'Uno' }])
    proponerMover(x.db, [{ fileId: uno, rootId: 1, from: 'A/uno.mp3', to: 'Biblioteca/Artista/uno.mp3' } as never])
    expect(solas(x)).toEqual([`mover:${uno}`, `title:${uno}`])
    expect(elegidos(x)).toEqual([])
  })

  it('si PAILA pisa lo elegido con otro valor, ya no es lo que eligió la persona (ni aunque después vuelva al mismo)', () => {
    const x = base(['A/uno.mp3']); b = x
    const uno = x.id['A/uno.mp3']
    x.changes.stageMany([{ id: uno, field: 'title', value: 'A mano' }])
    sumadoAMano(x.db, { cambios: [{ id: uno, field: 'title' }] })
    x.changes.stageMany([{ id: uno, field: 'title', value: 'De PAILA' }])
    expect(elegidos(x)).toEqual([])
    x.changes.stageMany([{ id: uno, field: 'title', value: 'A mano' }])
    expect(elegidos(x)).toEqual([])
    expect(solas(x)).toEqual([`title:${uno}`])
  })
})

describe('lo que la persona eligió y sigue pendiente no se pierde cuando Ordenar se rearma', () => {
  it('los repetidos sumados en Duplicados siguen elegidos después de entrar a Ordenar', () => {
    const x = conRepetidos(); b = x
    sumarEnDuplicados(x)
    entrarAOrdenar(x); entrarAOrdenar(x)
    expect(elegidos(x)).toEqual(x.copias.map((c) => `papelera:${c}`).sort())
    expect(solas(x)).toEqual([])
  })

  it('lo sumado en Organizar sigue elegido si Ordenar lo manda al mismo lugar; si cambia el lugar o ya no se mueve, no', () => {
    const x = base(['A/uno.mp3', 'A/dos.mp3', 'A/tres.mp3']); b = x
    const [uno, dos, tres] = [x.id['A/uno.mp3'], x.id['A/dos.mp3'], x.id['A/tres.mp3']]
    elegirCarpetas({ db: x.db, organizer: null as never }, REGLA, false)
    const moves = [{ fileId: uno, from: 'A/uno.mp3', to: 'Biblioteca/Artista/uno.mp3' }, { fileId: dos, from: 'A/dos.mp3', to: 'Biblioteca/Artista/dos.mp3' },
      { fileId: tres, from: 'A/tres.mp3', to: 'Biblioteca/Artista/tres.mp3' }]
    // «Sumar N temas», en Organizar (ipc/aplicar.ts, propuestas:mover)
    proponerMover(x.db, plan(moves).moves)
    sumadoAMano(x.db, { mover: [uno, dos, tres] })
    expect(elegidos(x)).toEqual([`mover:${dos}`, `mover:${tres}`, `mover:${uno}`].sort())
    // Ordenar recalcula las carpetas: uno va al mismo lugar, dos a otro (le cambió el nombre) y tres ya no se mueve
    armarCarpetas({ db: x.db, organizer: null as never }, plan([moves[0], { ...moves[1], to: 'Biblioteca/Otro/dos.mp3' }]))
    expect(elegidos(x)).toEqual([`mover:${uno}`])
    expect(solas(x)).toEqual([`mover:${dos}`])
    // y si después vuelve al lugar de antes, sigue siendo de PAILA: la elección terminó cuando cambió
    armarCarpetas({ db: x.db, organizer: null as never }, plan(moves))
    expect(elegidos(x)).toEqual([`mover:${uno}`])
    expect(solas(x)).toEqual([`mover:${dos}`, `mover:${tres}`].sort())
  })

  it('volver a proponer lo mismo no le saca la marca a un cambio de tags elegido a mano', () => {
    const x = base(['A/uno.mp3']); b = x
    const uno = x.id['A/uno.mp3']
    x.changes.stageMany([{ id: uno, field: 'title', value: 'A mano' }])
    sumadoAMano(x.db, { cambios: [{ id: uno, field: 'title' }] })
    x.changes.stageMany([{ id: uno, field: 'title', value: 'A mano' }])
    expect(elegidos(x)).toEqual([`title:${uno}`])
  })
})

describe('lo destildado en Ordenar sigue destildado (al revés que lo elegido: quedarse de más no aplica nada)', () => {
  it('destildar un repetido, descartar todo y entrar a Ordenar: vuelve a la lista sin tildar, y Aplicar no lo lleva', () => {
    const x = conRepetidos(); b = x
    entrarAOrdenar(x)
    apagar(x.db, [claveProp(x.copias[0], 'papelera')])
    expect(solas(x)).toEqual([`papelera:${x.copias[1]}`])
    descartar(x.db, x.changes)
    entrarAOrdenar(x)
    expect(solas(x)).toEqual([`papelera:${x.copias[1]}`])
    expect(elegidos(x)).toEqual([])
    expect(x.db.prepare("SELECT COUNT(*) AS n FROM propuestas WHERE tipo = 'papelera'").get()).toEqual({ n: 2 })
  })
})

describe('las pantallas anotan como elegido lo que de verdad entró', () => {
  it('lo pedido que quedó retenido «para mirar a mano» no vuelve elegido (ni tildado) el cambio que PAILA ya tenía armado', () => {
    const x = base(['A/uno.mp3']); b = x
    const uno = x.id['A/uno.mp3']
    // Ordenar, con internet, sumó un género dudoso sin tildar (core/revision-internet.ts)
    x.changes.stageMany([{ id: uno, field: 'genre', value: 'Rock' }], 'internet')
    apagar(x.db, [claveCambio(uno, 'genre')])
    // la persona pide otro en Géneros: del mismo nivel de confianza, no pisa al primero y queda para mirar a mano (core/confianza.ts)
    expect(x.changes.stageMany([{ id: uno, field: 'genre', value: 'Pop' }], 'generos')).toEqual({ staged: 0, held: 1, skipped: 0 })
    expect(x.changes.armados).toEqual([])
    sumadoAMano(x.db, { cambios: x.changes.armados }) // lo que hacen las pantallas (ipc/genres.ts, ipc/tags.ts)
    expect(lista(x)).toEqual([]) // sigue destildado: Aplicar no lo lleva
    expect([...aMano(x.db)]).toEqual([])
    // y lo que sí entra queda anotado
    expect(x.changes.stage([uno], 'title', 'Uno (vivo)', 'mano')).toEqual({ staged: 1, held: 0, skipped: 0 })
    expect(x.changes.armados).toEqual([{ id: uno, field: 'title' }])
    sumadoAMano(x.db, { cambios: x.changes.armados })
    expect(elegidos(x)).toEqual([`title:${uno}`])
  })
})

describe('la marca se va con su propuesta, la borre quien la borre', () => {
  it('descartar, sacar el tema de la base o aplicar el cambio no dejan marcas sueltas', () => {
    const x = conRepetidos(); b = x
    const uno = x.id['A/uno.mp3']
    sumarEnDuplicados(x)
    x.changes.stageMany([{ id: uno, field: 'title', value: 'Uno (vivo)' }])
    sumadoAMano(x.db, { cambios: x.changes.armados })
    const marcas = () => (x.db.prepare('SELECT COUNT(*) AS n FROM elegido_a_mano').get() as { n: number }).n
    expect(marcas()).toBe(3)
    x.db.prepare('DELETE FROM files WHERE id = ?').run(x.copias[0]) // el tema ya no está en la base (se sacó su carpeta)
    expect(marcas()).toBe(2)
    x.db.prepare('DELETE FROM pending_changes WHERE file_id = ?').run(uno) // lo que hace Aplicar al terminar de escribir un cambio
    expect(marcas()).toBe(1)
    descartar(x.db, x.changes)
    expect(marcas()).toBe(0)
  })
})

describe('una base que ya traía marcas de las viejas (revision_a_mano)', () => {
  // Como queda la base de alguien que usó la versión anterior: se arma con todo, se le saca lo de esta versión y se vuelve a abrir.
  function baseVieja(armar: (db: Db, id: Record<string, number>) => void) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-elegido-vieja-'))
    const archivo = path.join(dir, 'paila.db')
    const v = MIGRATIONS.findIndex((m) => m.includes('CREATE TABLE IF NOT EXISTS elegido_a_mano'))
    expect(v).toBeGreaterThan(0)
    let db = openDb(archivo)
    db.exec("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'PRUEBA', '', '2026-01-01T00:00:00.000Z')")
    db.exec("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '2026-01-01T00:00:00.000Z')")
    const poner = db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, codec, artist, title) VALUES (1, ?, 1000, 1000, 'musica', 'mp3', 'mp3', 'Artista', ?)")
    const id: Record<string, number> = {}
    for (const n of ['a', 'b', 'c', 'd', 'e']) id[n] = Number(poner.run(`A/${n}.mp3`, n).lastInsertRowid)
    armar(db, id)
    db.exec(`DROP TABLE elegido_a_mano; PRAGMA user_version = ${v}`)
    db.close()
    db = openDb(archivo) // la versión nueva la abre: corre la migración
    const changes = new Changes(db, () => null, 'ffmpeg-que-no-se-usa', path.join(dir, 'resguardo'))
    b = { db, changes, dir, id }
    return b
  }
  const ANTES = '2026-12-01T10:00:00.000Z', DESPUES = '2026-12-01T10:05:00.000Z'
  const propuesta = (db: Db, fileId: number, tipo: string, despues: string | null, dato: object, creada: string) =>
    db.prepare('INSERT INTO propuestas (tipo, file_id, antes, despues, dato, size, mtime, error, creada) VALUES (?, ?, ?, ?, ?, 1000, 1000, NULL, ?)').run(tipo, fileId, 'x', despues, JSON.stringify(dato), creada)
  const marca = (db: Db, clave: string, at: string) => db.prepare('INSERT INTO revision_a_mano (clave, at) VALUES (?, ?)').run(clave, at)

  it('pasa la marca hecha sobre la propuesta que está hoy; la que es anterior a la propuesta, no (lo del 23/12)', () => {
    const x = baseVieja((db, id) => {
      // elegida en Duplicados y sin aplicar: la marca se hizo justo después de la propuesta
      propuesta(db, id.a, 'papelera', null, { kept: id.e, motivo: 'Duplicados', criterio: CRITERIO }, ANTES); marca(db, claveProp(id.a, 'papelera'), ANTES)
      // elegida, descartada y vuelta a proponer por Ordenar: la marca es más vieja que la propuesta
      propuesta(db, id.b, 'papelera', null, { kept: id.e, motivo: 'Duplicados', criterio: CRITERIO }, DESPUES); marca(db, claveProp(id.b, 'papelera'), ANTES)
      // una marca de algo que ya no está en la lista
      marca(db, claveProp(id.c, 'papelera'), ANTES)
      // un cambio de tags elegido a mano y otro que PAILA volvió a armar después de la marca
      const cambio = db.prepare('INSERT INTO pending_changes (file_id, field, before, after, created_at) VALUES (?, ?, ?, ?, ?)')
      cambio.run(id.c, 'title', 'c', 'C a mano', ANTES); marca(db, claveCambio(id.c, 'title'), DESPUES)
      cambio.run(id.d, 'title', 'd', 'D de PAILA', DESPUES); marca(db, claveCambio(id.d, 'title'), ANTES)
    })
    expect(elegidos(x)).toEqual([`papelera:${x.id.a}`, `title:${x.id.c}`].sort())
    // lo demás no se pierde: sigue en la lista, como lo que propone Ordenar
    expect(solas(x)).toEqual([`papelera:${x.id.b}`, `title:${x.id.d}`].sort())
    // y volver a correr la migración (se puede: db.ts, repasar) no cambia nada
    x.db.exec(MIGRATIONS.find((m) => m.includes('CREATE TABLE IF NOT EXISTS elegido_a_mano'))!)
    expect(elegidos(x)).toEqual([`papelera:${x.id.a}`, `title:${x.id.c}`].sort())
  })
})

describe('la página de Ordenar y las barras cuentan lo mismo', () => {
  // En la misma pantalla, «Ordenar» decía 516 en la barra del costado y la página «PAILA propone 523 cambios»: la página sumaba
  // lo que propone PAILA con lo elegido a mano, y la barra no. Ahora la página dice las dos cosas, cada una con su número.
  it('lo que propone PAILA es un número y lo elegido a mano es otro, los mismos en la página y en las barras', () => {
    const x = conRepetidos(); b = x
    const { id } = x
    entrarAOrdenar(x) // PAILA arma sola los dos repetidos
    x.changes.stageMany([{ id: id['A/uno.mp3'], field: 'title', value: 'Uno' }, { id: id['A/dos.mp3'], field: 'title', value: 'Dos' }]) // y dos nombres
    // la persona elige uno de los repetidos en Duplicados y escribe un título a mano; y suma algo que no es de Ordenar (el BPM)
    proponerPapelera(x.db, [{ id: id['B/uno.mp3'], kept: id['A/uno.mp3'] }], 'Duplicados', [id['A/uno.mp3'], id['B/uno.mp3']])
    sumadoAMano(x.db, { papelera: [id['B/uno.mp3']] })
    x.changes.stage([id['A/dos.mp3']], 'title', 'Dos (vivo)', 'mano')
    sumadoAMano(x.db, { cambios: x.changes.armados })
    x.db.prepare('INSERT INTO pending_changes (file_id, field, before, after, created_at) VALUES (?, ?, ?, ?, ?)').run(id['A/uno.mp3'], 'bpm', '120', '128', new Date().toISOString())
    sumadoAMano(x.db, { cambios: [{ id: id['A/uno.mp3'], field: 'bpm' }] }) // lo eligió en su pantalla: sin la marca sería de lo que propone Ordenar

    const rev = leerRevision(x.db, x.changes, null as never, null)
    const l = lista(x)
    expect(rev.listos).toBe(4)
    expect(elegidosEnOrdenar(rev)).toBe(2)
    // «Ordenar N» en la barra del costado y «Ordenar propone N» en la de arriba (App.tsx, ChangesBar.tsx): lo que armó PAILA sola
    expect(rev.listos - elegidosEnOrdenar(rev)).toBe(l.filter((c) => c.sola && !c.error).length)
    // «Para aplicar» en la barra de arriba, fuera de Ordenar: lo elegido; en la página, lo elegido que es de Ordenar
    expect(elegidosEnOrdenar(rev)).toBe(l.filter((c) => !c.sola && esDeOrdenar(c.field)).length)
    expect(l.filter((c) => !c.sola).length).toBe(3)
    // lo elegido y después destildado en Ordenar no cuenta en ningún lado
    apagar(x.db, [claveProp(id['B/uno.mp3'], 'papelera')])
    const r2 = leerRevision(x.db, x.changes, null as never, null)
    expect([r2.listos, elegidosEnOrdenar(r2)]).toEqual([3, 1])
    expect(lista(x).filter((c) => !c.sola && esDeOrdenar(c.field)).length).toBe(1)
  })

  it('la pantalla dice las dos cuentas y el botón aplica todo lo tildado', () => {
    const ui = (f: string) => fs.readFileSync(path.join('apps/paila/ui/src', f), 'utf8')
    const o = ui('Ordenar.tsx')
    expect(o).toContain('const elegidos = elegidosEnOrdenar(rev), propone = rev.listos - elegidos')
    expect(o).toContain("(rev.internet.buscando ? T.proponePorAhora(propone) : T.propone(propone)) + (elegidos > 0 ? T.masElegidos(elegidos) : '')")
    expect(o).toContain('T.aplicar(rev.listos)')
    // y las barras siguen contando así (si cambian, la página tiene que cambiar con ellas)
    expect(ui('ColumnaArreglar.tsx')).toContain('const propone = pending.filter((c) => c.sola && !c.error).length')
    expect(ui('ChangesBar.tsx')).toContain('const propone = enOrdenar || sinPropone ? [] : sinError.filter((p) => p.sola)')
  })
})
