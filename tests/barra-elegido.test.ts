// «Para aplicar» (la barra de arriba) lleva solo lo que la persona eligió; lo que nadie eligió lo propone Ordenar, se ve ahí tildado
// y se aplica ahí (E200, E206). Se decide por quién lo puso en la lista, no por qué dato es: el 24/12 la barra pasó de 16 a 25 con
// solo entrar a Ordenar, porque el BPM y el tono imposibles que Ordenar propone borrar no estaban en la lista de datos «de Ordenar».
// Acá: (1) cada dato que puede ir a la lista, sin marca, es de Ordenar y con marca es de la barra, y los números coinciden; (2) lo
// que suma Ordenar por su puerta nunca queda como elegido; (3) quien actualiza con cosas en la lista las conserva del lado correcto;
// (4) el inventario de quién suma a la lista: un camino nuevo tiene que anotarse acá diciendo si lo pidió la persona.
// Sin audio: la base se arma con SQL. El caso con archivos de verdad (BPM «0» y tono «?» en el tag) está en tests/revision.test.ts.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { Changes, type ChangeField } from '@paila/core/changes'
import { paraAplicar } from '@paila/core/aplicar'
import { MIGRATIONS } from '@paila/core/migrations'
import { sumarNombres } from '@paila/core/revision-armar'
import { sumadoAMano } from '@paila/core/revision-apagados'
import { leerRevision } from '@paila/core/revision'
import type { Proposal } from '@paila/core/tagactions'
import { esDeOrdenar, vaEnOrdenar } from '@paila/shared/types'
import { loQueAplicaLaBarra } from '../apps/paila/ui/src/aplicarOpciones'
import { aparteDeOrdenar, elegidosEnOrdenar, idsDeOrdenar } from '../apps/paila/ui/src/ordenarAplicar'
import { T as TEXTOS_BARRA } from '../apps/paila/ui/src/ChangesBar.textos'
import { T as TEXTOS_ORDENAR } from '../apps/paila/ui/src/OrdenarGrupos.textos'

interface Base { db: Db; changes: Changes; dir: string; archivo: string; ids: number[] }
let b: Base | null = null
afterEach(() => { if (b) { b.db.close(); fs.rmSync(b.dir, { recursive: true, force: true }); b = null } })

const TEMAS = 20
/** Una base en un archivo (para poder cerrarla y volver a abrirla) con temas de sobra; nada de esto lee ni escribe audio. */
function base(): Base {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-barra-'))
  const archivo = path.join(dir, 'paila.db')
  const db = openDb(archivo)
  db.exec("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'PRUEBA', '', '2026-01-01T00:00:00.000Z')")
  db.exec("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '2026-01-01T00:00:00.000Z')")
  const poner = db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, codec, artist, title) VALUES (1, ?, 1000, 1000, 'musica', 'mp3', 'mp3', 'Artista', ?)")
  const ids = Array.from({ length: TEMAS }, (_, i) => Number(poner.run(`A/tema ${i}.mp3`, `tema ${i}`).lastInsertRowid))
  return (b = { db, changes: nuevosCambios(db, dir), dir, archivo, ids })
}
const nuevosCambios = (db: Db, dir: string) => new Changes(db, () => null, 'ffmpeg-que-no-se-usa', path.join(dir, 'resguardo'))

/**
 * Todos los datos que pueden ir a la lista como cambio (core/changes.ts, `ChangeField`), con un antes y un después de ejemplo.
 * Lleva el tipo a propósito: un dato nuevo no compila hasta que esté acá, y entonces pasa por las pruebas de abajo.
 */
