// Cuándo llegó cada tema (core/vistos.ts, v65): el escaneo anota la primera vez que ve un tema y no la cambia; lo que ya estaba
// recibe una fecha que no puede ser posterior a la verdadera; «Llegaron hace poco» del Inicio, la regla «Agregados en los últimos
// N días» y la fecha de alta que va a Rekordbox dejan de creer que un tema llegó cuando PAILA le escribió los tags (en la base de
// El autor, 3.078 temas de hace años decían 2026). Nació del informe docs/pruebas/2026-12-13-resumen-del-anio.md.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { openDb, transaction, type Db } from '@paila/core/db'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { Playlists } from '@paila/core/playlists'
import { recentAlbums } from '@paila/core/inicio'
import { MIGRATIONS_2 } from '@paila/core/migrations-2'
import { diaDeAlta, joinVistos, llegadaSql } from '@paila/core/vistos'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-vistos-'))
const abiertas: { close: () => void }[] = []
afterAll(() => { for (const d of abiertas) d.close(); fs.rmSync(dir, { recursive: true, force: true }) })

const DIA = 86_400_000
const AGREGADA = Date.parse('2026-10-17T21:00:00Z') // el día que se agregó la carpeta
const iso = (ms: number) => new Date(ms).toISOString()

/** Una base con una carpeta agregada el 17/10 y temas con su fecha de archivo y su «visto» (null: sin fila en `vistos`). */
function base(name: string, temas: { rel: string; album?: string; mtime: number; visto: number | null }[]): Db {
  const db = openDb(path.join(dir, name))
  abiertas.push(db)
  transaction(db, () => {
    db.exec("INSERT INTO volumes (serial, label, last_mount) VALUES ('X', 'X', 'C:\\')")
    db.prepare("INSERT INTO roots (volume_id, rel_path, added_at) VALUES (1, 'M', ?)").run(iso(AGREGADA))
    const f = db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, artist, album, track, probed_at) VALUES (1, ?, 1, ?, 'musica', 'mp3', 'A', ?, ?, ?)")
    const v = db.prepare('INSERT INTO vistos (file_id, at) VALUES (?, ?)')
    temas.forEach((t, i) => {
      f.run(t.rel, t.mtime, t.album ?? null, String(i + 1), iso(Date.now()))
      if (t.visto != null) v.run(i + 1, iso(t.visto))
    })
  })
  return db
}
const llegada = (db: Db, id: number) => (db.prepare(`SELECT ${llegadaSql()} AS l FROM files f ${joinVistos()} WHERE f.id = ?`).get(id) as { l: number | null }).l
const disco = (nombre: string, mtime: number, visto: number) => [1, 2, 3].map((n) => ({ rel: `${nombre}/${n}.mp3`, album: nombre, mtime, visto }))

describe('cuándo llegó un tema', () => {
  const viejo = Date.parse('2015-03-01T12:00:00Z')
  const db = base('reglas.db', [
    { rel: 'ya-estaba.mp3', mtime: viejo, visto: AGREGADA + 60_000 }, // estaba cuando se agregó la carpeta y nadie lo tocó
    { rel: 'tocado.mp3', mtime: Date.parse('2026-11-20T10:00:00Z'), visto: AGREGADA + 60_000 }, // estaba, y PAILA le escribió los tags
    { rel: 'nuevo.mp3', mtime: viejo, visto: Date.parse('2026-12-01T10:00:00Z') }, // llegó después (la Bandeja, una carpeta copiada)
    { rel: 'sin-fila.mp3', mtime: viejo, visto: null },
  ])
  it('lo que ya estaba vale por la fecha del archivo, solo si nadie lo tocó después', () => {
    expect(llegada(db, 1)).toBe(viejo)
    expect(llegada(db, 2)).toBeNull() // antes decía noviembre de 2026: no se sabe, y no se inventa
  })
  it('lo que llegó después de agregar la carpeta vale por el día en que PAILA lo vio, aunque el archivo sea viejo', () => {
    expect(llegada(db, 3)).toBe(Date.parse('2026-12-01T10:00:00Z'))
  })
  it('sin fila en vistos (una base armada a mano), la fecha del archivo como antes', () => {
    expect(llegada(db, 4)).toBe(viejo)
  })
  it('el día de alta para Rekordbox: cuándo llegó, o si no se sabe cuándo lo vio PAILA (nunca la última lectura)', () => {
    expect(diaDeAlta({ llegadaMs: viejo, vistoAt: iso(AGREGADA), probedAt: '2026-12-11T00:00:00Z' })).toBe('2015-03-01')
    expect(diaDeAlta({ llegadaMs: null, vistoAt: iso(AGREGADA), probedAt: '2026-12-11T00:00:00Z' })).toBe('2026-10-17')
    // m8: el día de la compu, no el de la hora universal (a las 23:30 sigue siendo ese día, en cualquier huso)
    expect(diaDeAlta({ llegadaMs: new Date(2026, 11, 13, 23, 30).getTime(), probedAt: null })).toBe('2026-12-13')
    expect(diaDeAlta({ llegadaMs: new Date(2026, 11, 13, 0, 15).getTime(), probedAt: null })).toBe('2026-12-13')
  })
})

