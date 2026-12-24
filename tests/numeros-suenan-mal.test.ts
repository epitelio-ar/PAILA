// E206: «suenan mal» es una sola cuenta. El Inicio decía 1.130, Sonido 1.126 y Mejorar calidad 2.195, con 1.065 ya cambiados y el cartel
// «mala nota» puesto. El Inicio (temasPorMejorar) y la lista (Wanted.list: Sonido y Mejorar calidad) tienen que dar los mismos temas.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { Wanted } from '@paila/core/wanted'
import { temasPorMejorar } from '@paila/core/por-mejorar'
import { sonido } from '@paila/core/estado-grupos'
import { dejadosDe, dejarComoEsta } from '@paila/core/estado-dejar'
import { reemplazarAMano } from '@paila/core/sonido-reemplazos'

const C = { desde: 'D' as const, fakes: true, rekordbox: false, mp3like: false }

describe('lo que suena mal: el mismo número en todos lados', () => {
  let dir: string, db: Db, wanted: Wanted
  const add = (title: string, nota: string | null) => {
    const id = Number(db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, artist, title, duration) VALUES (1, ?, 1000, 1, 'musica', 'mp3', 'Artista', ?, 200)").run(`M/${title}.mp3`, title).lastInsertRowid)
    if (nota) db.prepare("INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, grade) VALUES (?, 1, 1, 1, 'x', ?)").run(id, nota)
    return id
  }
  const nota = (id: number, g: string) => db.prepare('UPDATE analysis SET grade = ? WHERE file_id = ?').run(g, id)
  const estado = (id: number) => wanted.list(C).find((i) => i.fileId === id)?.status
  const reemplazo = (id: number) => Number(db.prepare("INSERT INTO replacements (file_id, old_row, old_trash_rel, new_rel, created_at) VALUES (?, '{}', 'a', 'b', 'x')").run(id).lastInsertRowid)
  /** Los que siguen por mejorar: según el Inicio y según la lista. */
  const inicio = () => temasPorMejorar(db, C).map((t) => t.title).sort()
  const lista = () => wanted.list(C).filter((i) => i.fileId != null && (i.status === 'pendiente' || i.status === 'pedido')).map((i) => i.title).sort()

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-numeros-'))
    db = openDb(path.join(dir, 'paila.db'))
    db.exec("INSERT INTO volumes (id, serial, last_mount) VALUES (1, 'X', 'C:\\\\'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', 'x')")
    wanted = new Wanted(db)
  })
  afterEach(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

  it('lo que ya llegó no se cuenta en el Inicio: espera que lo apliques, y Sonido lo muestra en «Llegaron»', () => {
    const a = add('Llegó', 'D'); add('Falta', 'D')
    wanted.arrived({ fileId: a }, 'C:/bajado.flac')
    expect(lista()).toEqual(['Falta'])
    expect(inicio()).toEqual(['Falta'])
  })

  it('un reemplazo deshecho vuelve a contar en los dos (el Inicio no lo contaba)', () => {
    const a = add('Deshecho', 'D'), r = reemplazo(a)
    wanted.replaced(a, r, 'C:/bajado.flac'); nota(a, 'A')
    expect([inicio(), lista()]).toEqual([[], []])
    db.prepare("UPDATE replacements SET undone_at = 'x' WHERE id = ?").run(r); nota(a, 'D')
    expect(lista()).toEqual(['Deshecho'])
    expect(inicio()).toEqual(['Deshecho'])
  })

  it('un tema pedido que hoy suena bien (lo cambiaste por otro camino) sale solo: no cuenta ni se vuelve a mandar', () => {
    const a = add('Ya mejoró', 'D')
    wanted.setStatus(`f${a}`, 'pedido')
    expect(lista()).toEqual(['Ya mejoró'])
    nota(a, 'A')
    expect([inicio(), lista(), estado(a)]).toEqual([[], [], 'reemplazado'])
    expect(wanted.export('napia-csv', C, { que: 'calidad' }).count).toBe(0)
  })

  it('no confunde «mejoró» con otra cosa: cambiaste las casillas, o todavía no se volvió a analizar', () => {
    const b = add('Sigue en C', 'C'), s = add('Sin analizar', 'D')
    wanted.setStatus(`f${b}`, 'pedido'); wanted.setStatus(`f${s}`, 'pedido') // C desde la C (lo que anota ensure); acá se mira desde la D
    db.prepare('DELETE FROM analysis WHERE file_id = ?').run(s)
    expect(lista()).toEqual(['Sigue en C', 'Sin analizar'])
    expect(inicio()).toEqual(['Sigue en C', 'Sin analizar'])
  })

  it('si lo volvés a poner a mano como pendiente aunque suene bien, se queda', () => {
    const a = add('Lo quiero igual', 'D')
    wanted.setStatus(`f${a}`, 'pedido'); nota(a, 'A')
    wanted.setStatus(`f${a}`, 'pendiente')
    expect([estado(a), inicio()]).toEqual(['pendiente', ['Lo quiero igual']])
  })

  it('«Dejar como está» también vale para uno que ya habías pedido', () => {
    const a = add('Dejado', 'D')
    wanted.setStatus(`f${a}`, 'pedido'); dejarComoEsta(db, 'sonido', [a])
    expect(sonido(db, dejadosDe(db, 'sonido')).n).toBe(0)
    expect(lista()).toEqual([])
  })

  it('uno ya reemplazado no sigue diciendo «mala nota» con la copia buena puesta; si la nueva también es mala, sí', () => {
    const a = add('Quedó bien', 'D'), b = add('Sigue mal', 'F')
    for (const id of [a, b]) { wanted.setStatus(`f${id}`, 'pedido'); wanted.replaced(id, reemplazo(id), 'x') }
    nota(a, 'A'); nota(b, 'D')
    const m = new Map(wanted.list(C).map((i) => [i.title, i.reasons]))
    expect([m.get('Quedó bien'), m.get('Sigue mal')]).toEqual([[], ['nota']])
  })

  it('uno ya cambiado cuya copia nueva quedó en D vuelve a «suenan mal» y a la lista; en B, o sin analizar todavía, no', () => {
    const d = add('Quedó en D', 'F'), b = add('Quedó en B', 'F'), s = add('Recién cambiado', 'F')
    for (const id of [d, b, s]) { wanted.setStatus(`f${id}`, 'pedido'); wanted.replaced(id, reemplazo(id), 'x') }
    nota(d, 'D'); nota(b, 'B')
    db.prepare('DELETE FROM analysis WHERE file_id = ?').run(s) // lo que hace el reemplazo, hasta que se analiza el nuevo
    expect([inicio(), lista()]).toEqual([['Quedó en D'], ['Quedó en D']])
    expect(wanted.export('napia-csv', C, { que: 'calidad' }).text).toContain('Quedó en D')
    // llegó otra copia: espera en «Llegaron»; y «Ignorar» lo saca
    wanted.arrived({ fileId: d }, 'C:/otra.flac'); wanted.arrived({ fileId: b }, 'C:/otra2.flac')
    expect([estado(d), estado(b), inicio()]).toEqual(['llego', 'reemplazado', []])
    wanted.setStatus(`f${d}`, 'ignorar')
    expect([lista(), inicio()]).toEqual([[], []])
  })

  it('el «Reemplazar» a mano se anota como uno de la Bandeja: el tema no queda «Pedido»', async () => {
    const a = add('A mano', 'D'), replacementId = reemplazo(a)
    wanted.setStatus(`f${a}`, 'pedido')
    const replacer = { replace: async () => { db.prepare('DELETE FROM analysis WHERE file_id = ?').run(a); return { replacementId, newRel: 'M/A mano.flac' } } } as unknown as Parameters<typeof reemplazarAMano>[0]['replacer']
    expect(await reemplazarAMano({ replacer, wanted }, a, 'C:/elegido.flac', { keepTags: true, keepCover: true, sameName: true })).toMatchObject({ newRel: 'M/A mano.flac' })
    expect([estado(a), inicio()]).toEqual(['reemplazado', []])
    expect(fs.readFileSync(path.join(__dirname, '../apps/paila/electron/ipc/quality.ts'), 'utf8')).toContain('reemplazarAMano({ replacer, wanted: c.wanted }')
  })
})

describe('lo que no se manda a NAPIA se marca igual en Sonido y en «Mejorar calidad»', () => {
  it('sin artista o con un título genérico queda marcado; también lo ya reemplazado, por si le cambiás el estado', async () => {
    const { marcarLoQueNoVa } = await import('@paila/core/no-se-manda')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-numeros-')), db = openDb(path.join(dir, 'paila.db'))
    const i = (key: string, artist: string, title: string, status = 'pedido') => ({ key, artist, title, status }) as unknown as Parameters<typeof marcarLoQueNoVa>[1][number]
    const r = marcarLoQueNoVa(db, [i('a', 'Soda Stereo', 'Signos'), i('b', '', 'Pista 12'), i('c', '', 'Pista 13', 'reemplazado')])
    db.close(); fs.rmSync(dir, { recursive: true, force: true })
    expect(r.map((x) => !!x.noSeManda)).toEqual([false, true, true])
  })
})