const DATOS: Record<ChangeField, [string | null, string | null]> = {
  title: ['uno', 'Uno'], artist: ['artista', 'Artista'], albumArtist: [null, 'Artista'], album: ['disco', 'Disco'], track: ['1', '01'],
  year: [null, '1999'], genre: ['house', 'House'], filename: ['tema.mp3', 'Tema.mp3'], extension: ['mp3', 'flac'], comment: [null, 'una nota'],
  cover: [null, JSON.stringify({ mime: 'image/jpeg', ref: 'abc' })], folderCover: [null, JSON.stringify({ mime: 'image/jpeg', ref: 'abc' })],
  replaygain: [null, JSON.stringify({ tg: -3.2, ag: -3.2 })], serato: [null, JSON.stringify({ cues: [] })],
  trim: [null, JSON.stringify({ from: 0, to: 100, cutStart: 1, cutEnd: 2, duration: 103, size: 1000, mtime: 1000 })],
  bpm: ['0', null], key: ['?', null],
}
const CAMPOS = Object.keys(DATOS) as ChangeField[]
/** Deja un cambio en la lista sin pasar por ninguna pantalla: nadie dijo que lo eligió. */
function enLaLista(x: Base, fileId: number, campo: ChangeField) {
  x.db.prepare('INSERT INTO pending_changes (file_id, field, before, after, created_at) VALUES (?, ?, ?, ?, ?)').run(fileId, campo, DATOS[campo][0], DATOS[campo][1], '2026-12-24T00:00:00.000Z')
}
const lista = (x: Base) => paraAplicar(x.db, x.changes)
const revision = (x: Base) => leerRevision(x.db, x.changes, null as never, null)
/** Lo que se ve en cada lugar, por dato: la barra (fuera de Ordenar y estando en Ordenar), la pantalla de Ordenar y el menú. */
function seVe(x: Base) {
  const l = lista(x), rev = revision(x), campo = (id: number) => l.find((p) => p.id === id)!.field
  return {
    barra: loQueAplicaLaBarra(l).map((p) => p.field).sort(),
    barraEnOrdenar: loQueAplicaLaBarra(l, true).map((p) => p.field).sort(),
    ordenar: idsDeOrdenar(rev).map(campo).sort(),
    propone: l.filter((p) => p.sola && !p.error).map((p) => p.field).sort(), // «Ordenar propone N» (ui/src/App.tsx y ChangesBar.tsx)
  }
}

