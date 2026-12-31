// La playlist que pide NAPIA y lo que pasa después en la Bandeja: a qué renglón entra cada archivo y qué queda si se decide ahí.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { fechaDeStat } from '@paila/core/fecha-archivo'
import { Inbox } from '@paila/core/inbox'
import { InboxFlow } from '@paila/core/inboxflow'
import type { Replacer } from '@paila/core/replace'
import { armarPlaylist } from '@paila/core/playlist-de-napia'
import { M, add, bajado, deUnoTuyo, dir, enPlaylist, lib, pedido, plan, preparar, raiz, renglones, req, revisado, tema, tuyo, wanted } from './fixtures/playlist-napia'

preparar()

describe('un archivo, un renglón', () => {
  it('en una lista de antes, con dos versiones anotadas juntas, un archivo sin título en sus datos entra en un solo renglón: el otro sigue faltando', async () => {
    const it2 = (position: number, artist: string, title: string) => ({ position, artist, title, album: null, duration: null, isrc: null, kind: 'none' as const, why: '', decision: null, fileId: null })
    const caso = async (nombre: string, file: string, lista = ['Uno', 'Uno (Radio Edit)']) => {
      const d = req.create({ name: nombre, source: 'texto', items: [...lista.map((x, i) => it2(i + 1, nombre, x)), it2(9, 'B', 'Dos')] }), f = bajado(file)
      lib.db.prepare("UPDATE wanted SET status = 'llego', arrived_path = ? WHERE artist = ?").run(f, nombre)
      const v = add.plan([revisado(f)], path.join(dir, 'Bandeja'), [f]); await add.apply(v, [f])
      tuyo(v.items[0].rel, null as never, null as never); req.sync(); req.sync()
      return renglones(req.detail(d.id)!).slice(0, 2)
    }
    expect(await caso('A', 'A - Uno.mp3')).toEqual([['Uno', 'A - Uno.mp3'], ['Uno (Radio Edit)', null]])
    expect(await caso('C', 'C - Uno (Radio Edit).mp3')).toEqual([['Uno', null], ['Uno (Radio Edit)', 'C - Uno (Radio Edit).mp3']])
    expect(await caso('E', 'pista 05.mp3')).toEqual([['Uno', 'pista 05.mp3'], ['Uno (Radio Edit)', null]])
    // el que falta sigue en «Faltan o suenan mal»
    expect(lib.db.prepare("SELECT artist, title FROM wanted WHERE status = 'pendiente' AND artist != 'B' ORDER BY artist").all()).toEqual([{ artist: 'A', title: 'Uno (Radio Edit)' }, { artist: 'C', title: 'Uno' }, { artist: 'E', title: 'Uno (Radio Edit)' }])
  })
})

