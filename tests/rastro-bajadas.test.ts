// El rastro de lo que entró (core/rastro-bajadas.ts): un caso por cada cosa que encontró el rastro a mano de las colas de NAPIA del 07/12
// (D:\PAILA-trabajo\rastro-napia-2026-12-08) y por cada error que tenía ese rastro a mano (confundía el lugar con el archivo). Base de
// verdad con las filas escritas a mano (como las deja PAILA) y archivos chiquitos en una carpeta temporal.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { Rastreador, resumirRastro, type OpcionesRastro } from '@paila/core/rastro-bajadas'

let dir: string, lib: Library, M: string, root: number, o: OpcionesRastro
const abs = (rel: string) => path.join(M, ...rel.split('/'))
const escribir = (p: string) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 'x') }
const borrar = (p: string) => fs.rmSync(p, { force: true })
let reloj = Date.parse('2026-12-05T10:00:00Z')
const hora = () => new Date((reloj += 60_000)).toISOString()
/** Un archivo de la base (y en el disco, salvo `disco: false`). */
const archivo = (rel: string, x: { disco?: boolean; trashed?: string | null; missing?: string | null } = {}) => {
  if (x.disco !== false) escribir(abs(rel))
  return Number(lib.db.prepare('INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, trashed_at, missing_at) VALUES (?, ?, 1, 0, ?, ?, ?, ?)')
    .run(root, rel, 'musica', path.extname(rel).slice(1), x.trashed ?? null, x.missing ?? null).lastInsertRowid)
}
/** Ordenar lo movió (fileId null: como muchos movimientos viejos, sin el número de archivo). */
const mover = (id: number, de: string, a: string, fileId: number | null = id) => {
  lib.db.prepare('UPDATE files SET rel_path = ? WHERE id = ?').run(a, id)
  if (fs.existsSync(abs(de))) { escribir(abs(a)); borrar(abs(de)) }
  lib.db.prepare('INSERT INTO moves_log (batch_id, root_id, file_id, from_rel, to_rel, created_at) VALUES (1, ?, ?, ?, ?, ?)').run(root, fileId, de, a, hora())
}
let tanda = 0
/** Duplicados lo mandó a la papelera (quedándose con `kept`). */
const papelera = (id: number, kept: number | null, x: { vaciada?: string } = {}) => {
  const rel = (lib.db.prepare('SELECT rel_path AS r FROM files WHERE id = ?').get(id) as { r: string }).r
  const trashRel = `_PAILA/papelera/t${++tanda}/${rel}`
  const at = hora()
  borrar(abs(rel)); if (!x.vaciada) escribir(abs(trashRel))
  lib.db.prepare('UPDATE files SET trashed_at = ?, rel_path = ? WHERE id = ?').run(at, trashRel, id)
  lib.db.prepare('INSERT INTO trash_log (batch_id, file_id, orig_rel, trash_rel, reason, kept_id, created_at, purged_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(tanda, id, rel, trashRel, 'Duplicados', kept, at, x.vaciada ?? null)
}
/** Reemplazo: la fila `id` pasa a ser el archivo nuevo en `nuevo` (el viejo, a la papelera). */
const reemplazar = (id: number, nuevo: string) => {
  const viejo = (lib.db.prepare('SELECT rel_path AS r FROM files WHERE id = ?').get(id) as { r: string }).r
  borrar(abs(viejo)); escribir(abs(nuevo))
  lib.db.prepare('UPDATE files SET rel_path = ? WHERE id = ?').run(nuevo, id)
  return Number(lib.db.prepare('INSERT INTO replacements (file_id, old_row, old_trash_rel, new_rel, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(id, JSON.stringify({ rel_path: viejo }), `_PAILA/papelera/r/${viejo}`, nuevo, hora()).lastInsertRowid)
}
const seguir = (p: string, desde = '2026-12-05T09:00:00Z') => new Rastreador(lib.db, o).seguir({ path: p, desde })

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-rastro-'))
  M = path.join(dir, 'Música')
  fs.mkdirSync(M, { recursive: true })
  lib = new Library(path.join(dir, 'paila.db'), findFfprobe()!)
  root = (await lib.addRoot(M, [])).id
  o = { raices: lib.roots(), bandejas: [path.join(dir, 'NAPIA')] }
})
afterAll(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('rastro de lo que entró', () => {
  it('bajado adentro de tu Música y movido dos veces: dice dónde está hoy', () => {
    const d = archivo('PAILA - para conseguir/El Bordo - De nada.flac')
    mover(d, 'PAILA - para conseguir/El Bordo - De nada.flac', 'Biblioteca/El Bordo/De nada.flac')
    mover(d, 'Biblioteca/El Bordo/De nada.flac', 'Biblioteca/El Bordo/2002 - Carnaval/De nada.flac', null)
    const t = seguir(abs('PAILA - para conseguir/El Bordo - De nada.flac'))
    expect(t.grupo).toBe('nuevo')
    expect(t.hoy?.rel).toBe('Biblioteca/El Bordo/2002 - Carnaval/De nada.flac')
    expect(t.pasos.filter((p) => p.que === 'movido')).toHaveLength(2)
  })

  it('reemplazó a uno tuyo por Duplicados: se puede recuperar, y si se vació la papelera ya no', () => {
    const tuyo = archivo('Biblioteca/Indio/Amnesia.mp3'), tuyo2 = archivo('Biblioteca/Indio/Tsunami.mp3')
    const d = archivo('PAILA - para conseguir/Amnesia.flac'), d2 = archivo('PAILA - para conseguir/Tsunami.flac')
    papelera(tuyo, d); papelera(tuyo2, d2, { vaciada: hora() })
    const [a, b] = new Rastreador(lib.db, o).seguirTodos([abs('PAILA - para conseguir/Amnesia.flac'), abs('PAILA - para conseguir/Tsunami.flac')].map((p) => ({ path: p })))
    expect(a.grupo).toBe('reemplazo')
    expect(a.tuyas).toEqual([expect.objectContaining({ via: 'duplicados', rel: 'Biblioteca/Indio/Amnesia.mp3', recuperable: true, vaciada: false, fileId: tuyo })])
    expect(b.tuyas[0]).toMatchObject({ recuperable: false, vaciada: true })
    expect(resumirRastro([a, b]).tuyas).toEqual({ total: 2, recuperables: 1, vaciadas: 1 })
  })

  it('dos versiones tuyas en el mismo lugar, en días distintos: salen las dos, cada una con su fecha (La Renga, 2+2=3)', () => {
    const d = archivo('Biblioteca/La Renga/1994/2+2=3.flac')
    const vieja = archivo('Biblioteca/La Renga/2+2=3.mp3')
    papelera(vieja, d)
    const otra = archivo('Biblioteca/La Renga/2+2=3.mp3')
    papelera(otra, d)
    const t = seguir(abs('Biblioteca/La Renga/1994/2+2=3.flac'))
    expect(t.tuyas.map((v) => v.fileId).sort()).toEqual([vieja, otra].sort())
    expect(new Set(t.tuyas.map((v) => v.at)).size).toBe(2)
  })

  it('Duplicados al revés: el bajado fue a la papelera y se quedó el tuyo', () => {
    const tuyo = archivo('Biblioteca/Plan B/Mi Vecinita.flac')
    const d = archivo('PAILA - para conseguir/Plan B - Mi vecinita.mp3')
    papelera(d, tuyo)
    const t = seguir(abs('PAILA - para conseguir/Plan B - Mi vecinita.mp3'))
    expect(t.grupo).toBe('ganoTuya')
    expect(t.enPapelera).toMatchObject({ fileId: d, vaciada: false, seQuedo: { fileId: tuyo, rel: 'Biblioteca/Plan B/Mi Vecinita.flac' } })
    expect(t.hoy).toBeNull()
  })

  it('el lugar no es el archivo: Duplicados mandó el tuyo a la papelera y después el bajado ocupó ese mismo lugar (Dr. Alban)', () => {
    const tuyo = archivo("Biblioteca/Dr. Alban/It's My Life.mp3")
    const d = archivo('PAILA - para conseguir/Dr. Alban - Its My Life.mp3')
    papelera(tuyo, d)
    mover(d, 'PAILA - para conseguir/Dr. Alban - Its My Life.mp3', "Biblioteca/Dr. Alban/It's My Life.mp3", null)
    const t = seguir(abs('PAILA - para conseguir/Dr. Alban - Its My Life.mp3'))
    expect(t.grupo).toBe('reemplazo')
    expect(t.hoy?.fileId).toBe(d)
    expect(t.tuyas.map((x) => x.fileId)).toEqual([tuyo])
  })

  it('y al revés: el bajado fue a la papelera desde un lugar que después ocupó el tuyo', () => {
    const tuyo = archivo('Biblioteca/Daddy Yankee/Salgo.mp3')
    const d = archivo('PAILA - para conseguir/Daddy Yankee - Salgo.mp3')
    mover(d, 'PAILA - para conseguir/Daddy Yankee - Salgo.mp3', 'Biblioteca/Daddy Yankee/2008/Salgo.mp3', null)
    papelera(d, tuyo)
    mover(tuyo, 'Biblioteca/Daddy Yankee/Salgo.mp3', 'Biblioteca/Daddy Yankee/2008/Salgo.mp3')
    const t = seguir(abs('PAILA - para conseguir/Daddy Yankee - Salgo.mp3'))
    expect(t.grupo).toBe('ganoTuya')
    expect(t.enPapelera?.fileId).toBe(d)
  })

  it('bajado como .opus y después reemplazado por un FLAC mejor: sigue en tu Música, y el .opus no cuenta como tuyo', () => {
    const tuyo = archivo('Biblioteca/La Renga/Hey Hey.mp3')
    const d = archivo('PAILA - para conseguir/La Renga - Hey Hey.opus')
    mover(d, 'PAILA - para conseguir/La Renga - Hey Hey.opus', 'Biblioteca/La Renga/2001/Hey Hey.opus')
    papelera(tuyo, d)
    const rep = reemplazar(d, 'Biblioteca/La Renga/2001/Hey Hey.flac')
    const t = seguir(abs('PAILA - para conseguir/La Renga - Hey Hey.opus'))
    expect(t.grupo).toBe('reemplazo')
    expect(t.hoy?.rel).toBe('Biblioteca/La Renga/2001/Hey Hey.flac')
    expect(t.mejorado).toEqual({ rel: 'Biblioteca/La Renga/2001/Hey Hey.flac', replacementId: rep })
    expect(t.tuyas.map((x) => x.rel)).toEqual(['Biblioteca/La Renga/Hey Hey.mp3'])
  })

  it('lo que NAPIA apartó en «descartados» y Duplicados mandó a la papelera no es una versión tuya', () => {
    const trucho = archivo('PAILA - para conseguir/descartados/07 Buscando un cambio.mp3')
    const d = archivo('PAILA - para conseguir/Las Pelotas - Buscando un cambio.flac')
    papelera(trucho, d)
    const t = seguir(abs('PAILA - para conseguir/Las Pelotas - Buscando un cambio.flac'))
    expect(t.grupo).toBe('nuevo')
    expect(t.tuyas).toEqual([])
  })

  it('un archivo de antes con el mismo nombre (otra bajada) no se confunde: vale lo que pasó desde que empezó la lista', () => {
    const viejo = archivo('PAILA - para conseguir/Ozuna - Tu foto.flac')
    reloj = Date.parse('2026-11-01T10:00:00Z')
    mover(viejo, 'PAILA - para conseguir/Ozuna - Tu foto.flac', 'Biblioteca/Ozuna/Tu foto (vieja).flac')
    reloj = Date.parse('2026-12-05T11:00:00Z')
    const d = archivo('PAILA - para conseguir/Ozuna - Tu foto.flac')
    mover(d, 'PAILA - para conseguir/Ozuna - Tu foto.flac', 'Biblioteca/Ozuna/2017 - Odisea/Tu foto.flac', null)
    const t = seguir(abs('PAILA - para conseguir/Ozuna - Tu foto.flac'), '2026-12-05T10:30:00Z')
    expect(t.hoy).toMatchObject({ fileId: d, rel: 'Biblioteca/Ozuna/2017 - Odisea/Tu foto.flac' })
  })

  it('la Bandeja lo pasó a tu Música (y si se deshizo, volvió a la Bandeja)', () => {
    const src = path.join(dir, 'NAPIA', 'Lista', 'Astrix - Deep Jungle Walk.flac')
    const d = archivo('Recibidos/Astrix - Deep Jungle Walk.flac')
    lib.db.prepare('INSERT INTO inbox_added (batch, root_id, rel, src, at) VALUES (1, ?, ?, ?, ?)').run(root, 'Recibidos/Astrix - Deep Jungle Walk.flac', src, hora())
    mover(d, 'Recibidos/Astrix - Deep Jungle Walk.flac', 'Biblioteca/Astrix/Deep Jungle Walk.flac')
    const t = seguir(src)
    expect(t.grupo).toBe('nuevo')
    expect(t.pasos[0]).toMatchObject({ que: 'bandeja' })
    expect(t.hoy?.rel).toBe('Biblioteca/Astrix/Deep Jungle Walk.flac')
    const src2 = path.join(dir, 'NAPIA', 'Lista', 'Billie Eilish - 8.flac')
    lib.db.prepare('INSERT INTO inbox_added (batch, root_id, rel, src, at, undone_at) VALUES (2, ?, ?, ?, ?, ?)').run(root, 'Recibidos/Billie Eilish - 8.flac', src2, hora(), hora())
    escribir(src2)
    expect(seguir(src2)).toMatchObject({ grupo: 'enBandeja', afuera: src2 })
  })

  it('la Bandeja lo usó para reemplazar uno tuyo (pasó a «usados»): se puede deshacer ese reemplazo', () => {
    const tuyo = archivo('Biblioteca/Duki/BICI.mp3')
    const src = path.join(dir, 'NAPIA', 'PAILA - mejorar calidad', 'Duki - BICI.flac')
    const usado = path.join(dir, 'NAPIA', 'usados', 'Duki - BICI.flac')
    escribir(usado)
    const rep = reemplazar(tuyo, 'Biblioteca/Duki/BICI.flac')
    lib.db.prepare("INSERT INTO wanted (file_id, artist, title, status, reason, arrived_path, replacement_id, added_at, updated_at) VALUES (?, 'Duki', 'BICI', 'reemplazado', 'calidad', ?, ?, ?, ?)").run(tuyo, usado, rep, hora(), hora())
    const t = seguir(src)
    expect(t.grupo).toBe('reemplazo')
    expect(t.hoy?.rel).toBe('Biblioteca/Duki/BICI.flac')
    expect(t.tuyas).toEqual([expect.objectContaining({ via: 'reemplazo', replacementId: rep, rel: 'Biblioteca/Duki/BICI.mp3', recuperable: true })])
    expect(t.mejorado).toBeNull()
  })

  it('apartado en «no-sirvió» por la Bandeja', () => {
    const src = path.join(dir, 'NAPIA', 'Lista', 'Malo.mp3')
    escribir(path.join(dir, 'NAPIA', 'no-sirvió', 'Malo (2).mp3'))
    expect(seguir(src)).toMatchObject({ grupo: 'apartado', afuera: path.join(dir, 'NAPIA', 'no-sirvió', 'Malo (2).mp3') })
  })

  it('sin rastro: no está, PAILA no lo movió (los 43 del 01/11); con el disco desconectado no se sabe', () => {
    expect(seguir(path.join(dir, 'NAPIA', 'Lista', 'Callejeros - Rocanroles sin destino.flac')).grupo).toBe('noEsta')
    const sinDisco = new Rastreador(lib.db, { ...o, existe: () => false }).seguir({ path: 'Q:\\NAPIA\\Gloria Gaynor - I Will Survive.flac' })
    expect(sinDisco.grupo).toBe('sinDisco')
  })

  it('PAILA lo tenía en tu Música y desapareció sin que lo moviera (los 103 del 01/11 que el rastro a mano daba por buenos)', () => {
    archivo('PAILA - para conseguir/Cielo Razzo - Charlone.flac', { disco: false, missing: hora() })
    const t = seguir(abs('PAILA - para conseguir/Cielo Razzo - Charlone.flac'))
    expect(t).toMatchObject({ grupo: 'noEsta', hoy: null, afuera: 'PAILA - para conseguir/Cielo Razzo - Charlone.flac' })
  })

  it('en tu Música pero sin leer todavía', () => {
    escribir(abs('PAILA - para conseguir/Nuevo sin leer.flac'))
    expect(seguir(abs('PAILA - para conseguir/Nuevo sin leer.flac')).grupo).toBe('sinBase')
  })

  it('«cómo estaba a esa hora»: la papelera vaciada después cuenta como recuperable (para comparar con un rastro de antes)', () => {
    const tuyo = archivo('Biblioteca/Led Zeppelin/Tangerine.mp3')
    const d = archivo('PAILA - para conseguir/Led Zeppelin - Tangerine.flac')
    papelera(tuyo, d, { vaciada: '2026-12-08T04:26:00Z' })
    const p = abs('PAILA - para conseguir/Led Zeppelin - Tangerine.flac')
    expect(new Rastreador(lib.db, o).seguir(p).tuyas[0].recuperable).toBe(false)
    expect(new Rastreador(lib.db, { ...o, hasta: '2026-12-08T03:50:00Z' }).seguir(p).tuyas[0].recuperable).toBe(true)
  })
})