describe('se decide por quién lo puso en la lista, no por qué dato es (E206)', () => {
  it('sin que nadie lo elija, ningún dato va a «Para aplicar»: se ve en Ordenar, tildado, y se aplica ahí', () => {
    const x = base()
    CAMPOS.forEach((c, i) => enLaLista(x, x.ids[i], c))
    const todos = [...CAMPOS].sort()
    expect(lista(x).map((p) => `${p.field} ${p.sola ? 'sola' : 'elegido'}`).sort()).toEqual(todos.map((c) => `${c} sola`))
    expect(seVe(x)).toEqual({ barra: [], barraEnOrdenar: [], ordenar: todos, propone: todos })
    const rev = revision(x)
    expect(rev.listos).toBe(CAMPOS.length)
    expect(elegidosEnOrdenar(rev)).toBe(0)
    expect(aparteDeOrdenar(lista(x))).toEqual([])
    // cada uno en un grupo de la pantalla, tildado y sin la marca de elegido
    const filas = Object.values(rev.grupos).flat()
    expect(filas.map((f) => f.campo).sort()).toEqual(todos)
    expect(filas.every((f) => f.on && !f.aMano)).toBe(true)
  })

  it('cualquier dato que aparezca en Ordenar tiene su nombre para el renglón (el de Ordenar o el de la barra)', () => {
    const nombre = (c: string) => (TEXTOS_ORDENAR as unknown as Record<string, unknown>)[c] ?? (TEXTOS_BARRA as unknown as Record<string, unknown>)[c]
    expect(CAMPOS.filter((c) => typeof nombre(c) !== 'string')).toEqual([]) // ui/src/OrdenarGrupos.tsx, `campo`
  })

  it('lo que la persona eligió en su pantalla va a «Para aplicar», sea el dato que sea', () => {
    const x = base()
    CAMPOS.forEach((c, i) => enLaLista(x, x.ids[i], c))
    sumadoAMano(x.db, { cambios: CAMPOS.map((c, i) => ({ id: x.ids[i], field: c })) })
    const todos = [...CAMPOS].sort(), deOrdenar = todos.filter(esDeOrdenar), losDemas = todos.filter((c) => !esDeOrdenar(c))
    expect(lista(x).every((p) => !p.sola)).toBe(true)
    // fuera de Ordenar la barra los lleva todos; en Ordenar, la pantalla muestra los suyos (nombres y tapas) y la barra, el resto
    expect(seVe(x)).toEqual({ barra: todos, barraEnOrdenar: losDemas, ordenar: deOrdenar, propone: [] })
    expect(losDemas).toEqual(['bpm', 'key', 'replaygain', 'serato', 'trim'])
    expect(elegidosEnOrdenar(revision(x))).toBe(deOrdenar.length)
  })

  it('la barra, Ordenar y lo que se aplica dicen lo mismo, con elegidos y propuestos mezclados', () => {
    const x = base()
    // de cada dato, uno que nadie eligió y otro elegido
    CAMPOS.forEach((c, i) => { enLaLista(x, x.ids[i], c); enLaLista(x, x.ids[TEMAS - 1 - i], c) })
    const antes = loQueAplicaLaBarra(lista(x)).map((p) => p.id)
    expect(antes).toEqual([])
    sumadoAMano(x.db, { cambios: CAMPOS.map((c, i) => ({ id: x.ids[i], field: c })) })
    const l = lista(x), rev = revision(x)
    const barra = loQueAplicaLaBarra(l), propone = l.filter((p) => p.sola)
    expect([barra.length, propone.length]).toEqual([CAMPOS.length, CAMPOS.length])
    // la barra + «Ordenar propone» = la lista entera, sin repetir
    expect([...barra, ...propone].map((p) => p.id).sort()).toEqual(l.map((p) => p.id).sort())
    // estando en Ordenar: lo que aplica la pantalla + lo que lleva la barra ahí = la lista entera, sin repetir
    const pantalla = idsDeOrdenar(rev), aparte = loQueAplicaLaBarra(l, true).map((p) => p.id)
    expect([...pantalla, ...aparte].sort()).toEqual(l.map((p) => p.id).sort())
    expect(new Set([...pantalla, ...aparte]).size).toBe(l.length)
    expect(aparteDeOrdenar(l).map((p) => p.id).sort()).toEqual([...aparte].sort())
    // y la pantalla dice cuántos de los suyos eligió la persona: lo demás es lo que propone
    expect(rev.listos - elegidosEnOrdenar(rev)).toBe(propone.length)
    // lo que la pantalla de Ordenar muestra es justo lo que no lleva la barra estando ahí
    expect(l.filter((p) => vaEnOrdenar(p)).map((p) => p.id).sort()).toEqual([...pantalla].sort())
  })
})

