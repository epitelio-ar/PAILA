// La foto mensual de la colección (D214; core/foto-mensual.ts, core/foto-mensual-cambios.ts y core/foto-mensual-guardar.ts): con una base
// chica armada acá, que los números salgan bien (lo del mes, lo de siempre y lo deshecho), que no lleve ni un texto de la música ni de
// la persona (temas, artistas, rutas, motivos escritos a mano), que no escriba en la base y que no pise una foto que ya está.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterAll, describe, expect, it } from 'vitest'
import { openDb, transaction } from '@paila/core/db'
import { fotoMensual, FORMATO_FOTO, type FotoMensual } from '@paila/core/foto-mensual'
import { abrirCopia, archivoDeFoto, FotoYaEsta, guardarFoto } from '@paila/core/foto-mensual-guardar'
import { printKey } from '@paila/core/official-findings'
import { guardarRepetidos } from '@paila/core/repetidos-guardados'
import type { DupGroup } from '@paila/shared/types'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-foto-'))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

const AHORA = new Date(2026, 11, 21, 12) // 21/12/2026 al mediodía, en la hora de la compu
const EN_EL_MES = new Date(2026, 11, 10).toISOString()
const ANTES = new Date(2026, 10, 10).toISOString()
const HUELLA = 'AQAAhuellaDePrueba'
/** Los textos que nunca pueden aparecer en la foto. */
const SECRETOS = ['Zorzal Fantasma', 'Milonga del Ornitorrinco', 'Disco Secreto', 'Carpeta Privada', 'Biblioteca/Zorzal', 'D:\\Cosas de Fulana',
  'PEN de Fulana', 'Lista de la fiesta de Fulana', 'Tema Que Falta', 'SSD de Fulana', 'otro-nombre.mp3']

