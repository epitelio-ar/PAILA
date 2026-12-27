// Ordenar: ningún botón que tilda varios de una incluye un nombre de internet que cambia letras o saca un artista, y el mismo
// cambio en varios temas es un solo renglón (el autor, 26/12: «Tildar los 19 de título» sumaba «Magalenha» → «Magdelenha» y
// «Tildar los 13 de artista», «T78, Dino Maggiorana» → «Dino Maggiorana»; 9 renglones iguales «BPM del tag 0 → (vacío)»).
// core/mirar-de-a-uno.ts, core/revision.ts y apps/paila/ui/src/ordenarTildar.ts. Biblioteca inventada, sin archivos.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { Changes } from '@paila/core/changes'
import { Organizer } from '@paila/core/organizer'
import { leerRevision } from '@paila/core/revision'
import { paraMirar } from '@paila/core/mirar-de-a-uno'
import type { FilaRevision } from '@paila/shared/types'
import { CORRIGE, juntarIguales, porTipo, tildeDelGrupo } from '../apps/paila/ui/src/ordenarTildar'

describe('qué nombre de internet hay que mirar de a uno', () => {
  it('los de su lista: cambian letras, o sacan un artista', () => {
    expect(paraMirar('title', 'Magalenha', 'Magdelenha')).toBe('letras')
    expect(paraMirar('title', 'Techno La Droga', 'Tichno La Droga')).toBe('letras')
    expect(paraMirar('title', 'Revolucion', 'Reevolución')).toBe('letras')
    expect(paraMirar('title', 'La unica vos', 'La única voz')).toBe('letras')
    expect(paraMirar('artist', 'T78, Dino Maggiorana', 'Dino Maggiorana')).toBe('artista')
    // un nombre adentro de otro no es «sigue estando»: Air se fue (antes decía «cambia letras»)
    expect(paraMirar('artist', 'Air, Airbag', 'Airbag')).toBe('artista')
    expect(paraMirar('artist', 'Sia, Asia, Otro', 'Asia & Otro')).toBe('artista')
  })
  it('acentos, mayúsculas, signos y la forma de juntar a los artistas se aceptan de una', () => {
    expect(paraMirar('title', 'Paso', 'Pasó')).toBeNull()
    expect(paraMirar('title', 'voyage voyage', 'Voyage, Voyage')).toBeNull()
    expect(paraMirar('album', 'Oxigeno', 'Oxígeno')).toBeNull()
    expect(paraMirar('artist', 'Babasonicos', 'Babasónicos')).toBeNull()
    expect(paraMirar('artist', 'Duki & Khea', 'Duki feat. Khea')).toBeNull()
    expect(paraMirar('artist', 'Khea, Duki', 'Duki & Khea')).toBeNull()
  })
  it('otra letra en el artista, o un artista de más, también se mira; completar un dato vacío y los que no son nombres, no', () => {
    expect(paraMirar('artist', 'Balvin', 'J Balvin')).toBe('letras')
    expect(paraMirar('artist', 'Emilia', 'Emilia feat. TINI')).toBe('letras')
    expect(paraMirar('artist', 'Rodrigo', 'Rodrygo')).toBe('letras')
    expect(paraMirar('title', null, 'Lo que sea')).toBeNull()
    expect(paraMirar('title', '  ', 'Lo que sea')).toBeNull()
    expect(paraMirar('year', '1999', '2001')).toBeNull()
    expect(paraMirar('genre', 'Rock', 'Pop')).toBeNull()
  })
})

const fila = (clave: string, campo: string, antes: string | null, despues: string | null, mas: Partial<FilaRevision> = {}): FilaRevision =>
  ({ clave, fileId: Number(clave.replace(/\D/g, '')) || 1, rel: `M/${clave}.mp3`, id: 1, campo, antes, despues, on: false, ...mas })

describe('los botones que tildan varios de una', () => {
  const filas = [
    fila('t1', 'title', 'Paso', 'Pasó'), fila('t2', 'title', 'Magalenha', 'Magdelenha', { mirar: 'letras' }), fila('t3', 'title', 'Uno', 'Úno'),
    fila('a1', 'artist', 'T78, Dino Maggiorana', 'Dino Maggiorana', { mirar: 'artista' }), fila('a2', 'artist', 'Babasonicos', 'Babasónicos'),
    fila('y1', 'year', null, '2008'), fila('y2', 'year', '1999', '2001'), fila('t4', 'title', 'Ya', 'Yá', { on: true }), fila('t5', 'title', 'Mal', 'Mál', { error: 'no se pudo' }),
  ]
  it('«Tildar los N de título» no incluye los que cambian letras ni los que sacan un artista, y N es lo que de verdad tilda', () => {
    const { tipos, aMirar } = porTipo(filas)
    expect(tipos.get('title')).toEqual(['t1', 't3'])
    expect(tipos.get('artist')).toEqual(['a2'])
    expect(tipos.get('year')).toEqual(['y1'])
    expect(tipos.get(CORRIGE)).toEqual(['y2'])
    expect(aMirar.map((f) => f.clave)).toEqual(['t2', 'a1'])
  })
  it('si todo lo de un dato es para mirar, no hay botón para ese dato', () => {
    expect([...porTipo([filas[1], filas[3]]).tipos.keys()]).toEqual([])
  })
  it('la tilde del grupo entero tampoco los tilda; al destildar, destilda todo', () => {
    const t = tildeDelGrupo(filas)
    expect(t.todos).toBe(false)
    expect(t.alTocar.on).toBe(true)
    expect(t.alTocar.claves).not.toContain('t2')
    expect(t.alTocar.claves).not.toContain('a1')
    expect(t.alTocar.claves).toContain('t1')
    // con todo lo común tildado está «todos», aunque lo de mirar siga sin tildar; tocarla de nuevo destilda todo, también lo mirado
    const tildadas = filas.map((f) => (f.mirar ? f : { ...f, on: true }))
    expect(tildeDelGrupo(tildadas)).toMatchObject({ todos: true, apagada: false, alTocar: { on: false, claves: filas.map((f) => f.clave) } })
    // un grupo que es solo para mirar: la tilde no tilda nada
    expect(tildeDelGrupo([filas[1], filas[3]])).toMatchObject({ todos: false, apagada: true })
    expect(tildeDelGrupo([{ ...filas[1], on: true }, filas[3]])).toMatchObject({ apagada: false, alTocar: { on: false } })
  })
})