describe('lo que Ordenar suma sola nunca queda como elegido', () => {
  /** Uno de cada dato que la limpieza de nombres puede proponer (core/tagactions.ts, `Proposal`): con el tipo, uno nuevo no compila sin estar acá. */
  const PROPONE: Record<Proposal['field'], string | null> = {
    title: 'Otro título', artist: 'Otro artista', albumArtist: 'Otro', album: 'Otro disco', track: '07', year: '2001', genre: 'Techno',
    filename: 'Otro nombre.mp3', extension: 'flac', bpm: '128', key: '8A',
  }
  const propuestas = (x: Base): Proposal[] => (Object.keys(PROPONE) as Proposal['field'][]).map((field, i) => ({ id: x.ids[i], field, value: PROPONE[field] }))

  it('entrar a Ordenar no cambia «Para aplicar», proponga el dato que proponga', () => {
    const x = base()
    x.changes.stage([x.ids[TEMAS - 1]], 'genre', 'House', 'mano') // lo único que eligió la persona
    sumadoAMano(x.db, { cambios: x.changes.armados })
    const barra = () => loQueAplicaLaBarra(lista(x)).map((p) => `${p.fileId} ${p.field}`)
    const antes = barra()
    expect(antes).toEqual([`${x.ids[TEMAS - 1]} genre`])

    sumarNombres({ db: x.db, changes: x.changes }, { p: propuestas(x), dudosos: [] })
    expect(x.changes.armados.map((c) => c.field).sort()).toEqual(Object.keys(PROPONE).sort()) // entraron todos
    expect(barra()).toEqual(antes)
    expect(seVe(x).propone).toEqual(Object.keys(PROPONE).sort())
    expect(seVe(x).ordenar).toEqual([...Object.keys(PROPONE), 'genre'].sort())
    // y volver a entrar tampoco la cambia
    sumarNombres({ db: x.db, changes: x.changes }, { p: propuestas(x), dudosos: [] })
    expect(barra()).toEqual(antes)
  })

  it('si después la persona pide lo mismo en su pantalla, pasa a la barra y ahí se queda aunque Ordenar se rearme', () => {
    const x = base()
    sumarNombres({ db: x.db, changes: x.changes }, { p: propuestas(x), dudosos: [] })
    x.changes.stageMany(propuestas(x).filter((p) => p.field === 'bpm' || p.field === 'key')) // «Arreglar nombres», ipc/tags.ts, tidy:stage
    sumadoAMano(x.db, { cambios: x.changes.armados })
    expect(seVe(x).barra).toEqual(['bpm', 'key'])
    sumarNombres({ db: x.db, changes: x.changes }, { p: propuestas(x), dudosos: [] })
    expect(seVe(x).barra).toEqual(['bpm', 'key'])
    expect(seVe(x).barraEnOrdenar).toEqual(['bpm', 'key']) // elegidos y no son de los que muestra Ordenar: los lleva la barra también ahí
  })
})

describe('quien actualiza con cosas en la lista (migración 71)', () => {
  const V = MIGRATIONS.findIndex((m) => m.includes("'folderCover', 'bpm', 'key'")) // la 71, por lo que hace y no por su número
  /** Cierra la base, la deja como la tenía la versión anterior y la abre con esta. */
  function actualizar(x: Base) {
    x.db.exec(`PRAGMA user_version = ${V}`)
    x.db.close()
    x.db = openDb(x.archivo)
    x.changes = nuevosCambios(x.db, x.dir)
  }
  const estado = (x: Base) => lista(x).map((p) => `${p.field} ${p.fileId - x.ids[0]} ${p.sola ? 'sola' : 'elegido'}`).sort()

  it('lo que solo podía haber pedido la persona queda elegido; el BPM y el tono sin marca, del lado de Ordenar; no se pierde nada', () => {
    const x = base()
    CAMPOS.forEach((c, i) => enLaLista(x, x.ids[i], c)) // la lista de la versión anterior: nada de esto tenía marca…
    enLaLista(x, x.ids[TEMAS - 1], 'bpm'); enLaLista(x, x.ids[TEMAS - 2], 'title')
    sumadoAMano(x.db, { cambios: [{ id: x.ids[TEMAS - 1], field: 'bpm' }, { id: x.ids[TEMAS - 2], field: 'title' }] }) // …salvo lo pedido en Arreglar nombres
    const cuantos = lista(x).length
    actualizar(x)

    expect(lista(x)).toHaveLength(cuantos)
    const pos = (c: ChangeField) => CAMPOS.indexOf(c)
    const eran = (c: ChangeField) => !esDeOrdenar(c) && c !== 'bpm' && c !== 'key' // iban siempre a la barra y nadie más los proponía
    expect(estado(x)).toEqual([...CAMPOS.map((c) => `${c} ${pos(c)} ${eran(c) ? 'elegido' : 'sola'}`), `bpm ${TEMAS - 1} elegido`, `title ${TEMAS - 2} elegido`].sort())
    expect(CAMPOS.filter(eran)).toEqual(['replaygain', 'serato', 'trim'])
    // los datos que la migración deja como estaban son justo los que Ordenar muestra por su nombre, más el BPM y el tono
    const escritos = [...MIGRATIONS[V].matchAll(/'(\w+)'/g)].map((m) => m[1]).sort()
    expect(escritos).toEqual(CAMPOS.filter((c) => !eran(c)).sort())

    // correrla de nuevo no cambia nada, y lo que se destilde o se elija después tampoco se pisa
    const despues = estado(x)
    actualizar(x)
    expect(estado(x)).toEqual(despues)
  })

  it('una marca vieja no se pisa: lo elegido con otro valor que el de hoy sigue sin valer', () => {
    const x = base()
    enLaLista(x, x.ids[0], 'replaygain')
    sumadoAMano(x.db, { cambios: [{ id: x.ids[0], field: 'replaygain' }] })
    const at = (x.db.prepare('SELECT at FROM elegido_a_mano').get() as { at: string }).at
    actualizar(x)
    expect(x.db.prepare('SELECT at FROM elegido_a_mano').all()).toEqual([{ at }]) // la misma marca, una sola
    expect(estado(x)).toEqual(['replaygain 0 elegido'])
  })
})

