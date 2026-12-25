// Los errores técnicos guardados (de ffmpeg, ffprobe o Windows) se leen en el idioma de la app (V44, 13/12): errorLegible los pasa a
// un texto de PAILA en pares al guardarlos, y lo guardado antes se pasa una vez al abrir, aunque el idioma no cambie.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { errorLegible } from '@paila/core/analysis/errores.textos'
import { openDb, type Db } from '@paila/core/db'
import { notaEnIdioma, pasarTextosAlIdioma } from '@paila/core/textosidioma'
import { guardarAjuste } from '@paila/core/datos/ajustes'
import { ponerIdioma } from '@paila/shared/idioma'
import { textoSegunSistema } from '@paila/shared/teclas'

const OOM = 'Worker terminated due to reaching memory limit: JS heap out of memory'
let dir: string, db: Db
beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-errores-idioma-'))
  db = openDb(path.join(dir, 'paila.db'))
  db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
  db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
  for (const id of [1, 2]) db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext) VALUES (?, 1, ?, 10, 1, 'musica', 'mp3')").run(id, `${id}.mp3`)
})
afterAll(() => { db.close(); ponerIdioma('es'); fs.rmSync(dir, { recursive: true, force: true }) })

describe('errorLegible', () => {
  it('los mensajes técnicos conocidos pasan a un texto de PAILA en el idioma pedido', () => {
    expect(errorLegible(OOM, 'es')).toBe('se quedó sin memoria (pasa con archivos muy largos)')
    expect(errorLegible(OOM, 'en')).toBe('it ran out of memory (it happens with very long files)')
    expect(errorLegible("ENOENT: no such file or directory, open 'C:\\M\\x.mp3'", 'es')).toBe('el archivo ya no está en su lugar')
    expect(errorLegible('EBUSY: resource busy or locked', 'en')).toBe(textoSegunSistema("Windows didn't let it be opened (it's in use or there's no permission)"))
    // el detalle de ffmpeg queda, sin la ruta del archivo
    expect(errorLegible('C:\\M\\roto.mp3: Invalid data found when processing input', 'es')).toBe('el archivo está dañado o incompleto (Invalid data found when processing input)')
    expect(errorLegible('Error opening input files: Invalid argument', 'en')).toBe('the file is damaged or incomplete (Error opening input files: Invalid argument)')
  })
  it('un texto de PAILA no se envuelve dos veces: solo se pasa al idioma pedido; lo desconocido queda igual', () => {
    const es = errorLegible('Invalid data found when processing input', 'es')
    expect(errorLegible(es, 'es')).toBe(es)
    expect(errorLegible(es, 'en')).toBe('the file is damaged or incomplete (Invalid data found when processing input)')
    expect(errorLegible('No se pudo leer el audio', 'en')).toBe("Couldn't read the audio")
    expect(errorLegible('algo que nadie dijo nunca', 'en')).toBe('algo que nadie dijo nunca')
  })
})

describe('lo guardado antes', () => {
  it('se pasa una vez al abrir, aunque el idioma no cambie, y después sigue al idioma', () => {
    db.prepare("INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, error) VALUES (1, 1, 10, 1, '', ?)").run(OOM)
    db.prepare("UPDATE files SET error = 'Invalid data found when processing input' WHERE id = 2").run()
    guardarAjuste(db, 'textos_idioma', 'es') // ya estaba en castellano, de antes del 13/12
    const err = () => [(db.prepare('SELECT error FROM analysis WHERE file_id = 1').get() as { error: string }).error, (db.prepare('SELECT error FROM files WHERE id = 2').get() as { error: string }).error]
    expect(pasarTextosAlIdioma(db, 'es')).toBe(2)
    expect(err()).toEqual(['se quedó sin memoria (pasa con archivos muy largos)', 'el archivo está dañado o incompleto (Invalid data found when processing input)'])
    expect(pasarTextosAlIdioma(db, 'es')).toBe(0) // una sola vez
    pasarTextosAlIdioma(db, 'en')
    expect(err()).toEqual(['it ran out of memory (it happens with very long files)', 'the file is damaged or incomplete (Invalid data found when processing input)'])
    pasarTextosAlIdioma(db, 'es')
    expect(err()[0]).toBe('se quedó sin memoria (pasa con archivos muy largos)')
    // lo que lee la base de afuera (npm run tema), en el idioma que pida
    expect(notaEnIdioma({ error: OOM }, null, 'en').error).toBe('it ran out of memory (it happens with very long files)')
  })
})
