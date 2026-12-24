// Track ID: lo que se acepta queda ELEGIDO (core/trackid-aceptar.ts; revisión de E200, N3). La pantalla dice «Sumado a lo que vas a
// aplicar: revisalo en la barra de arriba»; sin la marca, la barra lo mostraba como «Ordenar propone…» y no lo aplicaba.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { Changes } from '@paila/core/changes'
import { paraAplicar } from '@paila/core/aplicar'
import { aceptarComentario, aceptarNombres } from '@paila/core/trackid-aceptar'
import { loQueAplicaLaBarra } from '../apps/paila/ui/src/aplicarOpciones'
import { montar } from './barra-apretar'

const abiertas: { db: Db; dir: string }[] = []
afterEach(() => { for (const a of abiertas.splice(0)) { a.db.close(); fs.rmSync(a.dir, { recursive: true, force: true }) } })

function base() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-trackid-'))
  const db = openDb(path.join(dir, 'paila.db'))
  abiertas.push({ db, dir })
  db.exec("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'PRUEBA', '', '2026-01-01T00:00:00.000Z')")
  db.exec("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '2026-01-01T00:00:00.000Z')")
  const poner = db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, codec, artist, title) VALUES (1, ?, 1000, 1000, 'musica', 'mp3', 'mp3', ?, ?)")
  const id = (rel: string, artist: string | null, title: string | null) => Number(poner.run(rel, artist, title).lastInsertRowid)
  const changes = new Changes(db, () => null, 'ffmpeg-que-no-se-usa', path.join(dir, 'resguardo'))
  return { db, changes, id, lista: () => paraAplicar(db, changes) }
}

describe('Track ID: lo aceptado queda elegido, y la barra de arriba lo aplica', () => {
  it('los nombres aceptados (artista, disco y título) entran como elegidos: «Para aplicar», no «Ordenar propone…»', () => {
    const x = base()
    const a = x.id('Track 05.mp3', null, 'Track 05'), b = x.id('sin nombre.mp3', null, null)
    expect(aceptarNombres(x.db, x.changes, [{ fileId: a, artist: 'Sumo', title: 'Mañana en el Abasto', album: 'Llegando los monos' }, { fileId: b, artist: null, title: 'Tema B' }])).toBe(2)
    const lista = x.lista()
    expect(lista.map((p) => `${p.sola ? 'sola' : 'elegido'} ${p.fileId} ${p.field}`).sort()).toEqual([`elegido ${a} album`, `elegido ${a} artist`, `elegido ${a} title`, `elegido ${b} title`])
    expect(loQueAplicaLaBarra(lista)).toHaveLength(4)
    const barra = montar({ pending: lista })
    expect(barra.dice()).toContain('Para aplicar: 4 en 2 temas')
    expect(barra.dice()).not.toContain('Ordenar propone')
  })

  it('lo que ya decía eso no entra ni queda con una marca suelta; cuenta solo los títulos que entraron', () => {
    const x = base()
    const a = x.id('a.mp3', 'Sumo', 'Viejo')
    expect(aceptarNombres(x.db, x.changes, [{ fileId: a, artist: 'Sumo', title: 'Nuevo' }])).toBe(1)
    expect(x.lista().map((p) => `${p.sola ? 'sola' : 'elegido'} ${p.field}`)).toEqual(['elegido title'])
    expect((x.db.prepare('SELECT COUNT(*) AS n FROM elegido_a_mano').get() as { n: number }).n).toBe(1)
  })

  it('el tracklist de un set, al comentario de su tag: también elegido', () => {
    const x = base()
    const set = x.id('Sets/set.mp3', 'DJ', 'Set')
    expect(aceptarComentario(x.db, x.changes, set, '00:00 Uno\n05:00 Dos')).toBe(1)
    expect(x.lista().map((p) => `${p.sola ? 'sola' : 'elegido'} ${p.field}`)).toEqual(['elegido comment'])
  })

  it('la app usa esas dos funciones (no arma los cambios por su cuenta)', () => {
    const s = fs.readFileSync(path.join(__dirname, '..', 'apps/paila/electron/ipc/sets.ts'), 'utf8')
    expect(s).toContain("pedido('trackid:aceptar', (_e, items: NombreAceptado[]) => aceptarNombres(c.lib.db, c.changes, items))")
    expect(s).toContain('aceptarComentario(c.lib.db, c.changes, id, value)')
    expect(s).not.toContain('c.changes.stage(')
  })
})