function armarBase(archivo: string) {
  const db = openDb(archivo)
  transaction(db, () => {
    db.exec("INSERT INTO volumes (serial, label, last_mount) VALUES ('X1', 'SSD de Fulana', 'D:\\Cosas de Fulana')")
    db.prepare("INSERT INTO roots (volume_id, rel_path, added_at) VALUES (1, 'Carpeta Privada', ?)").run(ANTES)
    const f = db.prepare(`INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, duration, artist, title, album, year, genre, probed_at)
      VALUES (1, ?, ?, 0, ?, ?, ?, ?, ?, 'Disco Secreto', ?, ?, ?)`)
    // 1-4: música; 5: un sample pack; 6: en la papelera
    f.run('Biblioteca/Zorzal/01 Milonga del Ornitorrinco.flac', 30e6, 'musica', 'flac', 200, 'Zorzal Fantasma', 'Milonga del Ornitorrinco', '1999', 'Tango', ANTES)
    f.run('Biblioteca/Zorzal/02.mp3', 8e6, 'musica', 'mp3', 100, 'Zorzal Fantasma', null, null, 'Tango', ANTES)
    f.run('Biblioteca/Zorzal/03.mp3', 5e6, 'musica', 'mp3', 50.4, '', 'Unknown', '2001', 'Rock', ANTES)
    f.run('Biblioteca/Zorzal/04.mp3', 5e6, 'musica', 'mp3', null, 'Zorzal Fantasma', 'Copia', 'abc', null, ANTES)
    f.run('Samples/kick.wav', 1e6, 'produccion', 'wav', 1, null, null, null, null, ANTES)
    f.run('_PAILA/papelera/otro-nombre.mp3', 4e6, 'musica', 'mp3', 100, 'Zorzal Fantasma', 'Otro', '1999', 'Tango', ANTES)
    db.prepare("UPDATE files SET trashed_at = ? WHERE id = 6").run(EN_EL_MES)
    const a = db.prepare("INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, grade, bpm, bpm_source, camelot, chromaprint) VALUES (?, 1, 1, 0, ?, ?, ?, ?, ?, ?)")
    a.run(1, ANTES, 'A', 120, 'preciso', '8A', HUELLA)
    a.run(2, ANTES, 'D', 98, 'rapido', null, 'otraHuella')
    a.run(3, ANTES, null, null, null, null, null)
    db.prepare("INSERT INTO online_cache (source, query, status, data, looked_at) VALUES ('acoustid', ?, 'ok', ?, ?)")
      .run(printKey(HUELLA), JSON.stringify([{ score: 0.98, recordings: [{ title: 'Milonga del Ornitorrinco' }] }]), ANTES)
    db.prepare("INSERT INTO online_cache (source, query, status, data, looked_at) VALUES ('acoustid', ?, 'ok', '[]', ?)").run(printKey('otraHuella'), ANTES)
    const mb = db.prepare("INSERT INTO mb_lookup (file_id, status, result, looked_at) VALUES (?, ?, ?, ?)")
    mb.run(1, 'ok', JSON.stringify({ artist: 'Zorzal Fantasma', suspicious: true }), ANTES)
    mb.run(2, 'ok', JSON.stringify({ artist: 'Zorzal Fantasma', suspicious: false }), ANTES)
    mb.run(3, 'sin_resultado', null, ANTES)
    // tags: el tema 1 en el mes (dos campos), el 2 antes, el 3 en el mes y deshecho en el mes
    const j = db.prepare('INSERT INTO journal (batch_id, file_id, rel_path, field, before, after, applied_at, undone_at) VALUES (1, ?, ?, ?, ?, ?, ?, ?)')
    j.run(1, 'Biblioteca/Zorzal/x.flac', 'title', 'milonga', 'Milonga del Ornitorrinco', EN_EL_MES, null)
    j.run(1, 'Biblioteca/Zorzal/x.flac', 'genre', null, 'Tango', EN_EL_MES, null)
    j.run(2, 'Biblioteca/Zorzal/y.mp3', 'artist', 'zorzal', 'Zorzal Fantasma', ANTES, null)
    j.run(3, 'Biblioteca/Zorzal/z.mp3', 'year', null, '2001', EN_EL_MES, EN_EL_MES)
    // carpetas: el 1 se movió en el mes, el 2 solo cambió de nombre en el mes, el 3 se movió antes y se deshizo en el mes
    const m = db.prepare('INSERT INTO moves_log (batch_id, root_id, file_id, from_rel, to_rel, created_at, undone_at) VALUES (1, 1, ?, ?, ?, ?, ?)')
    m.run(1, 'Milonga del Ornitorrinco.flac', 'Biblioteca/Zorzal/01 Milonga del Ornitorrinco.flac', EN_EL_MES, null)
    m.run(2, 'Biblioteca/Zorzal/dos.mp3', 'Biblioteca/Zorzal/02.mp3', EN_EL_MES, null)
    m.run(3, 'Biblioteca/Zorzal/03.mp3', 'Otra/03.mp3', ANTES, EN_EL_MES)
    m.run(null, 'cover.jpg', 'Biblioteca/Zorzal/cover.jpg', EN_EL_MES, null) // la tapa que viaja con el disco no es un tema
    db.prepare("INSERT INTO replacements (file_id, old_row, old_trash_rel, new_rel, created_at, undone_at) VALUES (1, '{}', 'x', 'Biblioteca/Zorzal/01.flac', ?, NULL)").run(EN_EL_MES)
    db.prepare("INSERT INTO replacements (file_id, old_row, old_trash_rel, new_rel, created_at, undone_at) VALUES (2, '{}', 'x', 'y', ?, ?)").run(ANTES, EN_EL_MES)
    const t = db.prepare('INSERT INTO trash_log (batch_id, file_id, orig_rel, trash_rel, reason, created_at, restored_at, purged_at) VALUES (1, ?, ?, ?, ?, ?, ?, ?)')
    t.run(6, 'otro-nombre.mp3', '_PAILA/papelera/otro-nombre.mp3', 'Duplicados', EN_EL_MES, null, null)
    t.run(4, '04.mp3', '_PAILA/papelera/04.mp3', 'PEN de Fulana', ANTES, ANTES, null)
    db.prepare("INSERT INTO inbox_added (batch, root_id, rel, src, at, undone_at) VALUES (1, 1, 'Biblioteca/Zorzal/02.mp3', 'D:\\Cosas de Fulana\\Music\\NAPIA\\02.mp3', ?, NULL)").run(EN_EL_MES)
    db.prepare("INSERT INTO wanted (artist, title, status, reason, added_at, updated_at) VALUES ('Zorzal Fantasma', 'Tema Que Falta', 'pendiente', 'falta', ?, ?)").run(EN_EL_MES, EN_EL_MES)
    db.prepare("INSERT INTO playlists (name, kind, created_at) VALUES ('Lista de la fiesta de Fulana', 'list', ?)").run(EN_EL_MES)
    db.prepare("INSERT INTO playlists (name, kind, created_at) VALUES ('Carpeta Privada', 'folder', ?)").run(ANTES)
    db.exec('INSERT INTO playlist_items (playlist_id, file_id, position) VALUES (1, 1, 0), (1, 2, 1)')
    db.prepare('INSERT INTO rb_exports (file_id, exported_at) VALUES (1, ?), (2, ?)').run(EN_EL_MES, ANTES)
    db.prepare("INSERT INTO dj_grid (file_id, method, bpm, segments, made_at) VALUES (1, 'rekordbox', 120, '[]', ?)").run(ANTES)
  })
  const item = (id: number, size: number) => ({ id, rel: `Biblioteca/Zorzal/0${id}.mp3`, ext: 'mp3', size, kbps: 320, duration: 100, grade: 'B', kind: 'musica', tagged: true, artist: 'Zorzal Fantasma', title: 'Copia', playlists: [] })
  guardarRepetidos(db, [
    { level: 'exacto', label: 'Mismo archivo', why: '', items: [item(3, 5e6), item(4, 5e6)], keep: 3, similarity: 1, warning: null },
    { level: 'probable', label: 'Por el nombre', why: '', items: [item(1, 30e6), item(2, 8e6)], keep: null, similarity: 0.8, warning: null },
  ] as unknown as DupGroup[])
  db.close()
}

