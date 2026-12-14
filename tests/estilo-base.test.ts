// Regla de estilo de la base (revisión del código del 11/12/2026, docs/pruebas/2026-12-11-revision-codigo.md): el filtro de
// "tema que está hoy en tu música" no se escribe a mano. Cada cuenta que se armó con medio filtro (sin lo desaparecido, o sin
// lo excluido) terminó mostrando un número distinto al de otra pantalla. Va siempre con visible() o listed() de core/db.ts.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { openDb } from '@paila/core/db'
import { heardStyle, saveStyle } from '@paila/core/stylepass'

const ROOT = path.join(__dirname, '..')
const DIRS = ['packages/core', 'apps/paila/electron', 'apps/napia/electron']
const files = DIRS.flatMap((d) => fs.readdirSync(path.join(ROOT, d), { recursive: true }).map(String)
  .filter((f) => /\.ts$/.test(f)).map((f) => path.join(d, f).split(path.sep).join('/')))
const read = (f: string) => fs.readFileSync(path.join(ROOT, f), 'utf8')

/**
 * Los medios filtros que quedan escritos a mano (archivo → cuántos), cada uno con su motivo. La lista solo se achica: el que
 * se pasa a visible()/listed() se saca de acá, y uno nuevo no entra (si de verdad hace falta mirar una sola columna, se
 * agrega acá diciendo por qué).
 */
const A_MANO: Record<string, [number, string]> = {
  'packages/core/carry.ts': [1, 'busca un tema por número para llevarlo: uno desaparecido falla después, al copiar, con su aviso'],
  'packages/core/changes-backup.ts': [1, 'un tema cualquiera de la carpeta, solo para saber dónde está montada'],
  'packages/core/confianza.ts': [1, 'lo retenido por confianza; a revisar: lista también lo desaparecido y lo excluido'],
  'packages/core/diagnostic.ts': [1, 'el diagnóstico cuenta aparte lo desaparecido que no está en la papelera'],
  'packages/core/inboxadd.ts': [1, 'elige la carpeta con más música; a revisar: cuenta también lo desaparecido'],
  'packages/core/propuestas.ts': [1, 'guarda la propuesta de un tema por número'],
  'packages/core/rekordbox.ts': [1, 'justamente los desaparecidos, para reconectarlos'],
  'packages/core/scan.ts': [2, 'el escaneo marca y reconecta los desaparecidos'],
  'packages/core/tidy-steps.ts': [1, 'los nombres que ya existen en el disco (lo desaparecido también ocupó ese nombre)'],
}

describe('el filtro de tema visible no se escribe a mano', () => {
  it('nadie rearma visible() con listed() + "missing_at IS NULL", ni lo escribe entero (también en electron/)', () => {
    const entero = /trashed_at IS NULL AND (\w+\.)?missing_at IS NULL/
    const rearmado = /listed\([^)]*\)\}\s*AND (\w+\.)?missing_at IS NULL/
    expect(files.filter((f) => f !== 'packages/core/db.ts' && (entero.test(read(f)) || rearmado.test(read(f))))).toEqual([])
  })

  it('los medios filtros a mano (solo "trashed_at IS NULL" o "excluded_at IS NULL") son los de la lista, y la lista solo se achica', () => {
    const medio = /\b(?:\w+\.)?(?:trashed_at|excluded_at) IS NULL/g
    const hay = Object.fromEntries(files.filter((f) => f !== 'packages/core/db.ts')
      .map((f) => [f, read(f).match(medio)?.length ?? 0] as const).filter(([, n]) => n > 0))
    expect(hay).toEqual(Object.fromEntries(Object.entries(A_MANO).map(([f, [n]]) => [f, n])))
  })
})

describe('"ya escuchó N temas" (estilo por el sonido) cuenta lo que está hoy en tu música', () => {
  it('lo que fue a la papelera, desapareció del disco o quedó excluido no suma', () => {
    const db = openDb(':memory:')
    db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
    db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
    const add = db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, trashed_at, missing_at, excluded_at) VALUES (?, 1, ?, 1, 1, 'musica', 'mp3', ?, ?, ?)")
    add.run(1, 'a.mp3', null, null, null)
    add.run(2, 'b.mp3', null, null, null)
    add.run(3, 'papelera.mp3', '2026-12-01', null, null)
    add.run(4, 'desaparecido.mp3', null, '2026-12-01', null)
    add.run(5, 'excluido.mp3', null, null, '2026-12-01')
    add.run(6, 'no-se-pudo-escuchar.mp3', null, null, null)
    for (const id of [1, 2, 3, 4, 5]) saveStyle(db, id, { styles: [['Rock', 0.9]], moods: [] } as never)
    saveStyle(db, 6, null)
    expect(heardStyle(db)).toBe(2)
    db.close()
  })
})
