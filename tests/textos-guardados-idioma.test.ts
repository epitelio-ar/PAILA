// Lo que queda guardado en la base con palabras se lee en el idioma de ahora (recorrido del 11/12, R2): los motivos y avisos de
// Duplicados (la lista guardada, core/repetidos-guardados.ts), los de las tapas encontradas (core/covers-guardadas.ts)
// la etiqueta de la nota en la Bandeja («Calidad CD real»), el motivo de una tanda de la papelera y por qué no se aplicó una propuesta.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { enEsteIdioma, ponerIdioma, textos } from '@paila/shared/idioma'
import { grupoEnIdioma, T } from '@paila/core/duplicates.textos'
import '@paila/core/analysis/grade.textos'
import '@paila/core/covers'
import { albumGroups } from '@paila/core/albums'
import { tapasAlDia } from '@paila/core/covers-guardadas'
import { openDb, type Db } from '@paila/core/db'
import { trashEntries } from '@paila/core/history-files'
import { historySections } from '@paila/core/inspector-historia'
import { trashUsage } from '@paila/core/purge'
import { motivoDePapelera } from '@paila/shared/motivo-papelera'
import { marcarFallada, propuestas, T as P } from '@paila/core/propuestas'
import { marcarFalladaRuta, propuestasRuta } from '@paila/core/propuestas-rutas'
import type { CoverProposal } from '@paila/shared/types'
import { T as M } from '@paila/core/identidad/identidad.textos'

afterEach(() => ponerIdioma('es'))
const grupo = (level: string, why: string, warning: string | null = null) => ({ level, label: 'x', why, warning })

describe('los grupos de repetidos guardados, con la app en otro idioma', () => {
  it('buscados en castellano y leídos en inglés: título, motivos y aviso en inglés', () => {
    ponerIdioma('es')
    const guardados = [
      grupo('exact', [T.porArchivo, T.porAudio].join('; '), T.titulosDistintos),
      grupo('version', [T.otraVersion, T.compartenAudio(44, ''), T.compartenPedazo(12, T.corrido(3)), T.suenanDistinto].join('; ')),
      grupo('probable', [M.enDisco, M.duraMas].join('; '), T.unoDuraMas(true, '7 s')),
      grupo('quality', T.porSonido, T.unoDuraMas(false, '2 s')),
    ]
    ponerIdioma('en')
    const [a, b, c, d] = guardados.map(grupoEnIdioma)
    expect(a).toEqual({ level: 'exact', label: 'Identical', why: 'there are identical copies, byte for byte; the same audio, bit for bit (only the tags, the name or the format change)', warning: T.titulosDistintos })
    expect(b.label).toBe("Versions (they're not duplicates)")
    expect(c).toMatchObject({ label: 'To look at', why: "it's part of an album: PAILA won't take it out on its own; they sound the same, but one is longer" })
    expect(b.why).toBe('same track, another version; they share 44 s of audio; they share a 12 s piece (an intro, a sample or a chorus), shifted 3 s; same name and length, but they sound different')
    expect(c.warning).toBe('The longest one is 7 s longer than the shortest (a video intro, applause or silence): listen to them before you choose.')
    expect(d.warning).toBe('One is 2 s longer than the other (a video intro, applause or silence): listen to them before you choose.')
    for (const g of [a, b, c, d]) expect(`${g.label} ${g.why} ${g.warning}`).not.toMatch(/comparten|mismo|copias|dura /)
  })
  it('y al revés: buscados en inglés, leídos en castellano', () => {
    ponerIdioma('en')
    const g = grupo('version', [T.otraVersion, T.compartenAudio(44, T.corrido(5))].join('; '))
    ponerIdioma('es')
    expect(grupoEnIdioma(g)).toMatchObject({ label: 'Versiones (no son duplicados)', why: 'mismo tema, otra versión; comparten 44 s de audio, corrido 5 s' })
  })
  it('lo que no reconoce queda como estaba', () => {
    expect(grupoEnIdioma(grupo('rara', 'una frase vieja que ya no existe')).why).toBe('una frase vieja que ya no existe')
  })
  it('la lista guardada pasa por ahí al leerse', () => {
    expect(fs.readFileSync('packages/core/repetidos-guardados.ts', 'utf8')).toContain('entradas.push({ g: grupoEnIdioma(g), hoy: vistos })')
  })
})

describe('las tapas encontradas (E159)', () => {
  it('la búsqueda guardada en castellano dice en inglés por qué un disco no tiene tapa nueva, y al volver, en castellano', () => {
    // cuatro discos de verdad: la tapa de un disco que ya no está no se muestra
    const db = conTema(), alta = db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, artist, album, track) VALUES (1, ?, 1, 1, 'musica', 'mp3', 'Marea', ?, ?)")
    for (const d of [0, 1, 2, 3]) for (const n of [1, 2, 3]) alta.run(`Marea/Disco ${'ABCD'[d]}/${n}.mp3`, `Disco ${'ABCD'[d]}`, String(n))
    const discos = albumGroups(db)
    const why = ['Ya tiene una tapa buena (1000×1000)', 'No se encontró una tapa de buena resolución en internet', 'La que tiene ya es igual o mejor (600×600)', null]
    const props = why.map((w, i) => ({ key: discos[i].key, dir: discos[i].dir, proposed: null, why: w }) as unknown as CoverProposal)
    const leidas = () => tapasAlDia(db, props, '2000-01-01').map((p) => p.why)
    expect(leidas()).toEqual(why)
    ponerIdioma('en')
    expect(leidas()).toEqual(['It already has a good cover (1000×1000)', 'No good resolution cover was found on the internet', 'The one it has is already as good or better (600×600)', null])
    ponerIdioma('es')
    expect(leidas()).toEqual(why)
    db.close()
  })
})