describe('lo que se mandó a decidir en la Bandeja', () => {
  const faltan = () => lib.db.prepare("SELECT title, status, arrived_path AS p FROM wanted WHERE file_id IS NULL AND status IN ('pendiente', 'llego') ORDER BY id").all()
  /** La lista armada con «Uno» a decidir (se parece a un tema tuyo que se llama distinto) y «Dos», que falta. */
  const armada = () => {
    const mio = tuyo('Track 05.mp3', '', 'Track 05'), f = bajado('A - Uno.mp3')
    const v = plan(pedido([tema('A', 'Uno', f), tema('B', 'Dos')]), [revisado(f, { decision: 'mirar', match: deUnoTuyo(mio, 'Track 05.mp3', 'probable') })])
    expect(v.temas.map((t) => t.donde)).toEqual(['decidir', 'falta'])
    const d = armarPlaylist(lib.db, req, v)
    req.sync()
    expect(faltan()).toMatchObject([{ title: 'Uno', status: 'llego' }, { title: 'Dos', status: 'pendiente' }]) // mientras espera, no cambia
    return { mio, f, d }
  }
  const usado = (f: string, sub: string) => { const a = path.join(dir, 'Bandeja', sub, path.basename(f)); fs.mkdirSync(path.dirname(a), { recursive: true }); fs.renameSync(f, a); return a }

  it('la persona lo cambia por el suyo: el renglón queda con el suyo, en la playlist, y deja de faltar', () => {
    const { mio, f, d } = armada()
    lib.db.prepare("INSERT INTO replacements (id, file_id, old_row, old_trash_rel, new_rel, created_at, batch) VALUES (7, ?, '{}', 'x', 'Track 05.mp3', 'x', 'b')").run(mio)
    wanted.replaced(mio, 7, usado(f, 'usados'), f)
    expect(renglones(req.detail(d.id)!)).toEqual([['Uno', 'Track 05.mp3'], ['Dos', null]])
    expect(enPlaylist(d.playlistId!)).toEqual(['Track 05'])
    req.sync()
    expect(faltan()).toMatchObject([{ title: 'Dos', status: 'pendiente' }])
  })
  it('aparta la copia porque la suya es mejor: también', async () => {
    const { mio, f, d } = armada()
    lib.db.prepare('UPDATE files SET mtime = ? WHERE id = ?').run(fechaDeStat(fs.statSync(path.join(M(), 'Track 05.mp3'))), mio)
    const flow = new InboxFlow(lib.db, new Inbox(lib.db, 'no', path.join(dir, 'work'), null as never, wanted, raiz), wanted, null as unknown as Replacer, { ffprobe: 'no', describe: null as never, inRekordbox: () => [] })
    expect(await flow.apply(path.join(dir, 'Bandeja'), { replace: [], rekordbox: 0, reject: [{ path: f, name: path.basename(f), reason: 'x', fileId: mio }] })).toMatchObject({ rejected: 1, failed: [] })
    expect(renglones(req.detail(d.id)!)).toEqual([['Uno', 'Track 05.mp3'], ['Dos', null]])
    expect(faltan()).toMatchObject([{ title: 'Dos' }])
  })
  it('si la base falla justo al avisarle a la lista, lo que se movió no sale como que falló, y la lista se entera en la próxima revisión', async () => {
    const { mio, f, d } = armada(), falla = "CREATE TRIGGER falla BEFORE UPDATE ON request_items BEGIN SELECT RAISE(ABORT, 'base ocupada'); END"
    lib.db.prepare('UPDATE files SET mtime = ? WHERE id = ?').run(fechaDeStat(fs.statSync(path.join(M(), 'Track 05.mp3'))), mio)
    const flow = new InboxFlow(lib.db, new Inbox(lib.db, 'no', path.join(dir, 'work'), null as never, wanted, raiz), wanted, null as unknown as Replacer, { ffprobe: 'no', describe: null as never, inRekordbox: () => [] })
    lib.db.exec(falla)
    expect(await flow.apply(path.join(dir, 'Bandeja'), { replace: [], rekordbox: 0, reject: [{ path: f, name: path.basename(f), reason: 'x', fileId: mio }] })).toMatchObject({ rejected: 1, failed: [] })
    expect(() => wanted.replaced(mio, 7, 'x', f)).not.toThrow() // el camino de los tres reemplazos
    lib.db.exec('DROP TRIGGER falla'); req.sync()
    expect(renglones(req.detail(d.id)!)).toEqual([['Uno', 'Track 05.mp3'], ['Dos', null]])
    wanted.alTenerlo = () => { throw new Error('x') }
    expect(() => wanted.replaced(mio, 7, 'x', f)).not.toThrow()
  })
  it('dos listas esperan el mismo tema: las dos quedan con el suyo', () => {
    const { mio, f, d } = armada(), otra = req.create({ name: 'Otra', source: 'texto', items: ['Uno', 'Tres'].map((title, i) => ({ position: i + 1, artist: 'A', title, album: null, duration: 200, isrc: null, kind: 'none' as const, why: '', decision: null, fileId: null })) })
    wanted.replaced(mio, 7, usado(f, 'usados'), f)
    expect([d, otra].map((x) => renglones(req.detail(x.id)!)[0])).toEqual([['Uno', 'Track 05.mp3'], ['Uno', 'Track 05.mp3']])
    expect([d, otra].map((x) => enPlaylist(x.playlistId!))).toEqual([['Track 05'], ['Track 05']])
    req.sync()
    expect(faltan()).toMatchObject([{ title: 'Dos', status: 'pendiente' }, { title: 'Tres', status: 'pendiente' }])
  })
  it('la descarta sin tenerlo: vuelve a faltar', () => {
    const { f, d } = armada()
    fs.rmSync(f); req.sync()
    expect(renglones(req.detail(d.id)!)).toEqual([['Uno', null], ['Dos', null]])
    expect(faltan()).toMatchObject([{ title: 'Uno', status: 'pendiente', p: null }, { title: 'Dos', status: 'pendiente' }])
  })
  it('si no la descartó sino que la copió a mano a su música, entra igual cuando PAILA la lee', () => {
    const { f, d } = armada()
    lib.db.prepare("INSERT INTO inbox_items (path, size, mtime, result, checked_at) VALUES (?, ?, 1, '{}', 'x')").run(f, fs.statSync(f).size)
    fs.renameSync(f, path.join(M(), path.basename(f))); req.sync()
    expect(faltan()).toMatchObject([{ title: 'Uno', status: 'pendiente' }, { title: 'Dos' }])
    tuyo('A - Uno.mp3', null as never, null as never); req.sync()
    expect(renglones(req.detail(d.id)!)).toEqual([['Uno', 'A - Uno.mp3'], ['Dos', null]])
  })
  it('si el suyo ya está en otro renglón, no ocupa dos: el que se decidió vuelve a faltar', () => {
    const { mio, f, d } = armada()
    lib.db.prepare("UPDATE request_items SET file_id = ?, kind = 'exacto', decision = 'si' WHERE request_id = ? AND title = 'Dos'").run(mio, d.id)
    wanted.replaced(mio, 7, usado(f, 'usados'), f); req.sync()
    expect(renglones(req.detail(d.id)!)).toEqual([['Uno', null], ['Dos', 'Track 05.mp3']])
    expect(faltan()).toMatchObject([{ title: 'Uno', status: 'pendiente', p: null }, { title: 'Dos' }])
  })
  it('con el disco de la Bandeja desconectado no se toca: que no esté no dice nada', () => {
    const { f } = armada()
    fs.rmSync(f); lib.db.prepare("UPDATE wanted SET arrived_path = ? WHERE title = 'Uno'").run(process.platform === 'win32' ? 'Q:\\NAPIA\\A - Uno.mp3' : '/Volumes/PEN/A - Uno.mp3'); req.sync()
    expect(faltan()).toMatchObject([{ title: 'Uno', status: 'llego' }, { title: 'Dos' }])
  })
})

