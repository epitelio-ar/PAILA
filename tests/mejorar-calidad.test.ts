// «Mejorar calidad» (el autor, 09/12; antes «Faltan o suenan mal»): desde qué nota cuenta como mala se regula (de fábrica D y F)
// y lo usan la lista, el estado (Inicio) y la exportación; la pantalla muestra solo lo que tenés (los que faltan siguen en la base
// y en la exportación para NAPIA); y qué es cada nota se explica con lo que de verdad hace core/analysis/grade.ts.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { Wanted, soloQue } from '@paila/core/wanted'
import { guardarNotaDesde, notaDesde } from '@paila/core/nota-desde'
import { sonido } from '@paila/core/estado-grupos'
import { temasPorMejorar } from '@paila/core/por-mejorar'
import { dejadosDe, dejarComoEsta } from '@paila/core/estado-dejar'
import { lowQuality, type LibTrack } from '@paila/core/listmatch'
import { bajaCalidad } from '@paila/core/stems/separar'
import { problemTest, PROBLEM_TESTS } from '@paila/shared/trackinfo'
import { conNotaDesde, libraryStats, queryTracks } from '@paila/shared/tableview'
import type { Track } from '@paila/shared/types'
import { LUGAR } from '@paila/shared/lugares'
import { grade, type GradeInput } from '@paila/core/analysis/grade'
import type { RawAnalysis } from '@paila/core/analysis/analyze'
import { alcanza, esMala, leerNotaDesde, notasMalas } from '@paila/shared/nota-mala'
import { escalaNotas, nombreNota, notaCorta, queEsLaNota } from '@paila/shared/frases-calidad'
import { enCadaIdioma, lista } from '@paila/shared/idioma'
import { NAV_GROUPS } from '../apps/paila/ui/src/nav'
import { IR_A } from '../apps/paila/ui/src/atajos'

const ROOT = path.join(__dirname, '..')
const read = (f: string) => fs.readFileSync(path.join(ROOT, f), 'utf8')

describe('la escala: desde qué nota cuenta como mala', () => {
  it('de fábrica D y F; se puede desde B, C o solo F', () => {
    expect(notasMalas()).toEqual(['D', 'F'])
    expect(notasMalas('B')).toEqual(['B', 'C', 'D', 'F'])
    expect(notasMalas('C')).toEqual(['C', 'D', 'F'])
    expect(notasMalas('F')).toEqual(['F'])
    expect([esMala('C'), esMala('C', 'C'), esMala('A+', 'B'), esMala(null, 'B'), esMala('?', 'B')]).toEqual([false, true, false, false, false])
    expect([leerNotaDesde('C'), leerNotaDesde('A'), leerNotaDesde(null), leerNotaDesde('x')]).toEqual(['C', 'D', 'D', 'D'])
  })
  it('la calidad mínima de NAPIA usa la misma escala', () => {
    expect([alcanza('A+', 'B'), alcanza('B', 'B'), alcanza('C', 'B'), alcanza(null, 'B')]).toEqual([true, true, false, false])
  })
})