const conTema = (): Db => {
  const db = openDb(':memory:')
  db.exec("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'PRUEBA', '', '2026-01-01T00:00:00.000Z')")
  db.exec("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '2026-01-01T00:00:00.000Z')")
  db.exec("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext) VALUES (1, 1, 'a.mp3', 1, 1, 'musica', 'mp3'), (2, 1, 'b.mp3', 1, 1, 'musica', 'mp3')")
  return db
}

describe('el motivo de una tanda de la papelera (E159)', () => {
  const mandar = (db: Db, batch: number, id: number, motivo: string) => db.prepare(
    "INSERT INTO trash_log (batch_id, file_id, orig_rel, trash_rel, reason, created_at) VALUES (?, ?, 'a.mp3', ?, ?, '2026-01-02T00:00:00.000Z')").run(batch, id, `_PAILA/papelera/${batch}/a.mp3`, motivo)

  it('en el Historial, la ficha y Vaciar la papelera sale en el idioma de ahora; lo guardado no cambia', () => {
    const db = conTema(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-motivo-'))
    try {
      mandar(db, 1, 1, 'Duplicados')
      fs.mkdirSync(path.join(dir, '_PAILA/papelera/1'), { recursive: true }); fs.writeFileSync(path.join(dir, '_PAILA/papelera/1/a.mp3'), 'x')
      const historial = () => trashEntries(db, () => true)[0].summary
      const ficha = () => JSON.stringify(historySections(db, db.prepare('SELECT * FROM files WHERE id = 1').get() as Record<string, unknown>))
      const vaciar = () => trashUsage(db, () => [{ id: 1, path: dir, available: true }] as unknown as ReturnType<Parameters<typeof trashUsage>[1]>).folders[0].label
      expect(historial()).toBe('Se mandó «a.mp3» a la papelera (duplicados)')
      expect(ficha()).toContain('motivo Duplicados')
      expect(vaciar()).toBe('Temas que mandaste a la papelera (Duplicados)')
      ponerIdioma('en')
      expect(historial()).toBe('Sent «a.mp3» to the trash (duplicates)')
      expect(ficha()).toContain('reason Duplicates')
      expect(vaciar()).toBe('Tracks you sent to the trash (Duplicates)')
      expect(db.prepare('SELECT reason FROM trash_log').get()).toEqual({ reason: 'Duplicados' })
    } finally { db.close(); fs.rmSync(dir, { recursive: true, force: true }) }
  })
  it('un motivo que no conoce se muestra tal cual, y sin motivo no inventa uno', () => {
    ponerIdioma('en')
    expect([motivoDePapelera('prueba vieja'), motivoDePapelera(''), motivoDePapelera(null)]).toEqual(['prueba vieja', '', null])
  })
  it('la pantalla Papelera usa el mismo', () => {
    expect(fs.readFileSync('apps/paila/ui/src/Cleanup.tsx', 'utf8')).toContain('motivoDePapelera(b.reason)')
  })
})

describe('por qué no se aplicó una propuesta (E159)', () => {
  it('anotado en castellano se lee en inglés, y lo que no reconoce queda igual', () => {
    const db = conTema()
    db.exec("INSERT INTO propuestas (id, tipo, file_id, antes, creada) VALUES (1, 'papelera', 1, 'a.mp3', 'x'), (2, 'papelera', 2, 'b.mp3', 'x')")
    db.exec("INSERT INTO propuestas_rutas (id, tipo, root_id, rel, creada) VALUES (1, 'limpieza', 1, 'x.tmp', 'x')")
    const cambio = P.cambio
    marcarFallada(db, 1, cambio); marcarFallada(db, 2, 'EBUSY: algo del sistema'); marcarFalladaRuta(db, 1, P.noEsta)
    const errores = () => [...propuestas(db), ...propuestasRuta(db)].map((p) => p.error)
    expect(errores()).toEqual([cambio, 'EBUSY: algo del sistema', 'El archivo ya no está donde PAILA lo vio'])
    ponerIdioma('en')
    expect(errores()).toEqual([P.cambio, 'EBUSY: algo del sistema', "The file isn't where PAILA saw it anymore"])
    expect(P.cambio).not.toBe(cambio)
    db.close()
  })
  it('los números de una ruta o del nombre de un archivo no se tocan; los demás, al formato del otro idioma', () => {
    const X = textos({ noEntra: { es: (que: string) => `No se pudo mover a su lugar: ${que}`, en: (que: string) => `Couldn't be moved into place: ${que}` } })
    const dicho = ['Vol 2.1/01.02 Intro.mp3', 'Vol 2.1\\01.02 Intro.mp3', '01.02 - Uno.mp3', '1.234,5 MB', '1.234'].map((q) => X.noEntra(q))
    ponerIdioma('en')
    expect(dicho.map((d) => enEsteIdioma(d))).toEqual(['Vol 2.1/01.02 Intro.mp3', 'Vol 2.1\\01.02 Intro.mp3', '01.02 - Uno.mp3', '1,234.5 MB', '1,234'].map((q) => X.noEntra(q)))
  })
})

describe('la Bandeja', () => {
  it('la etiqueta de la nota del archivo que llegó se lee en el idioma de ahora', () => {
    ponerIdioma('en')
    expect(enEsteIdioma('Calidad CD real')).toBe('Real CD quality')
    expect(fs.readFileSync('packages/core/inboxflow.ts', 'utf8')).toContain('if (c?.newLabel) c.newLabel = enEsteIdioma(c.newLabel)')
  })
})