describe('el Inicio y las playlists', () => {
  it('«Llegaron hace poco» no pone arriba un disco viejo porque PAILA le escribió los tags', () => {
    const hace = Date.now()
    const db = base('inicio.db', [
      ...disco('Retocado', hace - DIA, AGREGADA + 1000), // estaba desde el principio; PAILA le cambió los tags ayer
      ...disco('Intacto', Date.parse('2024-05-01T00:00:00Z'), AGREGADA + 1000),
      ...disco('Llegó', Date.parse('2019-01-01T00:00:00Z'), Date.parse('2026-12-10T00:00:00Z')), // copiado el 10/12, archivo de 2019
    ])
    expect(recentAlbums(db).map((a) => a.album)).toEqual(['Llegó', 'Intacto'])
  })

  it('«Agregados en los últimos N días» no suma lo que PAILA volvió a leer', () => {
    const hoy = Date.now()
    const db = base('reglas-pl.db', [
      { rel: 'retocado.mp3', mtime: hoy - DIA, visto: AGREGADA + 1000 },
      { rel: 'nuevo.mp3', mtime: Date.parse('2019-01-01T00:00:00Z'), visto: hoy - 2 * DIA },
    ])
    db.exec('UPDATE files SET probed_at = ' + `'${iso(hoy)}'`) // los dos se leyeron hoy: antes los dos contaban como agregados
    expect(new Playlists(db, () => '').smart({ addedDays: 7 })).toEqual([2])
  })
})

describe('el escaneo y la migración', () => {
  it('el escaneo anota la primera vez y no la cambia al volver a leer el tema con tags nuevos', async () => {
    const m = path.join(dir, 'M')
    fs.mkdirSync(m)
    const tema = path.join(m, 'a.mp3')
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-metadata', 'title=Uno', tema])
    const lib = new Library(path.join(dir, 'escaneo.db'), findFfprobe())
    abiertas.push(lib)
    await lib.addRoot(m, [{ rel: '', kind: 'musica' }])
    await lib.scan()
    const visto = () => lib.db.prepare('SELECT v.at, f.probed_at AS p FROM vistos v JOIN files f ON f.id = v.file_id').all() as { at: string; p: string }[]
    const [antes] = visto()
    expect(antes.at).toBe(antes.p)
    lib.db.prepare("UPDATE vistos SET at = '2026-01-01T00:00:00.000Z'").run() // como si lo hubiera visto en enero
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-metadata', 'title=Uno (otra)', tema])
    fs.utimesSync(tema, new Date(), new Date(Date.now() + 5000))
    await lib.scan()
    const [despues] = visto()
    expect(despues.p).not.toBe(antes.p) // se volvió a leer
    expect(despues.at).toBe('2026-01-01T00:00:00.000Z') // y la primera vez sigue siendo la de enero
  })

  it('lo que ya estaba recibe la lectura más vieja de ese tema o de uno anotado después (nunca una fecha posterior a la verdadera)', () => {
    const db = base('migracion.db', [
      { rel: '1.mp3', mtime: 1, visto: null }, { rel: '2.mp3', mtime: 1, visto: null }, { rel: '3.mp3', mtime: 1, visto: null },
    ])
    // el 1 y el 2 entraron el 17/10 y el 2 se volvió a leer en diciembre (tags nuevos); el 3 entró el 20/10
    const p = db.prepare('UPDATE files SET probed_at = ? WHERE id = ?')
    p.run('2026-10-17T21:05:00.000Z', 1); p.run('2026-12-11T09:00:00.000Z', 2); p.run('2026-10-20T10:00:00.000Z', 3)
    db.exec(MIGRATIONS_2[MIGRATIONS_2.findIndex((s) => s.includes('CREATE TABLE IF NOT EXISTS vistos'))])
    const at = db.prepare('SELECT file_id AS id, at FROM vistos ORDER BY file_id').all() as { id: number; at: string }[]
    expect(at.map((r) => r.at)).toEqual(['2026-10-17T21:05:00.000Z', '2026-10-20T10:00:00.000Z', '2026-10-20T10:00:00.000Z'])
  })
})
