// Carpetas dice un solo número: el Inicio, la columna de Arreglar, la pantalla Carpetas y su botón «Sumar», con la misma biblioteca, y no
// cambia por entrar a una pantalla. Con la música de la demo, el Inicio decía 99, después de pasar por Arreglar 98 y la pantalla
// 99; y con temas que chocan, la pantalla decía más que su botón («104 cambian», «Sumar 99»; el autor, 27/12). Las pantallas van dibujadas de verdad.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { paraAplicar } from '@paila/core/aplicar'
import { comoCuentaCarpetas, sumarCarpetas } from '@paila/core/carpetas-cuenta'
import { Changes } from '@paila/core/changes'
import { Estado } from '@paila/core/estado'
import { guardarRegla } from '@paila/core/estado-dejar'
import { Organizer } from '@paila/core/organizer'
import { propuestas } from '@paila/core/propuestas'
import { guardarRepetidos } from '@paila/core/repetidos-guardados'
import { sumadoAMano } from '@paila/core/revision-apagados'
import { armarRepetidos, elegirCarpetas, planOrdenar } from '@paila/core/revision-armar'
import type { DupGroup, EstadoColeccion, OrganizeOptions } from '@paila/shared/types'
import { boton, cerrar, dibujar } from './pantalla-viva'

const visto = vi.hoisted(() => ({ estado: null as unknown }))
vi.mock('../apps/paila/ui/src/hooks/useEstado', () => ({ useEstado: () => visto.estado }))
vi.mock('../apps/paila/ui/src/ChangesBar', () => ({ verCambios: () => {} }))
const { default: ColumnaArreglar } = await import('../apps/paila/ui/src/ColumnaArreglar')
const { default: Organize } = await import('../apps/paila/ui/src/Organize')
const { renglones } = await import('../apps/paila/ui/src/Estado.lista')

