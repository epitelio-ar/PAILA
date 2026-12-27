// Quien eligió «No tocar mis carpetas» no tiene nada pendiente en Carpetas, ni en el Inicio ni en la columna de Arreglar. Decía «Tu música
// está ordenada» al lado de «Carpetas 18.808» (revisión del paso 1, 27/12). Sin archivos: alcanza con la base.
import { afterEach, describe, expect, it } from 'vitest'
import type { Changes } from '@paila/core/changes'
import type { Trash } from '@paila/core/trash'
import { openDb, type Db } from '@paila/core/db'
import { Estado } from '@paila/core/estado'
import { Organizer } from '@paila/core/organizer'
import { elegirCarpetas } from '@paila/core/revision-armar'
import { renglones } from '../apps/paila/ui/src/Estado.lista'

const REGLA = { rule: '%artista%/%año% - %album%/%n% - %titulo%', dest: 'Biblioteca' } // idioma-ok: la regla y la carpeta de fábrica
let db: Db
afterEach(() => db.close())

describe('Carpetas, cuando elegiste no tocarlas', () => {
  it('no es un pendiente; al elegir una forma vuelve a contar', () => {
    db = openDb(':memory:')
    db.exec("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')")
    db.exec("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')")
    db.exec("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, artist, title, album, year, track) VALUES (1, 1, 'Descargas/uno.mp3', 10, 5, 'musica', 'mp3', 'La Renga', 'Uno', 'Disco A', 1996, 1)")
    const organizer = new Organizer(db, () => 'C:/M'), estado = new Estado(db, { pathOf: () => null, organizer, buscarRepetidos: async () => [] })
    const d = { db, organizer, changes: { pending: () => [] } as unknown as Changes, trash: {} as Trash }
    const carpetas = () => estado.leer().grupos.carpetas
    const renglon = () => renglones(estado.leer()).find((r) => r.clave === 'carpetas')
    expect(carpetas().n).toBe(1)
    elegirCarpetas(d, null) // el mismo Estado, sin otro cambio en la base: la cuenta de antes no vale más
    expect(carpetas()).toEqual({ n: 0, filas: [], dejados: 0, noTocar: true })
    expect(renglon()).toMatchObject({ como: 'hecho', texto: 'elegiste no tocarlas' })
    elegirCarpetas(d, REGLA)
    expect(carpetas().n).toBe(1)
  })
})
