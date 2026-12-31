// La Bandeja nueva (D250), sin pantalla: en qué parte va cada tema que llegó y una sola cuenta para la solapa, la frase y los títulos
// (packages/shared/llegadas.ts, ui/src/bandejaDiscos.ts); y lo que «se parece un poco» pero se llama de otra manera, con los nuevos
// (core/inbox-otro-nombre.ts). Nada de esto cambia lo que PAILA decide de cada archivo.
import { describe, expect, it, vi } from 'vitest'
import { openDb } from '@paila/core/db'
import { P } from '@paila/core/inboxflow.textos'
import { conNombreDelTuyo, otroNombre } from '@paila/core/inbox-otro-nombre'
import { cuentaLlegadas, esperan, parteDe } from '@paila/shared/llegadas'
import type { InboxMatchKind, InboxResult } from '@paila/shared/types'
import { dentroDe, esperanEnBandeja, laVigila, repartir, tituloDisco } from '../apps/paila/ui/src/bandejaDiscos'

let k = 0
const r = (rel: string, decision: InboxResult['decision'], tuyo?: number, kind: InboxMatchKind = 'mismo', otro = false) => ({ path: `B:\\NAPIA\\${rel}`, name: rel.split('\\').pop(), decision, artist: 'A', title: `T${++k}`, ext: 'flac', check: null,
  match: tuyo ? { fileId: tuyo, rel: `${tuyo}.mp3`, kind, otroNombre: otro } : null }) as unknown as InboxResult
const B = 'B:\\NAPIA'

describe('cada tema va en una sola parte', () => {
  it('por lo que PAILA decidió', () => {
    expect([r('a', 'falta'), r('a', 'sin-pareja'), r('a', 'reemplazar', 1), r('a', 'mirar', 1, 'version'), r('a', 'mirar', 1, 'probable'), r('a', 'no-sirve', 1), r('a', 'error')].map(parteDe))
      .toEqual(['nuevos', 'nuevos', 'mejores', 'mismo', 'mismo', 'yaEstan', 'error'])
  })
  it('un dudoso es nuevo solo si se llama de otra manera; otra versión, nunca', () => {
    expect([r('a', 'mirar', 1, 'dudoso', true), r('a', 'mirar', 1, 'dudoso'), r('a', 'mirar', 1, 'version', true), r('a', 'mirar')].map(parteDe)).toEqual(['nuevos', 'mismo', 'mismo', 'mismo'])
  })
})

describe('¿se llama de otra manera?', () => {
  const n = (artist: string | null, title: string | null) => ({ artist, title })
  it('solo con el artista y el título de los dos, y con títulos que no se parecen', () => {
    expect(otroNombre(n('Angelov', 'Retrida'), n('Gutkein', 'Morning Sex Truck'))).toBe(true)
    expect(otroNombre(n('Soda Stereo', 'Zoom'), n('Soda Stereo', 'Signos'))).toBe(true) // del mismo artista, otra canción
    expect(otroNombre(n('Mora', 'Volando'), n('Mora, Bad Bunny, Sech', 'Volando'))).toBe(false)
    expect(otroNombre(n('Don Omar', 'Hasta abajo'), n('Otro', 'Hasta Abajo (Remix)'))).toBe(false) // se parecen: se pregunta
    expect([otroNombre(n(null, 'Batería'), n('FJAAK', 'Back in the 70s')), otroNombre(n('Víctor Heredia', 'Todavía cantamos'), n(null, null)), otroNombre(n('A', ' '), n('B', 'C')), otroNombre(n('A', 'B'), undefined)]).toEqual([false, false, false, false])
  })
  it('un título o un artista genérico es como no tener el dato, y con los tags cruzados tampoco se afirma nada', () => {
    const tuyo = n('Soda Stereo', 'Zoom')
    for (const t of ['Track 05', 'Pista 5', 'Pista de audio 5', 'Track 5 (Remastered)', 'pista05', 'AudioTrack 08', 'Tema 3', '05', 'Unknown Title', 'Untitled', 'Sin título', 'Título desconocido']) expect([t, otroNombre(n('Soda Stereo', t), tuyo), otroNombre(tuyo, n('Soda Stereo', t))]).toEqual([t, false, false])
    expect([otroNombre(n('Unknown Artist', 'Signos'), tuyo), otroNombre(n('Artista desconocido', 'Signos'), tuyo)]).toEqual([false, false])
    expect([otroNombre(n('Zoom', 'Soda Stereo'), tuyo), otroNombre(n('Zoom', 'Cualquier cosa'), tuyo), otroNombre(n('YouTube', 'Soda Stereo'), tuyo)]).toEqual([false, false, false])
    expect(otroNombre(n('Otro', 'La pista del crimen'), tuyo)).toBe(true) // que diga «pista» adentro no lo hace genérico
  })
  it('se mira con los tags de hoy, solo en los dudosos, y no toca la decisión', () => {
    const db = openDb(':memory:')
    db.exec("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', ''); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')")
    db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, artist, title) VALUES (7, 1, 'x.mp3', 1, 1, 'musica', 'mp3', 'Gutkein', 'Morning Sex Truck')").run()
    const rs = conNombreDelTuyo(db, [{ ...r('a', 'mirar', 7, 'dudoso'), artist: 'Angelov', title: 'Retrida' }, { ...r('b', 'mirar', 7, 'version'), artist: 'Angelov', title: 'Retrida' }, r('c', 'mirar', 99, 'dudoso'), r('d', 'falta')])
    expect(rs.map((x) => [x.decision, x.match?.title ?? null, x.match?.otroNombre ?? null])).toEqual([['mirar', 'Morning Sex Truck', true], ['mirar', 'Morning Sex Truck', false], ['mirar', null, false], ['falta', null, null]])
    db.close()
  })
})

