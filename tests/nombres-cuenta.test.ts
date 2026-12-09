// Los números de cambios son los tuyos (el autor, 08/12: «dice que hay como 600 cambios disponibles en arreglar nombres y solo son
// los estrictos, que en muchos casos rompe con el estándar»). Lo de otro perfil no se cuenta como para hacer (va aparte, "además"),
// la forma elegida de tus archivos y carpetas manda, salvo con Estricto (core/forma-nombres.ts), y lo que encontró internet se cuenta
// solo si Arreglar nombres lo va a mostrar de verdad (core/tidy-official.ts `oficialPara`).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { tidy, tidyProfiles } from '@paila/core/tidy'
import { formaEnElArchivo, mezclaElegida, rompeTuForma } from '@paila/core/forma-nombres'
import { oficialPara } from '@paila/core/tidy-official'
import { rulesOf } from '@paila/shared/tidy-profiles'

let dir: string, db: Db
const temas: [string, string, string][] = [
  // [dónde, artista, título]: la biblioteca del autor, ordenada "Biblioteca/Artista/Año - Disco/Título"
  ['Biblioteca/MARTTEIN/2024 - MARTTEIN/ADELANTE.mp3', 'MARTTEIN', 'ADELANTE'], // el título en mayúsculas, como el archivo: es su forma
  ['Biblioteca/WOS/CANGURO.mp3', 'WOS', 'CANGURO'],
  ['Biblioteca/AL044/KAS_ST.mp3', 'KAS:ST', 'KAS:ST'], // ":" no va en un archivo: Organizar lo escribe "_"
  ['Biblioteca/La Renga/2010 - Algún Rayo/Poder.flac', 'la renga', 'Poder'], // el artista en minúscula y la carpeta bien: Estricto lo arregla a tu forma
  ['Biblioteca/Aaron Smith/Dancin (feat. Luvli).mp3', 'Aaron Smith', 'Dancin (feat. Luvli)'], // el feat. en el título, como el archivo
  ['Descargas/dj lauuh - fiesta.mp3', 'dj lauuh', 'fiesta'], // bajado, sin su forma: las reglas van igual
  ['Rock/Callejeros/02 - se que no se.mp3', '', 'se que no se'], // sin artista y todo en minúscula como el archivo: desorden, no forma (laboratorio)
  ['Rock/Callejeros/11 - ROCANROLES SIN DESTINO.mp3', '', 'ROCANROLES SIN DESTINO'], // todo en mayúsculas: tampoco
  ['Biblioteca/dj tao/Pinocho.mp3', 'dj tao', 'Pinocho'], // artista en minúscula como su carpeta: DJ va igual
  ['Biblioteca/Dj Tao/Mamá.mp3', 'Dj Tao', 'Mamá'], // "Dj" con mezcla elegida, como su carpeta: se respeta
]

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-nombres-cuenta-'))
  db = openDb(path.join(dir, 'paila.db'))
  db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
  db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
  const ins = db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, artist, title, duration) VALUES (?, 1, ?, 1000, 1, 'musica', ?, ?, ?, 200)")
  temas.forEach(([rel, a, t], i) => ins.run(i + 1, rel, rel.split('.').pop()!, a || null, t))
})
afterAll(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

const cambio = (r: ReturnType<typeof tidy>, rel: string, campo: string) => r.changes.find((c) => c.rel === rel && c.field === campo)?.to

describe('la forma de tu biblioteca manda', () => {
  it('lee la forma del lugar del archivo: el título en el archivo, el artista y el disco en las carpetas', () => {
    expect(formaEnElArchivo('Biblioteca/WOS/2023 - Oscuro Éxtasis/07 - CANGURO.mp3', 'title')).toContain('CANGURO')
    expect(formaEnElArchivo('Biblioteca/WOS/2023 - Oscuro Éxtasis/07 - CANGURO.mp3', 'album')).toContain('Oscuro Éxtasis')
    expect(rompeTuForma('Biblioteca/Aaron Smith/Dancin (feat. Luvli).mp3', 'title', 'Dancin (feat. Luvli)', 'Dancin')).toBe(true)
    expect(rompeTuForma('Biblioteca/Dj Tao/Mamá.mp3', 'artist', 'Dj Tao', 'DJ Tao')).toBe(true)
    expect(rompeTuForma('Biblioteca/La Renga/x/Poder.flac', 'artist', 'la renga', 'La Renga')).toBe(false) // lo deja como la carpeta
    expect(rompeTuForma('Descargas/dj lauuh - fiesta.mp3', 'artist', 'dj lauuh', 'DJ Lauuh')).toBe(false)
  })

  it('todo en minúscula o todo en mayúsculas no es una forma elegida', () => {
    expect(mezclaElegida('se que no se')).toBe(false)
    expect(mezclaElegida('ROCANROLES SIN DESTINO')).toBe(false)
    expect(mezclaElegida('KAS:ST')).toBe(false)
    expect(mezclaElegida('Fantasía y Realidad')).toBe(true)
    expect(rompeTuForma('Rock/Callejeros/02 - se que no se.mp3', 'title', 'se que no se', 'Se Que No Se')).toBe(false)
    expect(rompeTuForma('Biblioteca/WOS/CANGURO.mp3', 'title', 'CANGURO', 'Canguro')).toBe(false)
    expect(rompeTuForma('Biblioteca/dj tao/Pinocho.mp3', 'artist', 'dj tao', 'DJ Tao')).toBe(false)
  })

  it('Estricto es estricto a propósito: no respeta la forma, ni la elegida', () => {
    const r = tidy(db, undefined, () => null, rulesOf('rajatabla'))
    expect(cambio(r, temas[6][0], 'title')).toBe('Se Que No Se')
    expect(cambio(r, temas[7][0], 'title')).toBe('Rocanroles Sin Destino')
    expect(cambio(r, temas[0][0], 'title')).toBe('Adelante')
    expect(cambio(r, temas[3][0], 'artist')).toBe('La Renga')
    expect(r.respetados).toBe(0)
  })

  it('con Prolijo, la mezcla elegida se respeta y el desorden se arregla', () => {
    const r = tidy(db, undefined, () => null, rulesOf('prolijo'))
    expect(cambio(r, temas[4][0], 'title')).toBeUndefined() // el feat. en el título, como el archivo
    expect(cambio(r, temas[4][0], 'artist')).toBeUndefined()
    expect(cambio(r, temas[9][0], 'artist')).toBeUndefined() // "Dj Tao" como su carpeta
    expect(cambio(r, temas[8][0], 'artist')).toBe('DJ tao') // "dj tao", todo en minúscula: DJ igual
    expect(r.respetados).toBeGreaterThanOrEqual(2)
  })

  it('lo bajado, que no tiene tu forma, se arregla igual (DJ en mayúsculas)', () => {
    const r = tidy(db, undefined, () => null, rulesOf('prolijo'))
    expect(cambio(r, temas[5][0], 'artist')?.startsWith('DJ ')).toBe(true)
  })
})

describe('lo de otro perfil no se cuenta como tuyo', () => {
  it('con Prolijo elegido, lo que solo haría Estricto va como "además", y no suma al tuyo', () => {
    const tuyo = tidy(db, undefined, () => null, rulesOf('prolijo')).changes
    const ps = tidyProfiles(db, () => null, rulesOf('prolijo'))
    const prolijo = ps.find((p) => p.key === 'prolijo')!, estricto = ps.find((p) => p.key === 'rajatabla')!, minimo = ps.find((p) => p.key === 'minimo')!
    expect(prolijo.count).toBe(tuyo.length) // tu número: solo tus reglas
    expect(prolijo.ademas).toBe(0)
    expect(estricto.ademas).toBeGreaterThan(0) // "la renga" → "La Renga", "se que no se" → "Se Que No Se": solo Estricto (mayúsculas)
    const k = (c: { id: number; field: string; to: string }) => `${c.id}|${c.field}|${c.to}`, mios = new Set(tuyo.map(k))
    expect(estricto.ademas).toBe(tidy(db, undefined, () => null, rulesOf('rajatabla')).changes.filter((c) => !mios.has(k(c))).length)
    expect(minimo.ademas).toBe(0) // Mínimo no hace nada que Prolijo no haga
  })
})

describe('lo que encontró internet cuenta solo si Arreglar nombres lo va a mostrar', () => {
  it('si cambian solo las mayúsculas no se propone (ni se cuenta "para revisar")', () => {
    const sinDicc = new Map<string, string>()
    expect(oficialPara({ field: 'title', to: 'Toro y pampa' }, 'Toro y Pampa', 'Toro y Pampa.mp3', sinDicc)).toBeNull()
    expect(oficialPara({ field: 'artist', to: 'ABBA' }, 'Abba', 'Dancing Queen.mp3', sinDicc)).toBeNull()
    expect(oficialPara({ field: 'title', to: 'Nunca Seré Policía' }, 'Nunca Sere Policia', 'x.mp3', sinDicc)).toBe('Nunca Seré Policía') // tildes: sí
    expect(oficialPara({ field: 'artist', to: 'J Balvin' }, 'Balvin', 'x.mp3', new Map([['balvin', 'Balvin']]))).toBeNull() // tu diccionario manda
  })
})