const huella = (f: string) => createHash('sha1').update(fs.readFileSync(f)).digest('hex')

describe('foto mensual (D214)', () => {
  const archivo = path.join(dir, 'paila.db')
  armarBase(archivo)
  let foto: FotoMensual

  it('no escribe en la base: anda abierta en solo lectura y el archivo queda igual', () => {
    const antes = huella(archivo)
    const db = new DatabaseSync(archivo, { readOnly: true })
    try { foto = fotoMensual(db, AHORA) } finally { db.close() }
    expect(huella(archivo)).toBe(antes)
    // la copia para el script tampoco toca la original
    const copia = abrirCopia(archivo, path.join(dir, 'copia'))
    try { expect(fotoMensual(copia, AHORA)).toEqual(foto) } finally { copia.close() }
    expect(huella(archivo)).toBe(antes)
  })

  it('la colección: temas, horas, espacio, formatos, notas, lo que falta y géneros', () => {
    expect(foto.formato).toBe(FORMATO_FOTO)
    expect(foto.mes).toBe('2026-12')
    expect(foto.desde).toBe(new Date(2026, 11, 1).toISOString())
    expect(foto.base.sabeDesde).toBe(ANTES)
    const c = foto.coleccion
    expect([c.temas, c.bytes, c.segundos]).toEqual([4, 48e6, 350])
    expect(c.porFormato).toEqual({ flac: { temas: 1, bytes: 30e6 }, mp3: { temas: 3, bytes: 18e6 } })
    expect(c.porNota.A).toEqual({ temas: 1, bytes: 30e6 })
    expect(c.porNota.D.temas).toBe(1)
    expect(c.porNota.sinNota.temas).toBe(2)
    expect([c.sinArtista, c.sinTitulo, c.sinAnio, c.sinGenero]).toEqual([1, 2, 2, 1])
    expect(c.generos).toEqual({ distintos: 2, mayores: [{ genero: 'Tango', temas: 2 }, { genero: 'Rock', temas: 1 }] })
    expect(c.otrosTipos).toEqual({ produccion: 1 })
  })

  it('internet, repetidos, DJ y playlists', () => {
    expect(foto.internet).toEqual({ conNombreOficial: 2, sospechosos: 1, sinResultado: 1, conHuella: 2, porSonido: 1 })
    expect(foto.repetidos).toMatchObject({ copias: 1, bytes: 5e6, aDecidir: 1, cambiaron: 0 })
    expect(foto.dj).toEqual({ conBpm: 2, bpmPreciso: 1, conTono: 1, conGrilla: 1, conCues: 0 })
    expect(foto.playlists).toEqual({ total: 1, temasEnAlguna: 2 })
  })

  it('lo hecho en el mes y desde siempre, sin lo deshecho', () => {
    const { mes, total } = foto.cambios
    expect(mes.tags).toEqual({ hechos: 1, deshechos: 1, porCampo: { genre: 1, title: 1 } })
    expect(total.tags).toEqual({ hechos: 2, deshechos: 1, porCampo: { artist: 1, genre: 1, title: 1 } })
    expect(mes.carpetas).toEqual({ movidos: 1, renombrados: 1, deshechos: 1 })
    expect(total.carpetas).toEqual({ movidos: 1, renombrados: 1, deshechos: 1 })
    expect(mes.reemplazos).toEqual({ hechos: 1, deshechos: 1 })
    expect(total.reemplazos).toEqual({ hechos: 1, deshechos: 1 })
    expect(mes.papelera).toEqual({ hechos: 1, porRepetido: 1, deshechos: 0, vaciados: 0, bytesVaciados: 0 })
    expect(total.papelera).toMatchObject({ hechos: 1, deshechos: 1 })
    expect(mes.bandeja).toEqual({ hechos: 1, deshechos: 0 })
    expect(mes.pedidos).toEqual({ anotados: 1, llegaron: 0 })
    expect(mes.playlists).toEqual({ creadas: 1, listasTraidas: 0 })
    expect(mes.llevados).toEqual({ rekordbox: 1, copias: {} })
    expect(total.llevados.rekordbox).toBe(2)
  })

  it('no lleva ningún texto de la música ni de la persona: ni temas, ni artistas, ni rutas, ni motivos escritos a mano', () => {
    const json = JSON.stringify(foto)
    for (const s of SECRETOS) expect(json, s).not.toContain(s)
    expect(json).not.toMatch(/[\\/]/) // ninguna ruta (las fechas ISO no llevan barras)
  })

  it('guarda la foto como AAAA-MM.json y no pisa una que ya está, salvo que se pida', () => {
    const carpeta = path.join(dir, 'fotos')
    const a = guardarFoto(carpeta, foto)
    expect(a).toBe(archivoDeFoto(carpeta, '2026-12'))
    expect(JSON.parse(fs.readFileSync(a, 'utf8'))).toEqual(foto)
    fs.writeFileSync(a, 'la de antes')
    expect(() => guardarFoto(carpeta, foto)).toThrow(FotoYaEsta)
    expect(fs.readFileSync(a, 'utf8')).toBe('la de antes')
    guardarFoto(carpeta, foto, true)
    expect(JSON.parse(fs.readFileSync(a, 'utf8'))).toEqual(foto)
    expect(fs.readdirSync(carpeta)).toEqual(['2026-12.json'])
  })

  it('sin el disco de destino, falla con un mensaje claro', () => {
    const libre = process.platform === 'win32' ? 'JKLMNOPQRSTUVWXYZ'.split('').reverse().find((l) => !fs.existsSync(`${l}:\\`)) : null
    if (!libre) return
    expect(() => guardarFoto(`${libre}:\\fotos`, foto)).toThrow(/No está el disco/)
  })
})