describe('el tema tuyo, como está hoy', () => {
  /** Una biblioteca de mentira: `f` suma temas con su análisis. */
  const con = (hacer: (db: ReturnType<typeof openDb>, f: (id: number, artist: string, title: string, mas?: { ext?: string; kbps?: number; grade?: string; duration?: number }) => void) => void) => {
    const db = openDb(':memory:')
    db.exec("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', ''); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')")
    hacer(db, (id, artist, title, { ext = 'mp3', kbps = 320, grade, duration = 200 } = {}) => {
      db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, kbps, artist, title, duration) VALUES (?, 1, ?, 1, ?, 'musica', ?, ?, ?, ?, ?)").run(id, `${id}/${title}.${ext}`, id, ext, kbps, artist, title, duration)
      if (grade) db.prepare('INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, grade) VALUES (?, 1, 1, 1, 0, ?)').run(id, grade)
    })
    db.close()
  }
  const vieja = (de: InboxResult) => { Object.assign(de.match!, { grade: null, ext: 'wma', kbps: 64 }); return de }
  it('la nota, el formato y los kbps son los de hoy; con una sola consulta para todos', () => con((db, tema) => {
    tema(1, 'El Bordo', 'Buscando', { grade: 'B' }); tema(2, 'A', 'Dos', { ext: 'flac', kbps: 900, grade: 'A' })
    const rs = [vieja(r('a', 'mirar', 1, 'probable')), vieja(r('b', 'mirar', 2)), vieja(r('c', 'no-sirve', 1)), vieja(r('d', 'mirar', 99))], pide = vi.spyOn(db, 'prepare')
    const hoy = conNombreDelTuyo(db, rs)
    expect(pide).toHaveBeenCalledTimes(1)
    expect(hoy.map((x) => [x.decision, x.match!.grade, x.match!.ext, x.match!.kbps])).toEqual([['mirar', 'B', 'mp3', 320], ['mirar', 'A', 'flac', 900], ['no-sirve', 'B', 'mp3', 320], ['mirar', null, 'wma', 64]])
  }))
  it('«todavía no se analizó» deja de decirse cuando ya tiene nota', () => con((db, tema) => {
    tema(1, 'El Bordo', 'Buscando', { grade: 'B' }); tema(2, 'El Bordo', 'Otro')
    const p = P.noAnalizado().es, sin = (id: number) => { const x = r('a', 'mirar', id, 'probable'); Object.assign(x, { why: `Parece «Buscando.mp3». Ojo: ${p}`, check: { ok: false, newGrade: 'B', newLabel: '', oldGrade: null, problems: [p], notAnalyzed: true, warnings: [] } }); return x }
    const [ya, no] = conNombreDelTuyo(db, [sin(1), sin(2)])
    expect([ya.why.includes(p), ya.why.includes('Buscando.mp3'), no.why.includes(p), ya.decision]).toEqual([false, true, true, 'mirar'])
  }))
  it('«ya lo tenés» no se dice de otro nombre en otro alfabeto ni de otra versión', () => con((db, tema) => {
    tema(1, 'Земфира', 'Почему', { duration: 200 }); tema(2, 'BTS', '불타오르네', { duration: 200 }); tema(3, 'Miranda!', 'Don (Extended Mix)', { duration: 420 })
    const de = (artist: string, title: string) => ({ ...r('x', 'sin-pareja'), artist, title, duration: 200 })
    expect(conNombreDelTuyo(db, [de('Земфира', 'Искала'), de('BTS', '봄날'), de('Miranda!', 'Don (Radio Edit)'), de('ЗЕМФИРА', 'почему')]).map((x) => [x.yaTenes?.fileId ?? null, x.yaTenes?.dura ?? null])).toEqual([[null, null], [null, null], [3, 420], [1, null]]) // del «Don» largo dice que es otra versión, no que ya lo tenés
  }))
  it('mismo artista y título con otra duración: dice que tenés otra versión y cuánto dura, sin decir que es el mismo', () => con((db, tema) => {
    tema(1, 'Marea Quebrada', 'Cometa', { duration: 372 }); tema(2, 'Marea Quebrada', 'Cometa', { duration: 600 }); tema(3, 'Vela Rota', 'Sin duración')
    db.prepare('UPDATE files SET duration = NULL WHERE id = 3').run()
    const de = (artist: string, title: string, duration: number | null, mas: Partial<InboxResult> = {}) => ({ ...r('x', 'sin-pareja'), artist, title, duration, ...mas })
    const parecido = { ...r('p', 'mirar', 3, 'dudoso'), artist: 'Marea Quebrada', title: 'Cometa', duration: 200 }
    const rs = conNombreDelTuyo(db, [de('Marea Quebrada', 'Cometa', 200), de('Marea Quebrada', 'Cometa', 200, { decision: 'falta' }), de('Marea Quebrada', 'Cometa', 373), de('Vela Rota', 'Sin duración', 90), parecido])
    // de tus otras versiones, la que dura más parecido; con la duración parecida (o sin ella) no se habla de versiones
    expect(rs.map((x) => [x.yaTenes?.fileId ?? null, x.yaTenes?.dura ?? null])).toEqual([[1, 372], [1, 372], [1, null], [3, null], [1, 372]])
    expect(rs.map(parteDe)).toEqual(['nuevos', 'nuevos', 'nuevos', 'nuevos', 'nuevos'])
    expect(rs[0].decision).toBe('sin-pareja')
  }))
  it('un «no se parece a nada» guardado se vuelve a mirar por el nombre: si hoy lo tenés, dice cuál', () => con((db, tema) => {
    tema(1, 'Miranda!', 'Agua', { duration: 283 }); tema(2, 'Miranda!', 'Agua', { duration: 200 }); tema(3, 'A', 'Track 05')
    const de = (artist: string | null, title: string | null, decision: InboxResult['decision'] = 'sin-pareja') => ({ ...r('x', decision), artist, title, duration: 284 })
    const rs = conNombreDelTuyo(db, [de('Miranda', 'AGUA'), de('Miranda!', 'Don'), de('A', 'Track 05'), de(null, null), de('Miranda!', 'Agua', 'falta')])
    expect(rs.map((x) => x.yaTenes?.fileId ?? null)).toEqual([1, null, null, null, 1]) // con dos, el que dura parecido; lo que te faltaba también pudo entrar después
    expect([rs[0].decision, rs[0].match, parteDe(rs[0])]).toEqual(['sin-pareja', null, 'nuevos']) // PAILA no decide otra cosa
    // un tema que llega a la biblioteca después también se ve
    tema(4, 'Miranda!', 'Don', { duration: 284 })
    expect(conNombreDelTuyo(db, [de('Miranda!', 'Don')])[0].yaTenes?.fileId).toBe(4)
  }))
})