describe('el mismo cambio en varios temas es un solo renglón', () => {
  it('9 «BPM del tag 0 → (vacío)» quedan en uno que lleva los 9', () => {
    const bpm = Array.from({ length: 9 }, (_, i) => fila(`b${i + 1}`, 'bpm', '0', null, { on: true }))
    const r = juntarIguales([fila('t1', 'title', 'a', 'b'), ...bpm.slice(0, 4), fila('t2', 'title', 'c', 'd'), ...bpm.slice(4)])
    expect(r.map((x) => (x.tipo === 'uno' ? x.f.clave : x.filas.length))).toEqual(['t1', 9, 't2'])
  })
  it('no junta de a dos, ni lo que va a la papelera o se mueve, ni lo que lleva nota, error o es para mirar', () => {
    const iguales = (mas: Partial<FilaRevision>, campo = 'genre') => [1, 2, 3].map((i) => fila(`g${i}`, campo, 'Rock', 'Rock Nacional', mas))
    expect(juntarIguales(iguales({}).slice(0, 2)).every((x) => x.tipo === 'uno')).toBe(true)
    expect(juntarIguales(iguales({})).map((x) => x.tipo)).toEqual(['varios'])
    for (const mas of [{ nota: 'porque sí' }, { error: 'no' }, { mirar: 'letras' as const }]) expect(juntarIguales(iguales(mas)).every((x) => x.tipo === 'uno')).toBe(true)
    for (const campo of ['papelera', 'mover']) expect(juntarIguales(iguales({}, campo)).every((x) => x.tipo === 'uno')).toBe(true)
  })
})

describe('Ordenar marca en su lista lo de internet que hay que mirar (y solo lo de internet)', () => {
  let dir: string, db: Db
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-ordenar-tildar-'))
    db = openDb(path.join(dir, 'paila.db'))
    db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
    db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
    const ins = db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, artist, title, duration) VALUES (?, 1, ?, 1000, 1, 'musica', 'mp3', ?, ?, 200)")
    ins.run(1, 'A/Beau Didier - Magalenha.mp3', 'Beau Didier', 'Magalenha')
    ins.run(2, 'A/T78 - Tema.mp3', 'T78, Dino Maggiorana', 'Tema')
    ins.run(3, 'A/Alguien - Paso.mp3', 'Alguien', 'Paso')
    ins.run(4, 'A/Otro - Cancion (Official Video).mp3', 'Otro', 'Cancion (Official Video)')
  })
  afterAll(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

  it('«Magalenha» → «Magdelenha» y el artista que se pierde llegan marcados; el acento, no; lo de las reglas, tampoco', () => {
    const changes = new Changes(db, () => null, 'ffmpeg', path.join(dir, 'resguardo'))
    changes.stageMany([{ id: 1, field: 'title', value: 'Magdelenha' }, { id: 2, field: 'artist', value: 'Dino Maggiorana' }, { id: 3, field: 'title', value: 'Pasó' }], 'internet')
    changes.stageMany([{ id: 4, field: 'title', value: 'Cancion' }], 'reglas')
    const r = leerRevision(db, changes, new Organizer(db, () => null), null)
    expect(Object.fromEntries(r.grupos.net.map((f) => [f.despues, f.mirar ?? null]))).toEqual({ Magdelenha: 'letras', 'Dino Maggiorana': 'artista', Pasó: null })
    expect(r.grupos.nom.map((f) => [f.despues, f.mirar ?? null])).toEqual([['Cancion', null]])
    // y el botón: de tres de internet sin tildar... (acá vienen tildados: se destildan para ver qué ofrecería)
    const sinTildar = r.grupos.net.map((f) => ({ ...f, on: false }))
    expect(porTipo(sinTildar).tipos.get('title')).toEqual([r.grupos.net.find((f) => f.despues === 'Pasó')!.clave])
    expect(porTipo(sinTildar).tipos.has('artist')).toBe(false)
  })
})