const REGLA = { rule: '%artista%/%titulo%', dest: 'Biblioteca' }
const TEMAS: [rel: string, artist: string | null, title: string | null][] = [
  // en su lugar, y su copia idéntica, que Ordenar propone sola para la papelera
  ['Biblioteca/Ana/Uno.mp3', 'Ana', 'Uno'], ['Descargas/uno copia.mp3', 'Ana', 'Uno (en vivo)'],
  // fuera de su carpeta
  ['Descargas/a.mp3', 'Beto', 'Dos'], ['Descargas/b.mp3', 'Caro', 'Tres'], ['Descargas/c.mp3', 'Dani', 'Cuatro'],
  // solo cambia de nombre
  ['Biblioteca/Elsa/05 Cinco.mp3', 'Elsa', 'Cinco'],
  // dos que irían al mismo lugar: el segundo choca
  ['Descargas/seis.mp3', 'Fede', 'Seis'], ['Varios/seis.mp3', 'Fede', 'Seis'],
  // sin título: no van a ningún lado, hasta que Ordenar les proponga uno (son dos: con uno, el que entra taparía a la copia que sale)
  ['Descargas/Gaby - Siete.mp3', 'Gaby', null], ['Descargas/Hugo - Ocho.mp3', 'Hugo', null],
]
let dir: string, db: Db, organizer: Organizer, changes: Changes, estado: Estado
const id = (rel: string) => (db.prepare('SELECT id FROM files WHERE rel_path = ?').get(rel) as { id: number }).id

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-carpetas-cuenta-'))
  db = openDb(path.join(dir, 'paila.db'))
  db.exec("INSERT INTO volumes (id, serial, last_mount) VALUES (1, 'X', 'C:\\\\'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', 'x')")
  const f = db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, codec, duration, artist, title) VALUES (1, ?, 1000, 1000, 'musica', 'mp3', 'mp3', 200, ?, ?)")
  const a = db.prepare("INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, grade, prints_at) VALUES (?, 1, 1000, 1000, 'x', 'A', 'x')")
  for (const t of TEMAS) a.run(Number(f.run(...t).lastInsertRowid))
  organizer = new Organizer(db, () => null)
  changes = new Changes(db, () => null, 'ffmpeg-que-no-se-usa', path.join(dir, 'resguardo'))
  guardarRegla(db, REGLA)
  const par = ['Biblioteca/Ana/Uno.mp3', 'Descargas/uno copia.mp3']
  const grupos = [{ level: 'exact', keep: id(par[0]), why: 'x', items: par.map((rel) => ({ id: id(rel), rel, ext: 'mp3', size: 1000, kbps: 320, duration: 200, grade: 'A', kind: 'musica', tagged: true, artist: 'Ana', title: 'Uno', playlists: [] })) }] as unknown as DupGroup[]
  guardarRepetidos(db, grupos)
  estado = new Estado(db, { pathOf: () => null, organizer, buscarRepetidos: async () => grupos })
  vi.stubGlobal('window', { addEventListener() { /* nada */ }, removeEventListener() { /* nada */ }, paila: {
    // lo mismo que hacen org:plan (ipc/cleanup.ts) y propuestas:mover (ipc/aplicar.ts)
    organizePlan: async (o: OrganizeOptions) => organizer.plan(o, ...comoCuentaCarpetas(db)),
    sumarMover: async (o: OrganizeOptions, conChoques: boolean) => { const plan = organizer.plan(o, ...comoCuentaCarpetas(db)); elegirCarpetas({ db, organizer }, o, false); sumarCarpetas(db, plan, conChoques); return paraAplicar(db, changes) },
  } })
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() { /* nada */ }, removeItem() { /* nada */ } })
})
afterEach(() => { cerrar(); vi.unstubAllGlobals(); db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

const numero = (t: string, re: RegExp) => { const x = t.match(re); return x ? Number(x[1]) : null }
/** Lo que dice cada lugar, leído de lo que se ve. */
async function recorrer() {
  const e: EstadoColeccion = await estado.listo(), pending = paraAplicar(db, changes)
  visto.estado = e
  const inicio = renglones(e).find((r) => r.clave === 'carpetas')!.texto
  cerrar()
  const columna = await dibujar(<ColumnaArreglar page="ordenar" stats={{} as never} scan={null} pending={pending} onPage={() => {}} />)
  cerrar()
  const pantalla = <Organize stats={{} as never} pending={pending} onGo={() => {}} onStaged={() => {}} />
  await dibujar(pantalla)
  await new Promise((r) => setTimeout(r, 400)) // la vista previa espera un ratito antes de calcular
  const texto = await dibujar(pantalla), suma = boton(/^Sumar /)
  return {
    inicio: { fuera: numero(inicio, /(\d+) temas? fuera de su carpeta/), nombre: numero(inicio, /(\d+) temas? cambiar/), chocan: numero(inicio, /(\d+) temas? choca/) },
    columna: numero(columna, /Carpetas (\d+) /),
    pantalla: { fuera: numero(texto, /(\d+) temas? cambian? de carpeta/), nombre: numero(texto, /(\d+) solo cambian? de nombre/), chocan: numero(texto, /(\d+) temas? chocan? con otro/), lista: numero(texto, /Cambian de carpeta \((\d+)\)/) },
    boton: suma ? numero(suma.texto, /^Sumar (\d+) /) : null, ya: numero(texto, /Ya está en lo que vas a aplicar \((\d+) /), apretar: () => suma!.apretar(),
  }
}
/** Los cuatro lugares, contra lo que tiene que dar. */
async function dicen(fuera: number, nombre: number, chocan: number) {
  const r = await recorrer()
  expect(r.inicio).toEqual({ fuera, nombre, chocan })
  expect(r.columna).toBe(fuera + nombre)
  expect(r.pantalla).toEqual({ fuera, nombre, chocan, lista: fuera })
  expect(r.boton ?? r.ya).toBe(fuera + nombre)
  return r
}
/** Entrar a Arreglar: «Ordenar todo» arma sola la copia para la papelera y un título para los que no tenían. */
function entrarAArreglar() {
  armarRepetidos(db)
  changes.stage([id('Descargas/Gaby - Siete.mp3')], 'title', 'Siete')
  changes.stage([id('Descargas/Hugo - Ocho.mp3')], 'title', 'Ocho')
  expect(propuestas(db, 'papelera').map((p) => p.fileId)).toEqual([id('Descargas/uno copia.mp3')])
}

describe('Carpetas dice lo mismo en el Inicio, la columna, la pantalla y el botón', () => {
  it('sin haber entrado a Arreglar, y el número no cambia por entrar', async () => {
    await dicen(5, 1, 1) // la copia, los tres de Descargas, uno de los dos «Seis»
    entrarAArreglar()
    await dicen(5, 1, 1)
    // Ordenar sí cuenta su lista (sin la copia, con los del título nuevo y el que choca, que ahí es una pregunta) y lo dice con otras palabras
    const ordenar = new Set(planOrdenar({ db, organizer }).moves.map((m) => m.fileId))
    expect([ordenar.has(id('Descargas/uno copia.mp3')), ordenar.has(id('Descargas/Gaby - Siete.mp3'))]).toEqual([false, true])
  })

  it('el botón suma los que dice, y después nadie cambia de número', async () => {
    const antes = await dicen(5, 1, 1)
    await antes.apretar()
    expect(propuestas(db, 'mover')).toHaveLength(6)
    const r = await dicen(5, 1, 1)
    expect([r.boton, r.ya]).toEqual([null, 6])
  })

  it('lo que elegís vos sí cuenta, y cambia en los cuatro a la vez', async () => {
    entrarAArreglar()
    await dicen(5, 1, 1)
    sumadoAMano(db, { papelera: [id('Descargas/uno copia.mp3')] }) // la copia, elegida en Duplicados: se va, no se muda
    await dicen(4, 1, 1)
    sumadoAMano(db, { cambios: [{ id: id('Descargas/Gaby - Siete.mp3'), field: 'title' }] }) // y el título, en la ficha
    await dicen(5, 1, 1)
  })

  it('con solo uno que choca, nadie dice «listo» ni promete un número que el botón no suma', async () => {
    db.prepare("DELETE FROM files WHERE rel_path NOT LIKE '%/seis.mp3'").run()
    db.prepare("UPDATE files SET rel_path = 'Biblioteca/Fede/Seis.mp3' WHERE rel_path = 'Descargas/seis.mp3'").run()
    const r = await recorrer()
    expect(r.inicio).toEqual({ fuera: null, nombre: null, chocan: 1 })
    expect([r.columna, r.boton, r.pantalla.chocan]).toEqual([null, null, 1])
  })
})