describe('una sola cuenta', () => {
  const D = '2008 - El templo del pop'
  const rs = [...[1, 2, 3].map((i) => r(`${D}\\${i}.flac`, 'falta')), ...Array.from({ length: 17 }, (_, i) => r(`${D}\\${i + 4}.flac`, 'no-sirve', 100 + i)),
    r('suelto.flac', 'sin-pareja'), r('dudoso.flac', 'mirar', 5, 'dudoso', true), r('version.flac', 'mirar', 6, 'version'), r('mejor.flac', 'reemplazar', 7), r('mejor2.flac', 'reemplazar', 7), r('roto.flac', 'error')]
  it('los títulos suman lo mismo que la solapa, y cada tema está en una parte', () => {
    const p = repartir(rs, B), c = p.cuenta
    expect(c).toEqual({ nuevos: 5, mejores: 1, archivosMejores: 2, mirar: 1, noSirven: 17, error: 1 })
    expect(p.discos.reduce((n, d) => n + d.nuevos.length, 0) + p.sueltos.length).toBe(c.nuevos)
    expect([p.mejores.length, p.mismo.length, p.yaEstan.length, p.errores.length]).toEqual([c.archivosMejores, c.mirar, c.noSirven, c.error])
    expect(c.nuevos + c.archivosMejores + c.mirar + c.noSirven + c.error).toBe(rs.length)
    expect([esperan(c), esperanEnBandeja(rs), esperanEnBandeja(rs, 2), esperanEnBandeja([])]).toEqual([7, 7, 9, 0])
  })
  it('el disco se muestra entero: lo que faltaba y lo que ya tenés, en el orden de los números', () => {
    const [d] = repartir(rs, B).discos
    expect([d.nombre, d.temas.length, d.nuevos.length, d.otros.length]).toEqual([D, 20, 3, 17])
    expect(d.temas.slice(0, 3).map((t) => t.name)).toEqual(['1.flac', '2.flac', '3.flac'])
    expect(d.temas.at(-1)!.name).toBe('20.flac')
  })
  it('la carpeta de una lista de NAPIA, con artistas distintos y casi todo ya tuyo, no es un disco: lo nuevo va suelto', () => {
    const de = (x: InboxResult, artist: string) => ({ ...x, artist })
    const lista = [de(r('Lista\\a.mp3', 'falta'), 'Uno'), ...['Dos', 'Tres', 'Cuatro'].map((a, i) => de(r(`Lista\\${i}.mp3`, 'no-sirve', i + 1), a))]
    expect([repartir(lista, B).discos.length, repartir(lista, B).sueltos.length]).toEqual([0, 1])
    // si casi todo es nuevo sigue junto (un compilado, o una lista recién bajada)
    expect(repartir([...lista.slice(0, 2), de(r('Lista\\b.mp3', 'falta'), 'Cinco')], B).discos[0].nuevos.length).toBe(2)
  })
  it('el nombre del disco, sin el año ni el artista adelante', () => {
    const temas = [r('x.flac', 'falta')] // el artista es «A»
    expect(['2008 - El templo del pop', '[1999] Disco', 'A - 2008 - Uno', 'A - Dos', 'Otro - Tres', '1984', '2008'].map((nombre) => tituloDisco({ nombre, temas }))).toEqual(['El templo del pop', 'Disco', 'Uno', 'Dos', 'Otro - Tres', '1984', '2008'])
  })
  it('con miles de temas no se traba', () => {
    const muchos = Array.from({ length: 20_000 }, (_, i) => r(`${i % 3 ? 'Uno' : `D${i % 50}`}\\${i}.flac`, i % 7 ? 'falta' : 'no-sirve', i % 7 ? undefined : i + 1))
    const p = repartir(muchos, B)
    expect(p.discos.reduce((n, d) => n + d.temas.length, 0)).toBe(20_000)
    expect(cuentaLlegadas(muchos).nuevos).toBe(p.cuenta.nuevos)
  })
})

it('qué carpeta vigila', () => {
  expect([laVigila(B, 'b:/napia/'), laVigila(B, `${B}\\Disco`), laVigila(B, 'B:\\NAPIA2'), laVigila(null, B)]).toEqual([true, true, false, false])
  expect([dentroDe(`${B}\\a.mp3`, B), dentroDe(B, B)]).toEqual([true, false])
})