// ---------------------------------------------------------------------------------------------------------------------------------
// El inventario: todo lo que suma a la lista. Si esta prueba falla es porque apareció (o se fue) un camino: antes de anotarlo acá hay
// que contestar si lo pidió la persona en esa pantalla. Si lo pidió, tiene que anotarlo con `sumadoAMano` en el mismo lugar; si lo
// arma PAILA sola, no. Lo que no lleva la marca aparece en Ordenar como propuesta: no se aplica desde la barra sin que nadie lo elija.
// ---------------------------------------------------------------------------------------------------------------------------------
type Quien =
  | 'persona'   // lo pide la persona en esa pantalla: lo anota como elegido (`sumadoAMano`) y va a la barra de arriba
  | 'ordenar'   // entra por Ordenar (lo arma PAILA sola o se decide en una de sus cartas): sin marca, se ve y se aplica en Ordenar
  | 'pasamanos' // una capa que usan otros de esta lista: quien la llama dice quién lo pidió
  | 'sin marca' // carpetas, comprimidos y copias mejores: no llevan esta marca, van siempre a la barra (decisiones anteriores: M5, V55)
const CAMINOS: Record<string, [Quien, number]> = {
  'apps/paila/electron/ipc/tags.ts › changes:stage': ['persona', 1],       // escribe un dato en la ficha o en la tabla
  'apps/paila/electron/ipc/tags.ts › changes:action': ['persona', 1],      // una acción sobre los temas que marcó
  'apps/paila/electron/ipc/tags.ts › cover:set': ['persona', 2],           // pone o saca la tapa en la ficha
  'apps/paila/electron/ipc/tags.ts › tidy:stage': ['persona', 1],          // Arreglar nombres: «proponer» (también BPM y tono imposibles)
  'apps/paila/electron/ipc/tags.ts › tidy:accept': ['persona', 1],         // Arreglar nombres: acepta lo de «para mirar a mano»
  'apps/paila/electron/ipc/tags.ts › mb:stage': ['persona', 1],            // Completar desde internet: suma lo que tildó
  'apps/paila/electron/ipc/genres.ts › genres:stage': ['persona', 1],      // Géneros
  'apps/paila/electron/ipc/albums.ts › covers:stage': ['persona', 1],      // Discos y tapas: las tapas que tildó
  'apps/paila/electron/ipc/albums.ts › gain:stage': ['persona', 1],        // Volumen parejo
  'apps/paila/electron/ipc/recortar.ts › recortar:pasar': ['persona', 1],  // Recortar silencios
  'apps/paila/electron/ipc/llevar.ts › dj:export': ['persona', 1],         // Llevar a Serato: las marcas en los archivos
  'packages/core/repetidos-guardados.ts › sumarRepetidos': ['persona', 1], // Duplicados, «Sumar» (lo llama ipc/aplicar.ts)
  'packages/core/heredar.ts › heredar': ['persona', 2],                    // lo que la copia que queda toma de la que se va: elegido solo si la persona eligió mandar esa
  'packages/core/carpetas-cuenta.ts › sumarCarpetas': ['persona', 1],        // Carpetas, «Sumar» (lo llama ipc/aplicar.ts)
  'packages/core/mover-al-dia.ts › moverAOtroLugar': ['persona', 1],         // lo que ya había elegido mover, con el lugar de ahora: no suma nada nuevo
  'packages/core/arreglar-hoy.ts › ponerLugarDeHoy': ['persona', 1],       // aplicar una parte: lo que mandó la pantalla pasa a decir el lugar que mostró; no suma nada nuevo
  'packages/core/trackid-aceptar.ts › aceptarNombres': ['persona', 1],     // Sets: acepta los nombres reconocidos
  'packages/core/trackid-aceptar.ts › aceptarComentario': ['persona', 1],  // Sets: el tracklist al comentario
  'packages/core/otra-cancion.ts › armar': ['persona', 1],                 // la corrección de «otra canción» (se corre a pedido)
  'apps/paila/electron/ipc/albums.ts › c.internet': ['ordenar', 1],        // Ordenar, con el OK de internet: las tapas
  'apps/paila/electron/ipc/ordenar-internet.ts › internetDeOrdenar': ['ordenar', 2], // Ordenar, con el OK de internet: los datos
  'packages/core/revision-armar.ts › sumarNombres': ['ordenar', 2],        // Ordenar: la limpieza de nombres (y el BPM y el tono imposibles)
  'packages/core/revision-armar.ts › armarRepetidos': ['ordenar', 1],      // Ordenar: los repetidos comprobados
  'packages/core/revision-armar.ts › armarCarpetas': ['ordenar', 2],       // Ordenar: cada tema a su carpeta, y sin regla, la copia que ocupa el lugar de la que se va
  'packages/core/revision-armar.ts › decidir': ['ordenar', 4],             // Ordenar: lo que se decide en sus cartas (queda en Ordenar)
  'packages/core/revision-internet.ts › sumarSinTildar': ['ordenar', 1],   // Ordenar: lo dudoso de internet, sin tildar
  'packages/core/covers.ts › stage': ['pasamanos', 1],                     // la usan covers:stage (persona) y c.internet (Ordenar)
  'apps/paila/electron/ipc/aplicar.ts › propuestas:limpieza': ['sin marca', 1],   // Espacio y Organizar: carpetas y restos que eligió
  'apps/paila/electron/ipc/aplicar.ts › propuestas:comprimido': ['sin marca', 1], // Espacio: un comprimido ya abierto
  'packages/core/restos-organizar.ts › sumarRestos': ['sin marca', 1],     // los restos que deja Organizar al mover: PAILA sola, sin tildar (V55)
  'packages/core/sonido-reemplazos.ts › proponerDeLaBandeja': ['sin marca', 2], // la Bandeja: copias mejores, PAILA sola (M5 etapa 5; E196)
}

