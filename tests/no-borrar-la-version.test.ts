// Arreglar nombres no saca lo que distingue a un tema de otro que está con él (core/tidy-distingue.ts). El autor, 26/12: en un
// disco con el mismo tema en mono y en estéreo, Ordenar proponía, ya tildado, «Tema (Remastered 1996)» → «Tema» al lado de «Tema
// (Mono)». Y lo contrario: lo que sobra se sigue limpiando (un disco entero «(Remastered 2009)», el feat que pasa al artista).
// Los casos son los del revisor (26/12). Biblioteca inventada, sin archivos.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { stripJunk } from '@paila/core/tagactions'
import { openDb, type Db } from '@paila/core/db'
import { Changes } from '@paila/core/changes'
import { dejarComoEsta } from '@paila/core/estado-dejar'
import { proponerNombres, sumarNombres } from '@paila/core/revision-armar'
import { tidy, toProposals } from '@paila/core/tidy'
import { rulesOf } from '@paila/shared/tidy-profiles'
import { enTanda } from '../apps/paila/ui/src/tidyAceptar'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-no-borrar-la-version-'))
const abiertas: Db[] = []
let n = 0
/** Una biblioteca: [dónde, título, disco, artista]. Los números de tema son el orden, desde 1. */
function biblioteca(temas: [string, string | null, (string | null)?, (string | null)?][]): Db {
  const db = openDb(path.join(dir, `b${++n}.db`))
  abiertas.push(db)
  db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
  db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
  const ins = db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, artist, title, album, duration) VALUES (?, 1, ?, 1000, 1, 'musica', 'mp3', ?, ?, ?, 200)")
  temas.forEach(([rel, t, al, ar], i) => ins.run(i + 1, rel, ar === undefined ? 'Banda' : ar, t, al ?? null))
  return db
}
afterAll(() => { for (const db of abiertas) db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

type R = ReturnType<typeof tidy>
const de = (r: R, id: number) => Object.fromEntries(r.changes.filter((c) => c.id === id && ['title', 'filename', 'artist'].includes(c.field)).map((c) => [c.field, c.to]))
const frenados = (r: R, id: number) => r.review.filter((x) => x.id === id && x.frena).map((x) => [x.field, x.to]).sort()
const ESTRICTO = rulesOf('rajatabla')

describe('no se saca lo que distingue a un tema de otro que está con él', () => {
  it('«Tema (Remastered 1996)» al lado de «Tema (Mono)»: no se acorta el título ni el nombre, y queda para mirar con el motivo', () => {
    const r = tidy(biblioteca([
      ['Banda/1966 - Disco/01 - Tema (Remastered 1996).mp3', 'Tema (Remastered 1996)', 'Disco'],
      ['Banda/1966 - Disco/02 - Tema (Mono).mp3', 'Tema (Mono)', 'Disco'],
      ['Banda/1966 - Disco/03 - Otra (Remastered 1996).mp3', 'Otra (Remastered 1996)', 'Disco'],
    ]))
    expect(de(r, 1)).toEqual({})
    expect(de(r, 2)).toEqual({})
    expect(frenados(r, 1)).toEqual([['filename', '01 - Tema'], ['title', 'Tema']])
    const fila = r.review.find((x) => x.id === 1 && x.frena)!
    expect(fila.staged).toBe(false)
    expect(fila.why).toContain('Tema (Mono)')
    // en el mismo disco, lo que no tiene otra versión se limpia igual
    expect(de(r, 3)).toEqual({ title: 'Otra', filename: '03 - Otra' })
  })
  it('aunque el tag del disco también lo diga: si el vecino tiene el mismo disco, ese tag no dice cuál es cuál', () => {
    const disco = 'Disco Remastered 1996' // sin paréntesis: la limpieza no se lo saca al disco
    const r = tidy(biblioteca([['Banda/Disco/01 - Tema (Remastered 1996).mp3', 'Tema (Remastered 1996)', disco], ['Banda/Disco/02 - Tema (Mono).mp3', 'Tema (Mono)', disco]]))
    expect(de(r, 1)).toEqual({})
    expect(frenados(r, 1)).toEqual([['filename', '01 - Tema'], ['title', 'Tema']])
  })
  it('dos remasters de años distintos: los dos se frenan', () => {
    const r = tidy(biblioteca([['D/Tema (Remastered 1996).mp3', 'Tema (Remastered 1996)', 'D'], ['D/Tema (Remastered 2000).mp3', 'Tema (Remastered 2000)', 'D']]))
    expect(de(r, 1)).toEqual({})
    expect(de(r, 2)).toEqual({})
  })
  it('el mismo disco en dos carpetas: también están juntos', () => {
    const r = tidy(biblioteca([['Doble/CD1/01 - Himno (Remastered 2011).mp3', 'Himno (Remastered 2011)', 'Doble'], ['Doble/CD2/01 - Himno (Live).mp3', 'Himno (Live)', 'Doble']]))
    expect(de(r, 1)).toEqual({})
    expect(frenados(r, 1).length).toBe(2)
  })
})

describe('lo que sobra se sigue limpiando', () => {
  it('un disco entero «(Remastered 2009)», también con «Intro» e «Intro (Reprise)»: a los dos se les saca lo mismo', () => {
    const r = tidy(biblioteca([
      ['E/01 - Uno (Remastered 2009).mp3', 'Uno (Remastered 2009)', 'E'],
      ['E/02 - Intro (Remastered 2009).mp3', 'Intro (Remastered 2009)', 'E'],
      ['E/03 - Intro (Reprise) (Remastered 2009).mp3', 'Intro (Reprise) (Remastered 2009)', 'E'],
    ]))
    expect(de(r, 1)).toEqual({ title: 'Uno', filename: '01 - Uno' })
    expect(de(r, 2)).toEqual({ title: 'Intro', filename: '02 - Intro' })
    expect(de(r, 3)).toEqual({ title: 'Intro (Reprise)', filename: '03 - Intro (Reprise)' })
    expect(r.review.filter((x) => x.frena)).toEqual([])
  })
  it('«Tema (Mono) [HD]» y «Tema (Stereo) [HD]»: se les saca [HD] a los dos', () => {
    const r = tidy(biblioteca([['S/Tema (Mono) [HD].mp3', 'Tema (Mono) [HD]'], ['S/Tema (Stereo) [HD].mp3', 'Tema (Stereo) [HD]']]))
    expect(de(r, 1)).toEqual({ title: 'Tema (Mono)', filename: 'Tema (Mono)' })
    expect(de(r, 2)).toEqual({ title: 'Tema (Stereo)', filename: 'Tema (Stereo)' })
  })
  it('con el título frenado, el artista se arregla igual que al vecino: el disco no queda con dos artistas', () => {
    // solo se deja el artista si lo que le suma sale del título (el feat, abajo)
    for (const [mal, bien] of [['CafÃ© Banda', 'Café Banda'], ['Banda (Official Video)', 'Banda']]) for (const reglas of [undefined, ESTRICTO]) {
      const r = tidy(biblioteca([['S/a.mp3', 'Tema (Remastered 1996)', 'Disco', mal], ['S/b.mp3', 'Tema (Mono)', 'Disco', mal]]), undefined, undefined, reglas)
      expect(frenados(r, 1).map(([campo]) => campo)).toContain('title')
      expect([de(r, 1).artist, de(r, 2).artist]).toEqual([bien, bien])
      expect(de(r, 1).title).toBeUndefined()
    }
  })

  it('el feat que pasa al artista no se pierde: no se frena, y nunca queda a medias', () => {
    const r = tidy(biblioteca([['S/a.mp3', 'Tema (feat. Fulano)'], ['S/b.mp3', 'Tema (Remix)'], ['S/c.mp3', 'Otra (feat. Fulano) (Remastered 1996)'], ['S/d.mp3', 'Otra (Mono)']]))
    expect(de(r, 1)).toEqual({ title: 'Tema', artist: 'Banda feat. Fulano' })
    expect(frenados(r, 1)).toEqual([])
    // con algo más que sí se pierde: el título se frena entero, y el artista tampoco se toca (el feat quedaría en los dos lados)
    expect(de(r, 3)).toEqual({})
    expect(frenados(r, 3)).toEqual([['title', 'Otra']])
  })
  it('el disco repetido en el título queda en el tag del disco: se saca aunque al lado esté el mismo tema sin eso', () => {
    const r = tidy(biblioteca([['Pen/x.mp3', 'Tema - Disco Uno', 'Disco Uno'], ['Banda/Disco Uno/01 - Tema.mp3', 'Tema', 'Disco Uno']]))
    expect(frenados(r, 1)).toEqual([])
  })
  it('de otro artista no es otra versión del mismo tema', () => {
    const r = tidy(biblioteca([['S/Uno - Cancion (Official Video).mp3', 'Cancion (Official Video)', null, 'Uno'], ['S/Otro - Cancion (Acoustic).mp3', 'Cancion (Acoustic)', null, 'Otro']]))
    expect(de(r, 1)).toEqual({ title: 'Cancion', filename: 'Uno - Cancion' })
  })
  it('lo de YouTube («(Official Video)», «(Official Audio)») no dice qué versión es: se saca igual, y la otra no pierde lo suyo', () => {
    const r = tidy(biblioteca([['S/Banda - Cancion (Official Video).mp3', 'Cancion (Official Video)'], ['S/Banda - Cancion (Acoustic).mp3', 'Cancion (Acoustic)'], ['S/Banda - Sola (Official Video).mp3', 'Sola (Official Video)']]))
    expect(de(r, 1)).toEqual({ title: 'Cancion', filename: 'Banda - Cancion' })
    expect([de(r, 2), frenados(r, 1), frenados(r, 2)]).toEqual([{}, [], []])
    expect(de(r, 3)).toEqual({ title: 'Sola', filename: 'Banda - Sola' })
    // sin paréntesis es el mismo ruido
    const pelado = tidy(biblioteca([['S/c.mp3', 'Tema Official Video'], ['S/d.mp3', 'Tema (Mono)']]))
    expect([de(pelado, 1).title, frenados(pelado, 1)]).toEqual(['Tema', []])
    // con la versión además del ruido, la versión se cuida (el recorte sacaría las dos cosas): va a mirar a mano
    const dos = tidy(biblioteca([['S/a.mp3', 'Tema (Remastered 1996) (Official Audio)'], ['S/b.mp3', 'Tema (Mono)']]))
    expect(de(dos, 1).title).toBeUndefined()
    expect(frenados(dos, 1).map(([campo]) => campo)).toContain('title')
  })
  it('el ruido sin paréntesis se saca aunque atrás venga el sello o el id de YouTube', () => {
    for (const cola of ['', ' [La Menace Records]', ' [dQw4w9WgXcQ]']) expect(stripJunk(`Loba Official Video${cola}`)).toBe('Loba')
  })
  it('dos que hoy se llaman igual no se distinguen por la aclaración: se limpian', () => {
    const r = tidy(biblioteca([['C/a/Igual (Remastered 2009).mp3', 'Igual (Remastered 2009)', 'C'], ['C/b/Igual (Remastered 2009).mp3', 'Igual (Remastered 2009)', 'C']]))
    expect(de(r, 1).title).toBe('Igual')
    expect(de(r, 2).title).toBe('Igual')
  })
})

describe('si se frena, ese dato no se toca: no se arma un nombre a medias', () => {
  it('Estricto, todo en mayúsculas: el título queda como está y el cambio entero va a mirar', () => {
    const r = tidy(biblioteca([['S/x.mp3', 'TEMA (REMASTERED 1996)', null, 'BANDA'], ['S/y.mp3', 'TEMA (MONO)', null, 'BANDA']]), undefined, undefined, ESTRICTO)
    expect(de(r, 1).title).toBeUndefined()
    expect(frenados(r, 1)).toEqual([['title', 'Tema']])
  })
  it('letras rotas (ó, ñ, é, É) con otra versión al lado: no se escribe nada, ni un título con pedazos pegados', () => {
    for (const [roto, bien] of [['CanciÃ³n', 'Canción'], ['MaÃ±ana', 'Mañana'], ['DespuÃ©s', 'Después'], ['Ã‰l', 'Él']]) {
      for (const reglas of [undefined, ESTRICTO]) {
        const r = tidy(biblioteca([['S/x.mp3', `${roto} (Remastered 1996)`], ['S/y.mp3', `${bien} (Mono)`]]), undefined, undefined, reglas)
        expect(de(r, 1).title, roto).toBeUndefined()
        expect(frenados(r, 1), roto).toEqual([['title', bien]])
        // y el arreglo solo, sin nada que se pierda, no se frena
        const s = tidy(biblioteca([['S/x.mp3', roto], ['S/y.mp3', `${bien} (Mono)`]]), undefined, undefined, reglas)
        expect(de(s, 1).title, roto).toBe(bien)
        expect(frenados(s, 1), roto).toEqual([])
      }
    }
  })
  it('Estricto: «Tema (Original Mix) MSTRD» junto a «Tema (Original Mix)» no pierde la marca', () => {
    const r = tidy(biblioteca([['S/x.mp3', 'Tema (Original Mix) MSTRD'], ['S/y.mp3', 'Tema (Original Mix)']]), undefined, undefined, ESTRICTO)
    expect(de(r, 1).title).toBeUndefined()
  })
  it('con otra basura en el mismo título: el frenado queda entero, y al vecino se le saca la suya', () => {
    const r = tidy(biblioteca([['S/x.mp3', 'Tema (Remastered 1996) [HD]'], ['S/y.mp3', 'Tema (Mono) [HD]']]))
    expect(de(r, 1).title).toBeUndefined()
    expect(de(r, 2).title).toBe('Tema (Mono)')
  })
})

describe('cuenta igual', () => {
  it('el vecino «dejado como está»', () => {
    const db = biblioteca([['D/Tema (Remastered 1996).mp3', 'Tema (Remastered 1996)', 'D'], ['D/Tema (Mono).mp3', 'Tema (Mono)', 'D']])
    dejarComoEsta(db, 'nombres', [2])
    expect(de(tidy(db), 1)).toEqual({})
  })
  it('sin tags y con el número pegado: ni el nombre se acorta ni el título se completa sin la aclaración (queda para mirar)', () => {
    const r = tidy(biblioteca([['D/01-Tema (Remastered 1996).mp3', null, null, null], ['D/02-Tema (Mono).mp3', null, null, null]]))
    expect(de(r, 1).filename).toBeUndefined()
    expect(de(r, 1).title).toBeUndefined()
    const s = tidy(biblioteca([['D/01 - Tema (Remastered 1996).mp3', null, null, null], ['D/02 - Tema (Mono).mp3', null, null, null]]))
    expect(de(s, 1).filename).toBeUndefined()
    expect(de(s, 1).title).toBeUndefined()
    expect(frenados(s, 1)).toContainEqual(['title', 'Tema'])
  })
  it('sin tags, «Banda - Tema.mp3» junto a «Tema (Mono)»: el artista y el número no son una aclaración que se pierda', () => {
    const r = tidy(biblioteca([['D/Banda - 01 - Tema.mp3', null, null, null], ['D/Banda - 02 - Tema (Mono).mp3', 'Tema (Mono)', null, 'Banda']]))
    expect(de(r, 1).title).toBe('Tema')
    expect(frenados(r, 1)).toEqual([])
  })
})

describe('lo que ya estaba armado de antes', () => {
  const temas: Parameters<typeof biblioteca>[0] = [['D/01 - Tema (Remastered 1996).mp3', 'Tema (Remastered 1996)', 'D'], ['D/02 - Tema (Mono).mp3', 'Tema (Mono)', 'D'], ['D/03 - Otra [HD].mp3', 'Otra [HD]', 'D']]
  const viejo = [{ id: 1, field: 'title' as const, from: 'Tema (Remastered 1996)', to: 'Tema', rel: temas[0][0], step: 'junk' as const }, { id: 1, field: 'filename' as const, from: '01 - Tema (Remastered 1996)', to: '01 - Tema', rel: temas[0][0], step: 'filenames' as const }]
  const pendientes = (db: Db) => (db.prepare('SELECT file_id AS id, field, after FROM pending_changes ORDER BY file_id, field').all() as { id: number; field: string; after: string }[]).map((p) => `${p.id} ${p.field} ${p.after}`)

  it('lo que tildaron las reglas con el criterio anterior se avisa en «para mirar a mano» y, al armar, sale de «para aplicar»', () => {
    const db = biblioteca(temas), changes = new Changes(db, () => null, 'ffmpeg', dir)
    changes.stageMany(toProposals(viejo)) // como lo dejó Ordenar antes de este control
    expect(pendientes(db)).toEqual(['1 filename 01 - Tema', '1 title Tema'])
    expect(frenados(tidy(db), 1)).toEqual([['filename', '01 - Tema'], ['title', 'Tema']])
    sumarNombres({ db, changes }, proponerNombres({ db, pathOf: () => null, reglas: undefined } as unknown as Parameters<typeof proponerNombres>[0]))
    expect(pendientes(db)).toEqual(['3 filename 03 - Otra', '3 title Otra'])
    expect(frenados(tidy(db), 1)).toEqual([['filename', '01 - Tema'], ['title', 'Tema']])
  })
  it('lo que la persona aceptó a mano se respeta: sigue armado y no se vuelve a preguntar', () => {
    const db = biblioteca(temas), changes = new Changes(db, () => null, 'ffmpeg', dir)
    changes.stageMany(viejo.map((c) => ({ id: c.id, field: c.field, value: c.to })), 'mano')
    sumarNombres({ db, changes }, proponerNombres({ db, pathOf: () => null, reglas: undefined } as unknown as Parameters<typeof proponerNombres>[0]))
    expect(pendientes(db)).toEqual(['1 filename 01 - Tema', '1 title Tema', '3 filename 03 - Otra', '3 title Otra'])
    expect(tidy(db).review.filter((x) => x.id === 1 && !x.staged)).toEqual([])
  })
})

describe('«Aceptar los N»', () => {
  it('no acepta de un clic lo frenado: queda afuera, como el nombre que choca con otro', () => {
    const r = tidy(biblioteca([['D/01 - Tema (Remastered 1996).mp3', 'Tema (Remastered 1996)', 'D'], ['D/02 - Tema (Mono).mp3', 'Tema (Mono)', 'D']]))
    const mano = r.review.filter((x) => !x.staged)
    const duda = { id: 9, rel: 'D/x.mp3', field: 'artist' as const, from: 'a', to: 'b', why: 'otra duda', staged: false }
    const choca = { id: 8, rel: 'D/y.mp3', field: 'filename' as const, from: 'a', to: 'b', why: 'choca', staged: false, blocked: true }
    expect(mano.length).toBe(2)
    expect(enTanda([mano, [duda], [choca]])).toEqual([[duda]])
  })
})
