// El índice en memoria de «el mismo archivo» (core/mismo-archivo.ts) sigue solo lo que cambia en la tabla `files`. Antes se
// rearmaba entero (0,28 s con 100.000 temas) con cualquier escritura en la base, también las de la Bandeja al guardar lo que
// revisó: una vez por llegada. Acá: que no se rearme por lo que no le toca, y que nunca conteste con lo viejo (un tema que cambió
// de lugar, entró, salió, fue a la papelera, una transacción que se deshizo, otra conexión que escribió).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { Library } from '@paila/core/library'
import { transaction } from '@paila/core/db'
import { findFfprobe } from '@paila/core/probe'
import { temaDeEsteArchivo } from '@paila/core/mismo-archivo'

let dir: string, lib: Library, raiz: number
const M = (rel = '') => path.join(dir, 'M', ...rel.split('/').filter(Boolean))
const poner = (rel: string, texto: string) => { fs.mkdirSync(path.dirname(M(rel)), { recursive: true }); fs.writeFileSync(M(rel), texto) }
const rootPath = (id: number) => lib.roots().find((r) => r.id === id)?.path ?? null
const tema = (rel: string) => temaDeEsteArchivo(lib.db, M(rel), { raiz: rootPath })?.id ?? null
const idDe = (rel: string) => (lib.db.prepare('SELECT id FROM files WHERE rel_path = ?').get(rel) as { id: number }).id
/** Cuántas veces se armó el índice entero: la consulta que recorre toda la tabla. */
const armados = () => {
  const espia = vi.spyOn(lib.db, 'prepare')
  return () => espia.mock.calls.filter(([sql]) => /^SELECT id, root_id AS r, rel_path AS p, size AS s FROM files WHERE trashed_at/.test(String(sql))).length
}
/** El disco no distingue mayúsculas (Windows, la Mac de fábrica): la fila puede decir «ROCK» y el archivo estar en «Rock». */
let sinMayusculas = false

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-indice-'))
  poner('Rock/Tema.mp3', 'uno'); poner('Rock/Otro.mp3', 'dos, más largo'); poner('Pop/Tercero.mp3', 'tres, el más largo de todos')
  lib = new Library(path.join(dir, 'paila.db'), findFfprobe())
  raiz = (await lib.addRoot(M(), [{ rel: '', kind: 'musica' }])).id
  await lib.scan()
  // una llegada que espera adentro de tu música, sin fila, y un enlace duro a un tema (otro nombre, el mismo archivo)
  poner('NAPIA/llegada.mp3', 'una llegada que no es de nadie')
  fs.linkSync(M('Rock/Tema.mp3'), M('NAPIA/el mismo tema.mp3'))
  sinMayusculas = fs.existsSync(M('ROCK/TEMA.MP3'))
}, 60_000)
afterEach(() => vi.restoreAllMocks())
afterAll(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('el índice sigue lo que cambia en `files`', () => {
  it('se arma una vez; escribir en otras tablas (lo que la Bandeja guarda de cada llegada) no lo rearma', () => {
    const veces = armados()
    expect([tema('NAPIA/llegada.mp3'), tema('NAPIA/el mismo tema.mp3')]).toEqual([null, idDe('Rock/Tema.mp3')])
    const antes = veces()
    expect(antes).toBeLessThanOrEqual(1)
    for (let i = 0; i < 50; i++) {
      lib.db.prepare("INSERT INTO inbox_items (path, size, mtime, result, checked_at) VALUES (?, 1, 1, '{}', '')").run(`x${i}`)
      lib.db.prepare("INSERT INTO settings (key, value) VALUES (?, 'x') ON CONFLICT (key) DO UPDATE SET value = 'y'").run(`prueba${i % 3}`)
      expect([tema('NAPIA/llegada.mp3'), tema('NAPIA/el mismo tema.mp3')]).toEqual([null, idDe('Rock/Tema.mp3')])
    }
    expect(veces()).toBe(antes)
  })

  it('un tema que cambia de lugar o de tamaño en la base, entra, va a la papelera, vuelve o se borra: la respuesta es la de ahora, sin rearmar', () => {
    tema('NAPIA/llegada.mp3')
    const veces = armados(), id = idDe('Rock/Tema.mp3'), otro = idDe('Rock/Otro.mp3')
    // el enlace duro se reconoce por el tamaño: si la base anota otro tamaño, ya no es candidato; si vuelve, sí
    lib.db.prepare('UPDATE files SET size = size + 100 WHERE id = ?').run(id)
    expect(tema('NAPIA/el mismo tema.mp3')).toBeNull()
    lib.db.prepare('UPDATE files SET size = size - 100 WHERE id = ?').run(id)
    expect(tema('NAPIA/el mismo tema.mp3')).toBe(id)
    lib.db.prepare("UPDATE files SET trashed_at = 'hoy' WHERE id = ?").run(id)
    expect(tema('NAPIA/el mismo tema.mp3')).toBeNull()
    lib.db.prepare('UPDATE files SET trashed_at = NULL WHERE id = ?').run(id)
    expect(tema('NAPIA/el mismo tema.mp3')).toBe(id)
    if (sinMayusculas) {
      // la carpeta renombrada a mano («Rock» → «ROCK») sin escanear: la fila dice otra cosa que el disco, y se encuentra igual
      lib.db.prepare("UPDATE files SET rel_path = 'ROCK/OTRO.MP3' WHERE id = ?").run(otro)
      expect(tema('Rock/Otro.mp3')).toBe(otro)
      lib.db.prepare("UPDATE files SET rel_path = 'Jazz/Otro.mp3' WHERE id = ?").run(otro)
      expect(tema('Rock/Otro.mp3')).toBeNull()
      lib.db.prepare("UPDATE files SET rel_path = 'Rock/Otro.mp3' WHERE id = ?").run(otro)
      // una fila nueva para la llegada, con otras mayúsculas; y después se borra
      const nueva = Number(lib.db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext) VALUES (?, 'napia/LLEGADA.mp3', 30, 0, 'musica', 'mp3')").run(raiz).lastInsertRowid)
      expect(tema('NAPIA/llegada.mp3')).toBe(nueva)
      lib.db.prepare('DELETE FROM files WHERE id = ?').run(nueva)
      expect(tema('NAPIA/llegada.mp3')).toBeNull()
    }
    expect(veces()).toBe(0)
  })

  it('una transacción que se deshace no deja nada viejo: adentro se ve lo de adentro, y después, lo de antes', () => {
    tema('NAPIA/llegada.mp3')
    const id = idDe('Rock/Tema.mp3')
    expect(() => transaction(lib.db, () => {
      lib.db.prepare("UPDATE files SET trashed_at = 'hoy' WHERE id = ?").run(id)
      expect(tema('NAPIA/el mismo tema.mp3')).toBeNull() // a mitad de camino, lo que hay
      throw new Error('se corta')
    })).toThrow('se corta')
    expect(tema('NAPIA/el mismo tema.mp3')).toBe(id)
    transaction(lib.db, () => { lib.db.prepare("UPDATE files SET trashed_at = 'hoy' WHERE id = ?").run(id) })
    expect(tema('NAPIA/el mismo tema.mp3')).toBeNull()
    lib.db.prepare('UPDATE files SET trashed_at = NULL WHERE id = ?').run(id)
    expect(tema('NAPIA/el mismo tema.mp3')).toBe(id)
  })

  it('si escribe otra conexión (otro programa, una copia de PAILA), se rearma y contesta bien', () => {
    tema('NAPIA/llegada.mp3')
    const veces = armados(), id = idDe('Rock/Tema.mp3'), otra = new DatabaseSync(path.join(dir, 'paila.db'))
    try {
      otra.prepare("UPDATE files SET trashed_at = 'hoy' WHERE id = ?").run(id)
      expect(tema('NAPIA/el mismo tema.mp3')).toBeNull()
      // armado sin ese tema (estaba en la papelera): cuando vuelve, por esta conexión, entra sin rearmar
      lib.db.prepare('UPDATE files SET trashed_at = NULL WHERE id = ?').run(id)
      expect(tema('NAPIA/el mismo tema.mp3')).toBe(id)
      expect(veces()).toBe(1)
    } finally { otra.close() }
  })

  it('un cambio grande (un escaneo que toca miles de temas) no se anota de a uno para siempre: se rearma una vez', () => {
    tema('NAPIA/llegada.mp3')
    const veces = armados(), id = idDe('Rock/Tema.mp3')
    const alta = lib.db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext) VALUES (?, ?, ?, 0, 'musica', 'mp3')")
    transaction(lib.db, () => { for (let i = 0; i < 6000; i++) alta.run(raiz, `Muchos/${i}.mp3`, 1_000_000 + i) })
    expect((lib.db.prepare('SELECT COUNT(*) AS n FROM paila_files_tocadas').get() as { n: number }).n).toBeLessThan(5100)
    expect([tema('NAPIA/el mismo tema.mp3'), tema('NAPIA/llegada.mp3')]).toEqual([id, null])
    expect(veces()).toBe(1)
    expect(lib.db.prepare('SELECT COUNT(*) AS n FROM paila_files_tocadas').get()).toEqual({ n: 0 })
    lib.db.prepare("DELETE FROM files WHERE rel_path LIKE 'Muchos/%'").run()
    expect(tema('NAPIA/el mismo tema.mp3')).toBe(id)
  })
})