describe('uno tuyo al que ya le dijiste «no es ese»', () => {
  it('no cuenta como que está en tu música: ese tema sigue faltando', async () => {
    const mio = tuyo('U.mp3', 'A', 'Uno'), dos = tuyo('D.mp3', 'B', 'Dos')
    const it2 = (position: number, artist: string, title: string, fileId: number, decision: 'no' | null) => ({ position, artist, title, album: null, duration: 200, isrc: null, kind: 'exacto' as const, why: '', decision, fileId })
    const d = req.create({ name: 'Fiesta', source: 'texto', items: [it2(1, 'A', 'Uno', mio, 'no'), it2(2, 'B', 'Dos', dos, null)] })
    const v = plan(pedido([tema('A', 'Uno'), tema('B', 'Dos')]))
    expect(v.temas.map((t) => t.donde)).toEqual(['falta', 'musica'])
    expect(enPlaylist(armarPlaylist(lib.db, req, v).playlistId!)).toEqual(['Dos'])
    // si llegó uno, se ofrece pasarlo; y si la Bandeja dice que es ese mismo que no era, lo decide la persona
    const f = bajado('A - Uno.mp3'), donde = (x = {}) => plan(pedido([tema('A', 'Uno', f), tema('B', 'Dos')]), [revisado(f, x)]).temas[0].donde
    expect([donde(), donde({ decision: 'no-sirve', match: deUnoTuyo(mio, 'U.mp3') })]).toEqual(['bandeja', 'decidir'])
    expect(req.detail(d.id)!.items[0]).toMatchObject({ decision: 'no', state: 'falta' })
    // mientras el que llegó espera en la Bandeja, no se cuela el que no era; al pasarlo, entra el que llegó
    const w = plan(pedido([tema('A', 'Uno', f), tema('B', 'Dos')]), [f])
    armarPlaylist(lib.db, req, w, [f]); req.sync()
    expect(enPlaylist(d.playlistId!)).toEqual(['Dos'])
    await add.apply(w.pasar, [f]); tuyo(w.pasar.items[0].rel, 'A', 'Uno'); req.sync()
    expect(renglones(req.detail(d.id)!)).toEqual([['Uno', path.basename(w.pasar.items[0].rel)], ['Dos', 'D.mp3']])
  })
})

