// Discos y tapas dice «ya está para aplicar» solo de lo que la barra de arriba va a aplicar (revisión de E200, F1 bis). La tapa que
// sumó «Ordenar todo» sola (con internet), la destildada ahí o la que falló están en la lista pero sin elegir: la pantalla las
// ofrece para elegir (tildadas, con «la propone Ordenar») y al sumarlas quedan elegidas. Mira lo mismo que la barra: `paraAplicar`.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { Changes } from '@paila/core/changes'
import { albumGroups } from '@paila/core/albums'
import { tapasAlDia } from '@paila/core/covers-guardadas'
import { paraAplicar } from '@paila/core/aplicar'
import { apagar, claveCambio, sumadoAMano } from '@paila/core/revision-apagados'
import type { CoverProposal } from '@paila/shared/types'
import { esNueva } from '../apps/paila/ui/src/AlbumsCovers'
import { loQueAplicaLaBarra } from '../apps/paila/ui/src/aplicarOpciones'

const abiertas: { db: Db; dir: string }[] = []
afterEach(() => { for (const a of abiertas.splice(0)) { a.db.close(); fs.rmSync(a.dir, { recursive: true, force: true }) } })

/** Una base con un disco de tres temas (sin archivos: acá solo se mira qué dice la lista). */
function base() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-tapas-'))
  const db = openDb(path.join(dir, 'paila.db'))
  abiertas.push({ db, dir })
  db.exec("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'PRUEBA', '', '2026-01-01T00:00:00.000Z')")
  db.exec("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '2026-01-01T00:00:00.000Z')")
  const poner = db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, codec, artist, title, album, track) VALUES (1, ?, 1000, 1000, 'musica', 'mp3', 'mp3', 'Charly', ?, 'Disco C', ?)")
  const ids = [1, 2, 3].map((k) => Number(poner.run(`Charly/Disco C/0${k} - tema ${k}.mp3`, `tema ${k}`, String(k)).lastInsertRowid))
  const disco = albumGroups(db)[0]
  const p: CoverProposal = { key: disco.key, dir: disco.dir, artist: 'Charly', album: 'Disco C', tracks: 3, current: null, without: 3, folder: null,
    proposed: { sha: 'abc', width: 1200, height: 1200, bytes: 1, source: 'prueba' }, embed: 3, folderFile: false, windowsFolder: false, why: null }
  const changes = new Changes(db, () => null, 'ffmpeg-que-no-se-usa', path.join(dir, 'resguardo'))
  /** La tapa nueva de cada tema, en la lista, como la deja `Covers.stage` (core/covers.ts). */
  const sumar = () => { for (const id of ids) db.prepare("INSERT INTO pending_changes (file_id, field, before, after, created_at) VALUES (?, 'cover', NULL, ?, '2026-12-01T10:00:00.000Z') ON CONFLICT (file_id, field) DO UPDATE SET after = excluded.after").run(id, '{"mime":"image/jpeg","ref":"abc"}') }
  const alDia = () => tapasAlDia(db, [p], '2000-01-01')[0]
  const enLaBarra = () => loQueAplicaLaBarra(paraAplicar(db, changes)).filter((c) => c.field === 'cover').length
  return { db, ids, alDia, sumar, enLaBarra }
}

describe('Discos y tapas: «ya está para aplicar» es lo que aplica la barra de arriba', () => {
  it('la tapa que sumó Ordenar sola está en la lista pero sin elegir: se ofrece para elegir y la barra no la cuenta', () => {
    const x = base()
    expect(x.alDia()).toMatchObject({ staged: false })
    expect(esNueva(x.alDia())).toBe(true)
    x.sumar() // Ordenar, con el sí de internet (ipc/albums.ts, `c.internet.tapas`): no anota nada como elegido
    expect(x.alDia()).toMatchObject({ staged: true, sinElegir: true })
    expect(esNueva(x.alDia())).toBe(true) // sigue con su casilla: el botón «Sumar las tildadas» la incluye
    expect(x.enLaBarra()).toBe(0)
  })

  it('al sumarla desde Discos y tapas queda elegida: «ya está para aplicar», y la barra cuenta sus 3 temas', () => {
    const x = base()
    x.sumar()
    sumadoAMano(x.db, { cambios: x.ids.map((id) => ({ id, field: 'cover' })) }) // lo que hace covers:stage con lo que armó (ipc/albums.ts)
    const d = x.alDia()
    expect(d.staged).toBe(true)
    expect(d.sinElegir).toBeUndefined()
    expect(esNueva(d)).toBe(false)
    expect(x.enLaBarra()).toBe(3)
  })

  it('elegida pero destildada después en Ordenar, o con una falla al aplicar: tampoco «ya está», la barra no la aplica', () => {
    const x = base()
    x.sumar()
    sumadoAMano(x.db, { cambios: x.ids.map((id) => ({ id, field: 'cover' })) })
    apagar(x.db, [claveCambio(x.ids[0], 'cover')])
    expect(x.alDia()).toMatchObject({ staged: true, sinElegir: true })
    expect(x.enLaBarra()).toBe(2)
    apagar(x.db, [claveCambio(x.ids[0], 'cover')], false)
    expect(x.alDia().sinElegir).toBeUndefined()
    x.db.prepare("INSERT INTO pending_meta (file_id, field, error, error_at) VALUES (?, 'cover', 'no se pudo escribir', '2026-12-01T11:00:00.000Z')").run(x.ids[1])
    expect(x.alDia()).toMatchObject({ staged: true, sinElegir: true })
    expect(x.enLaBarra()).toBe(2)
  })

  it('una tapa ya puesta no se ofrece, esté o no elegida', () => {
    expect(esNueva({ proposed: { sha: 'a' }, puesta: true } as CoverProposal)).toBe(false)
    expect(esNueva({ proposed: null } as CoverProposal)).toBe(false)
  })
})