describe('el ajuste cambia qué entra, en la lista y en el estado', () => {
  let dir: string, db: Db, wanted: Wanted
  const ids: Record<string, number> = {}
  const add = (rel: string, title: string, grade: string) => {
    const id = Number(db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, artist, title, duration) VALUES (1, ?, 1000, 1, 'musica', 'mp3', 'Artista', ?, 200)").run(rel, title).lastInsertRowid)
    db.prepare("INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, grade) VALUES (?, 1, 1, 1, 'x', ?)").run(id, grade)
    return id
  }
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-mejorar-'))
    db = openDb(path.join(dir, 'paila.db'))
    db.exec("INSERT INTO volumes (id, serial, last_mount) VALUES (1, 'X', 'C:\\\\'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', 'x')")
    for (const g of ['A', 'B', 'C', 'D', 'F']) ids[g] = add(`M/Tema ${g}.mp3`, `Tema ${g}`, g)
    wanted = new Wanted(db)
  })
  afterAll(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

  const notas = (desde?: 'B' | 'C' | 'D' | 'F' | null) => wanted.list({ desde, fakes: false, rekordbox: false }).filter((i) => i.fileId != null).map((i) => i.grade).sort()

  it('la lista: de fábrica D y F; desde C entra la C; solo F; desde B; sin nota, nada', () => {
    expect(notas()).toEqual(['D', 'F'])
    expect(notas('C')).toEqual(['C', 'D', 'F'])
    expect(notas('F')).toEqual(['F'])
    expect(notas('B')).toEqual(['B', 'C', 'D', 'F'])
    expect(notas(null)).toEqual([])
  })

  it('el ajuste se guarda en la base; la casilla vieja "También nota C" se respeta hasta elegir otro', () => {
    expect(notaDesde(db)).toBe('D')
    db.prepare("INSERT INTO settings (key, value) VALUES ('wanted.criterios', ?)").run(JSON.stringify({ bad: true, fair: true, fakes: true }))
    expect(notaDesde(db)).toBe('C')
    guardarNotaDesde(db, 'F')
    expect(notaDesde(db)).toBe('F')
  })

  it('el estado (lo que cuenta el Inicio como "suena mal") sigue el ajuste', () => {
    const nada = new Set<number>()
    guardarNotaDesde(db, 'D')
    expect(sonido(db, nada).filas.map((f) => f.detalle)).toEqual(['F', 'D'])
    guardarNotaDesde(db, 'C')
    expect(sonido(db, nada).n).toBe(3)
    guardarNotaDesde(db, 'F')
    expect(sonido(db, nada).filas.map((f) => f.ids[0])).toEqual([ids.F])
    guardarNotaDesde(db, 'B')
    expect(sonido(db, nada).n).toBe(4)
    guardarNotaDesde(db, 'D')
  })

  it('la exportación sigue el ajuste', () => {
    const exp = (desde: 'C' | 'D') => wanted.export('txt', { desde, fakes: false, rekordbox: false }, { que: 'calidad' }).text
    expect(exp('D')).not.toContain('Tema C')
    db.exec("DELETE FROM wanted") // exportar marca "pedido": se empieza de nuevo
    expect(exp('C')).toContain('Tema C')
    db.exec("DELETE FROM wanted")
  })

  it('los que faltan no salen en «Mejorar calidad», pero siguen en la base y en la exportación para NAPIA', () => {
    const key = wanted.addMissing('Duki', 'Falta Este', null, null)
    const lista = wanted.list()
    const falta = lista.find((i) => i.key === key)!
    expect(falta).toMatchObject({ fileId: null, reasons: ['falta'] })
    // la pantalla muestra solo lo que tenés (lo mismo que soloQue con "calidad")
    expect(lista.filter((i) => soloQue(i, 'calidad')).some((i) => i.key === key)).toBe(false)
    expect(wanted.export('txt', undefined, { que: 'calidad' }).text).not.toContain('Falta Este')
    // "Bajar con NAPIA" desde una lista y la exportación entera siguen llevándolo
    expect(wanted.export('napia-csv', undefined, { que: 'todo' }).text).toContain('Falta Este')
    expect(wanted.missing().map((m) => m.title)).toContain('Falta Este')
  })

  it('el número del Inicio cuenta lo mismo que la lista: nota mala, falsos e inflados, sin los ignorados', () => {
    guardarNotaDesde(db, 'D')
    const falso = add('M/Falso.flac', 'Falso', 'B')
    db.prepare("UPDATE analysis SET flags = 'fake_lossless' WHERE file_id = ?").run(falso)
    const enLista = wanted.list({ desde: 'D', fakes: true, rekordbox: false }).filter((i) => soloQue(i, 'calidad')).map((i) => i.fileId).sort()
    const enEstado = sonido(db, new Set()).filas.map((f) => f.ids[0]).sort()
    expect(enEstado).toEqual(enLista)
    expect(enEstado).toContain(falso)
    expect(temasPorMejorar(db).map((t) => t.id)).toContain(falso)
    // "Ignorar" lo saca del número (en la lista queda, tachado)
    wanted.setStatus(`f${falso}`, 'ignorar')
    expect(sonido(db, new Set()).filas.map((f) => f.ids[0])).not.toContain(falso)
    // lo que ya tiene un estado (lo pediste y ahora entra por otra casilla, o ya no) sigue en la lista, y cuenta igual
    wanted.setStatus(`f${ids.A}`, 'pedido')
    expect(sonido(db, new Set()).filas.map((f) => f.ids[0])).toContain(ids.A)
    expect(wanted.list().some((i) => i.fileId === ids.A)).toBe(true)
  })

  // Auditoría del 09/12: en el Inicio decías «Dejar como está» a un tema que suena mal, y en «Mejorar calidad» seguía como
  // pendiente: «Conseguir con NAPIA» y la exportación lo mandaban a pedir igual.
  it('«Dejar como está» del Inicio (Sonido) vale en «Mejorar calidad» como «Ignorar»: no se pide ni se exporta', () => {
    db.exec('DELETE FROM wanted')
    dejarComoEsta(db, 'sonido', [ids.F])
    const c = { desde: 'D' as const, fakes: false, rekordbox: false }
    expect(wanted.list(c).find((i) => i.fileId === ids.F)?.status).toBe('ignorar')
    expect(wanted.list(c).find((i) => i.fileId === ids.D)?.status).toBe('pendiente')
    const txt = wanted.export('txt', c, { que: 'calidad' }).text
    expect(txt).toContain('Tema D')
    expect(txt).not.toContain('Tema F')
    // volver a quererlo desde «Mejorar calidad» le saca también el «Dejar como está»: es la misma decisión
    wanted.setStatus(`f${ids.F}`, 'pendiente')
    expect(dejadosDe(db, 'sonido').has(ids.F)).toBe(false)
    expect(wanted.list(c).find((i) => i.fileId === ids.F)?.status).toBe('pendiente')
    db.exec('DELETE FROM wanted')
  })
})