describe('lo que la persona mueve a mano de la Bandeja a su música, y la lista se revisa antes de que PAILA lo lea', () => {
  const it2 = (position: number, artist: string, title: string, fileId: number | null = null, decision: 'no' | null = null) => ({ position, artist, title, album: null, duration: 200, isrc: null, kind: fileId ? 'exacto' as const : 'none' as const, why: '', decision, fileId })
  /** Una lista de «Traer una lista» con «Uno», que llegó a la Bandeja, y «Dos», que falta. */
  const conLlegado = (mio: number | null = null) => {
    const d = req.create({ name: 'Vieja', source: 'texto', items: [it2(1, 'A', 'Uno', mio, mio ? 'no' : null), it2(2, 'B', 'Dos')] }), f = bajado('A - Uno.mp3')
    lib.db.prepare("INSERT OR REPLACE INTO inbox_items (path, size, mtime, result, checked_at) VALUES (?, ?, 1, '{}', 'x')").run(f, fs.statSync(f).size)
    lib.db.prepare("UPDATE wanted SET status = 'llego', arrived_path = ?, updated_at = '2026-12-01T00:00:00.000Z' WHERE title = 'Uno'").run(f)
    return { d, f }
  }
  const leido = (id: number, at: string) => { lib.db.prepare('UPDATE files SET probed_at = ? WHERE id = ?').run(at, id); return id }
  const estado = () => lib.db.prepare("SELECT status FROM wanted WHERE title = 'Uno' ORDER BY id DESC LIMIT 1").get()
  const como = (d: { id: number }) => renglones(req.detail(d.id)!)[0][1]

  it('con otro nombre o en otro formato: entra por sus datos cuando PAILA lo lee', () => {
    for (const nuevo of ['01 Uno.mp3', 'A - Uno.flac']) {
      const { d, f } = conLlegado()
      fs.rmSync(f); fs.writeFileSync(path.join(M(), nuevo), 'otro contenido'); req.sync()
      expect(estado()).toEqual({ status: 'pendiente' })
      const id = leido(tuyo(nuevo, 'A', 'Uno'), '2026-12-02T00:00:00.000Z')
      expect(req.sync()).toBe(1)
      expect(como(d)).toBe(nuevo)
      req.undo(d.id); lib.db.prepare('UPDATE files SET trashed_at = ? WHERE id = ?').run('x', id)
    }
  })
  it('el que se descartó de verdad sigue faltando', () => {
    const { d, f } = conLlegado()
    fs.rmSync(f); req.sync()
    leido(tuyo('Otro.mp3', 'A', 'Otro tema'), '2026-12-02T00:00:00.000Z')
    expect(req.sync()).toBe(0)
    expect([como(d), estado()]).toEqual([null, { status: 'pendiente' }])
  })
  it('el tuyo al que le dijiste «no es ese» no se cuela, ni otra copia que ya tenías; el que moviste, sí', () => {
    const no = leido(tuyo('viejo/Uno.mp3', 'A', 'Uno'), '2026-11-01T00:00:00.000Z')
    const { d, f } = conLlegado(no)
    leido(tuyo('copia/Uno.mp3', 'A', 'Uno'), '2026-11-01T00:00:00.000Z')
    expect(req.sync()).toBe(0) // esperando en la Bandeja
    fs.rmSync(f); req.sync()
    expect(req.sync()).toBe(0) // descartado
    expect([estado(), enPlaylist(d.playlistId!)]).toEqual([{ status: 'pendiente' }, []])
    leido(tuyo('01 Uno.mp3', 'A', 'Uno'), '2026-12-02T00:00:00.000Z')
    expect(req.sync()).toBe(1)
    expect(como(d)).toBe('01 Uno.mp3')
  })
})
