// Solo mayúsculas, acentos o signos del nombre del archivo: van sin tildar de fábrica (core/revision-letras.ts), también en Ordenar;
// lo que la persona tildó, destildó o eligió en otra pantalla no se le cambia.
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { proponerMover } from '@paila/core/propuestas'
import { destildarSoloLetras } from '@paila/core/revision-letras'
import { apagados, apagar, claveProp, limpiarApagados, sumadoAMano } from '@paila/core/revision-apagados'
import { marcaBase } from '@paila/core/marca-base'

let dir = '', lib: Library
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-letras-')); lib = new Library(path.join(dir, 'paila.db'), '')
  lib.db.exec("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'x', 'x', 'X:/'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')")
  for (const [id, rel] of [[1, 'A/uno.mp3'], [2, 'A/dos.mp3'], [3, 'A/tres.mp3']] as const) lib.db.prepare("INSERT INTO files (id, root_id, rel_path, ext, size, mtime, kind) VALUES (?, 1, ?, 'mp3', 1, 1, 'musica')").run(id, rel)
})
afterEach(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })
const va = (id: number, from: string, to: string) => proponerMover(lib.db, [{ fileId: id, rootId: 1, from, to }])
const armar = () => { destildarSoloLetras(lib.db); limpiarApagados(lib.db) }
const off = () => [...apagados(lib.db)].sort()
const k = (id: number) => claveProp(id, 'mover')

describe('solo letras, sin tildar de fábrica', () => {
  it('destilda solo las que cambian letras, y rearmar no escribe nada más', () => {
    va(1, 'A/uno.mp3', 'A/Uno.mp3'); va(2, 'A/dos.mp3', 'B/dos.mp3')
    armar(); expect(off()).toEqual([k(1)])
    const m = marcaBase(lib.db); destildarSoloLetras(lib.db); expect(marcaBase(lib.db)).toBe(m)
  })
  it('la que tildás queda tildada; la elegida en otra pantalla no se toca', () => {
    va(1, 'A/uno.mp3', 'A/Uno.mp3'); va(2, 'A/dos.mp3', 'A/Dos.mp3'); sumadoAMano(lib.db, { mover: [2] })
    armar(); apagar(lib.db, [k(1)], false); armar()
    expect(off()).toEqual([])
  })
  it('si pasa a cambiar de carpeta, vuelve a tildarse sola; la que habías destildado vos, no', () => {
    va(1, 'A/uno.mp3', 'A/Uno.mp3'); va(2, 'A/dos.mp3', 'A/Dos.mp3'); apagar(lib.db, [k(2)])
    armar(); va(1, 'A/uno.mp3', 'B/Uno.mp3'); va(2, 'A/dos.mp3', 'B/Dos.mp3'); armar()
    expect(off()).toEqual([k(2)])
  })
  it('con «No tocar mis carpetas» se olvida: al volver, sin tildar de nuevo', () => {
    va(1, 'A/uno.mp3', 'A/Uno.mp3'); armar()
    lib.db.exec('DELETE FROM propuestas'); armar(); expect(off()).toEqual([])
    va(1, 'A/uno.mp3', 'A/Uno.mp3'); armar(); expect(off()).toEqual([k(1)])
  })
  it('la que tildaste sigue tildada aunque vaya y vuelva de otra carpeta', () => {
    va(1, 'A/uno.mp3', 'A/Uno.mp3'); armar(); apagar(lib.db, [k(1)], false); armar()
    va(1, 'A/uno.mp3', 'B/Uno.mp3'); armar(); va(1, 'A/uno.mp3', 'A/Uno.mp3'); armar()
    expect(off()).toEqual([])
  })
  it('la tildaste y te arrepentiste: destildada queda, también si pasa a cambiar de carpeta', () => {
    va(1, 'A/uno.mp3', 'A/Uno.mp3'); armar(); apagar(lib.db, [k(1)], false); armar(); apagar(lib.db, [k(1)]); armar()
    va(1, 'A/uno.mp3', 'B/Uno.mp3'); armar(); expect(off()).toEqual([k(1)])
  })
  it('«No tocar» y enseguida otra forma, sin el armado entero en el medio: la que ahora cambia de carpeta va tildada', () => {
    va(1, 'A/uno.mp3', 'A/Uno.mp3'); va(2, 'A/dos.mp3', 'A/Dos.mp3'); apagar(lib.db, [k(2)]); destildarSoloLetras(lib.db)
    lib.db.exec('DELETE FROM propuestas'); destildarSoloLetras(lib.db)
    va(1, 'A/uno.mp3', 'B/Uno.mp3'); va(2, 'A/dos.mp3', 'B/Dos.mp3'); destildarSoloLetras(lib.db)
    expect(off()).toEqual([k(2)])
  })
})