const PUERTA = /\.stage(?:Many)?\(|(?<![\w.]|function )(?:proponerPapelera|proponerMover|proponerReemplazos|proponerLimpieza|proponerComprimido|sumarSinTildar)\(/g
const DUENOS = [/pedido\('([^']+)'/, /^(?:export )?(?:async )?function (\w+)/, /^ {2}(?:async )?(?!if|for|while|switch|return|const|let)(\w+)\(.*\{\s*$/, /^\s*(c\.\w+) = /]
const RAIZ = path.resolve(__dirname, '..')
const CARPETAS = ['apps/paila/electron', 'apps/napia/electron', 'packages/core', 'packages/shared']
const codigo = (carpeta: string) => (fs.readdirSync(path.join(RAIZ, carpeta), { recursive: true }) as string[])
  .map((rel) => `${carpeta}/${rel.replace(/\\/g, '/')}`).filter((f) => /\.tsx?$/.test(f) && !f.includes('node_modules'))
const esComentario = (l: string) => /^\s*(\/\/|\*|\/\*)/.test(l)

/** Cada lugar del código que suma a la lista («archivo › pedido o función»), con cuántas veces lo hace y el texto de ese tramo. */
function caminos(): Map<string, { veces: number; texto: string }> {
  const out = new Map<string, { veces: number; texto: string }>()
  for (const f of CARPETAS.flatMap(codigo)) {
    let dueno = ''
    for (const linea of fs.readFileSync(path.join(RAIZ, f), 'utf8').split('\n')) {
      for (const r of DUENOS) { const d = r.exec(linea); if (d) { dueno = d[1]; break } }
      const clave = `${f} › ${dueno}`, ya = out.get(clave)
      if (ya) ya.texto += linea + '\n'
      if (esComentario(linea)) continue
      const veces = (linea.split(' // ')[0].match(PUERTA) ?? []).length
      if (!veces) continue
      if (ya) ya.veces += veces
      else out.set(clave, { veces, texto: linea + '\n' })
    }
  }
  return out
}

describe('el inventario de quién suma a la lista', () => {
  const hay = caminos()

  it('no hay ningún camino que no esté anotado, ni uno anotado que ya no exista', () => {
    expect(Object.fromEntries([...hay].map(([k, v]) => [k, v.veces]))).toEqual(Object.fromEntries(Object.entries(CAMINOS).map(([k, [, n]]) => [k, n])))
  })

  it('lo que pide la persona se anota como elegido en el mismo lugar; lo que entra por Ordenar, no', () => {
    const anota = (k: string) => /sumadoAMano\(|aMano\(\)/.test(hay.get(k)?.texto ?? '')
    const de = (q: Quien) => Object.keys(CAMINOS).filter((k) => CAMINOS[k][0] === q)
    expect(de('persona').filter((k) => !anota(k))).toEqual([])
    expect([...de('ordenar'), ...de('sin marca'), ...de('pasamanos')].filter(anota)).toEqual([])
  })

  it('a las tres tablas de la lista se escribe por una sola puerta cada una', () => {
    const quienes = (tabla: string) => ['packages/core', 'apps/paila/electron', 'apps/napia/electron'].flatMap(codigo)
      .filter((f) => !/migrations/.test(f) && new RegExp(`INSERT (OR \\w+ )?INTO ${tabla}\\b`).test(fs.readFileSync(path.join(RAIZ, f), 'utf8')))
    expect(quienes('pending_changes')).toEqual(['packages/core/changes-meta.ts']) // `saveRow`, que solo llama Changes (`stage`, `stageMany`)
    expect(quienes('propuestas')).toEqual(['packages/core/propuestas.ts'])         // proponerPapelera, proponerMover, proponerReemplazos
    expect(quienes('propuestas_rutas')).toEqual(['packages/core/propuestas-rutas.ts']) // proponerLimpieza, proponerComprimido
    const saveRow = ['packages/core', 'apps/paila/electron'].flatMap(codigo).filter((f) => /(?<!function )\bsaveRow\(/.test(fs.readFileSync(path.join(RAIZ, f), 'utf8')))
    expect(saveRow).toEqual(['packages/core/changes.ts'])
  })
})