describe('todo lo que hablaba de "D o F" sigue el ajuste', () => {
  const t = (grade: string | null, flags: string | null = null) => ({ id: 1, kind: 'musica', size: 100, ext: 'mp3', rel: 'a/b.mp3', artist: 'A', title: 'B', grade, flags }) as unknown as Track
  it('la tarjeta y el filtro "Calidad baja" de la tabla', () => {
    expect(PROBLEM_TESTS.low(t('C'))).toBe(false)
    expect(problemTest('low', 'C')(t('C'))).toBe(true)
    expect(problemTest('low', 'F')(t('D'))).toBe(false)
    const temas = ['B', 'C', 'D', 'F'].map((g, i) => ({ ...t(g), id: i + 1 }))
    const q = { kind: 'musica' as const, problem: 'low' as const, query: '', plIds: null, sort: { key: 'artist' as const, dir: 1 as const } }
    expect(queryTracks(temas, q).length).toBe(2)
    expect(queryTracks(temas, { ...q, desde: 'C' }).length).toBe(3)
    // los números (también los de la tabla grande, que cuenta en otro hilo) se rehacen por nota
    const stats = libraryStats(temas)
    expect(stats.music.problems.low.count).toBe(2)
    expect(conNotaDesde(stats, 'B').music.problems.low).toEqual({ count: 4, bytes: 400 })
    expect(conNotaDesde(stats, 'F').music.problems.low).toEqual({ count: 1, bytes: 100 })
  })
  it('la marca de baja calidad de las listas traídas sigue el ajuste; el aviso de Separar voz, solo desde D', () => {
    const lt = (grade: string, flags: string | null = null) => ({ grade, flags }) as unknown as LibTrack
    expect([lowQuality(lt('C')), lowQuality(lt('C'), 'C'), lowQuality(lt('D'), 'F'), lowQuality(lt('A', 'upscaled'), 'F')]).toEqual([false, true, false, true])
    expect(['B', 'C', 'D', 'F'].map((g) => bajaCalidad(g))).toEqual([false, false, true, true])
    expect(['B', 'C', 'D', 'F'].map((g) => bajaCalidad(g, 'C'))).toEqual([false, false, true, true]) // separar: en C separa igual (medido el 24/10)
  })
  it('el Inicio: "Las peores" muestra las notas que entran, y un solo botón secundario mientras falte algo', () => {
    const home = read('apps/paila/ui/src/Home.tsx')
    expect(home).toContain('const malas = notasMalas(estado?.notaDesde ?? NOTA_DESDE_FABRICA)')
    expect(home).not.toMatch(/<Nota grade="D" \/>|byGrade\.D/)
    // mientras falte algo no hay botón secundario: ya está el «Seguir» del estado y el renglón Sonido (orden del Inicio, 14/12)
    expect(home).toMatch(/\{total > 0 && !falta && <div className="heroe-botones">/)
  })
  it('ningún texto de la interfaz dice "D o F" fijo', () => {
    const fijo = /D o F|D or F|nota D\/F/
    const ui = fs.readdirSync(path.join(ROOT, 'apps/paila/ui/src')).filter((f) => /\.(tsx?|ts)$/.test(f) && !/^(Requests|Termometro)/.test(f))
    expect(ui.filter((f) => read(`apps/paila/ui/src/${f}`).split('\n').some((l) => fijo.test(l) && !/^\s*(\/\/|\*|\/\*\*)/.test(l)))).toEqual([])
  })
})

describe('lo que falta, en su lugar', () => {
  it('"Te faltan" de Sonido lleva a «Traer una lista»; "Ver lo que te falta" de Discos, a Sonido → Te faltan (donde viven los discos: P5)', () => {
    expect(read('apps/paila/ui/src/Sonido.tsx')).toContain("onVer={() => onGo('requests')}")
    expect(read('apps/paila/ui/src/AlbumsComplete.tsx')).toContain("onClick={() => onGo('sonido')}>{T.irLista}")
  })
  it('los anotados sin lista (Duplicados, Tracklist, discos) se ven en «Mejorar calidad», plegados y apagados de fábrica', () => {
    const wl = read('apps/paila/ui/src/WantedList.tsx')
    expect(wl).toContain('const anotado = (i: WantedItem) => i.fileId == null && !i.requests.length')
    expect(wl).toContain('const [conAnotados, setConAnotados] = useState(false)')
  })
})

describe('la pantalla', () => {
  const wl = read('apps/paila/ui/src/WantedList.tsx')
  it('muestra solo lo que tenés: sin "Lo que me falta" ni "Todo", y exporta y manda a NAPIA solo eso', () => {
    expect(wl).toContain('const tuyos = useMemo(() => (items ?? []).filter(loTenes), [items])')
    expect(wl).toContain("const QUE: WantedQue = 'calidad'")
    expect(wl).not.toMatch(/qFaltan|qTodo|setQue/)
    expect(wl).toContain('<NotaDesdeAjuste valor={desde} onCambio={cambiarDesde} />')
  })
  it('se llama «Mejorar calidad» en la barra, Ctrl+K, los atajos y la pestaña', () => {
    const item = NAV_GROUPS.flatMap((g) => g.items).find((i) => i.page === 'wishlist')
    expect(item?.label).toMatch(/^(Mejorar calidad|Improve quality)$/)
    expect(IR_A.find((a) => a.page === 'wishlist')?.nombre).toMatch(/^(Mejorar calidad|Improve quality)$/)
    expect(LUGAR.mejorar).toEqual({ es: 'Mejorar calidad', en: 'Improve quality' })
    expect(read('apps/paila/ui/src/Wishlist.tsx')).toContain('titulo: LUGAR.mejorar,')
  })
  it('el botón del Inicio dice cuántos temas se pueden conseguir mejor, con el número del estado', () => {
    const home = read('apps/paila/ui/src/Home.tsx')
    expect(home).toContain("`${cant(k, 'tema se puede', 'temas se pueden')} conseguir mejor`")
    expect(home).toContain('const mejorables = estado?.grupos.sonido.n ?? null')
    expect(home).not.toContain('Limpiar: qué conviene conseguir')
  })
  it('ningún texto de PAILA ni de NAPIA nombra la lista vieja (los comentarios pueden)', () => {
    const viejo = /Faltan o suenan mal|Missing or (low quality|poor)/i
    const carpetas = ['apps/paila/ui/src', 'apps/paila/electron', 'apps/paila/electron/ipc', 'apps/napia/ui/src', 'apps/napia/electron', 'packages/core', 'packages/core/sockseek', 'packages/shared', 'packages/diseno/src']
    const archivos = carpetas.flatMap((d) => fs.readdirSync(path.join(ROOT, d)).filter((f) => /\.tsx?$/.test(f)).map((f) => `${d}/${f}`))
    // sin los comentarios: los renglones que empiezan con // o * y lo que va después de un " // " al final
    const conTexto = archivos.filter((f) => read(f).split('\n').some((l) => !/^\s*(\/\/|\*|\/\*\*)/.test(l) && viejo.test(l.replace(/\s\/\/ .*$/, ''))))
    expect(conTexto).toEqual([])
    expect(read('apps/napia/README.md')).not.toMatch(viejo)
  })
  it('Traer una lista: lo que falta queda con su lista (no manda a «Mejorar calidad»), y las notas malas siguen el ajuste', () => {
    const t = read('apps/paila/ui/src/Requests.textos.ts')
    expect(t).toMatch(/sFaltaH: \{ es: 'No está en tu biblioteca: queda anotado con esta lista/)
    expect(t).not.toMatch(/nota D o F|D or F grade/)
    expect(t).toMatch(/sBajaH: \{ es: \(notas: string\) => `Lo tenés, pero con nota \$\{notas\}/)
    expect(t).toMatch(/buscarMejorTip: \{\s+es: \(notas: string\) => `[^`]*nota \$\{notas\}/)
    expect(read('apps/paila/ui/src/Requests.tsx')).toContain("lista(notasMalas(useNotaDesde()), 'o')")
    expect(enCadaIdioma(() => lista(notasMalas('D'), 'o'))).toEqual({ es: 'D o F', en: 'D or F' })
    expect(enCadaIdioma(() => lista(notasMalas('B'), 'o')).es).toBe('B, C, D o F')
  })
})

// Un análisis de mentira (como en tests/calidad-cut20.test.ts): solo importa hasta dónde llegan los agudos y cómo se cortan.
const raw = (cutoff: Partial<RawAnalysis['cutoff']>, more: Partial<RawAnalysis> = {}): RawAnalysis => ({
  cutoff: { cutoff: 20000, drop: 40, cdEdgeDrop: null, frames: 500, spectrum: [], ...cutoff }, hires: null, effBits: null, flicker: 1.5,
  lufs: -12, lra: 6, truePeak: -1, samplePeak: -1, clipEvents: 0, stereoCorr: 0.8, sideRatio: 0.1, decodeErrors: 0, meta: {}, mp3: null, dj: null,
  prints: { audioMd5: null, chromaprint: null, size: null, mtime: null }, ms: 1, ...more,
})
const mp3 = (kbps: number): GradeInput => ({ codec: 'mp3', ext: 'mp3', lossless: false, kbps, sampleRate: 44100, bits: null, channels: 2 })
const flac: GradeInput = { codec: 'flac', ext: 'flac', lossless: true, kbps: 900, sampleRate: 44100, bits: 16, channels: 2 }

describe('qué es cada nota: lo que dice es lo que hace grade.ts', () => {
  it('los ejemplos de cada nota salen así de verdad', () => {
    // MP3 de 320 → B, de 192 → C, de 128 → D, de 96 → F (con los agudos que corresponden a cada uno)
    expect(grade(mp3(320), raw({ cutoff: 20500 })).grade).toBe('B')
    expect(grade(mp3(192), raw({ cutoff: 18500 })).grade).toBe('C')
    expect(grade(mp3(128), raw({ cutoff: 16000 })).grade).toBe('D')
    expect(grade(mp3(96), raw({ cutoff: 14500 })).grade).toBe('F')
    // FLAC completo → A; FLAC que se corta de golpe donde corta un MP3 de 128 (falso sin pérdida) → F
    expect(grade(flac, raw({ cutoff: 21500, step16: 0 })).grade).toBe('A')
    expect(grade(flac, raw({ cutoff: 16000, sharp: 30, fall: 40 }, { flicker: 1.5 })).grade).toBe('F')
    // un MP3 de 128 inflado a 320 → F; dañado (más de 3 errores al leerlo) → F aunque sea un FLAC completo
    expect(grade(mp3(320), raw({ cutoff: 16000 })).grade).toBe('F')
    // uno de 192 inflado a 320 → D
    expect(grade(mp3(320), raw({ cutoff: 18500 })).grade).toBe('D')
    expect(grade(flac, raw({ cutoff: 21500 }, { decodeErrors: 10 })).grade).toBe('F')
    // un FLAC de vinilo (los agudos bajan de a poco) → B
    expect(grade(flac, raw({ cutoff: 17000, sharp: 6, fall: 30 }, { flicker: 1.5 })).grade).toBe('B')
  })
  it('y la explicación de cada nota nombra esos mismos ejemplos', () => {
    expect(queEsLaNota('B')).toMatch(/320/)
    expect(queEsLaNota('B')).toMatch(/vinilo/)
    expect(queEsLaNota('C')).toMatch(/192/)
    expect(queEsLaNota('D')).toMatch(/128/)
    expect(queEsLaNota('F')).toMatch(/96/)
    expect(queEsLaNota('F')).toMatch(/falso sin pérdida/)
    expect(queEsLaNota('F')).toMatch(/dañado/)
    expect(queEsLaNota('A')).toMatch(/FLAC/)
    // lo que se deduce se dice como deducción
    expect(queEsLaNota('D')).toMatch(/casi seguro/)
    expect(queEsLaNota('F')).toMatch(/casi seguro/)
    expect(queEsLaNota('D')).toMatch(/inflado desde uno de 192/)
    expect(queEsLaNota('F')).toMatch(/inflado desde uno de 160 o menos/)
  })
  it('sin comercio (el autor, 09/12: le molestó "comprado"), en los dos idiomas', () => {
    const todo = enCadaIdioma(() => escalaNotas() + ['A+', 'A', 'B', 'C', 'D', 'F'].map((g) => notaCorta(g)).join(' '))
    expect(`${todo.es} ${todo.en}`).not.toMatch(/comprad|tienda|vend|bought|store|sell/i)
  })
  it('la C se llama "mala" (el autor, 09/12) y todo está en los dos idiomas', () => {
    const dos = enCadaIdioma(() => ({ c: nombreNota('C'), corta: notaCorta('D'), escala: escalaNotas() }))
    expect(dos.es.c).toBe('Mala')
    expect(dos.en.c).toBe('Poor')
    expect(dos.en.corta).toMatch(/128 MP3/)
    for (const g of ['A+', 'A', 'B', 'C', 'D', 'F']) expect(dos.es.escala).toContain(`${g} · `)
    expect(notaCorta('?')).toBe('')
  })
})
