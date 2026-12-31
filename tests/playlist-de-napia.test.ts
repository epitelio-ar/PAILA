// «Armar la playlist» (E109): NAPIA terminó una lista y le pide a PAILA la playlist. El pedido espera aunque PAILA esté cerrada; se arma con lo
// que ya tenías y lo que llegó, en el orden de la lista; lo de la Bandeja entra recién cuando se pasa a tu música, a su lugar; lo que falta
// queda anotado; pedirla dos veces no hace dos. Con una base y archivos de mentira en una carpeta temporal.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { armarPlaylist, compararSiCambio, entradasDe, planDePlaylist } from '@paila/core/playlist-de-napia'
import { conMemoria, pedirPlaylist, playlistsPedidas, ARCHIVO_PLAYLISTS } from '@paila/core/sockseek/playlists-pedidas'
import { archivosQuePasan, ofrecePlaylist, temasPedidos, type PedidoPlaylist } from '@paila/shared/napia-playlist'
import { comoQuedo } from '@paila/shared/napia-quedo'
import { T } from '../apps/paila/ui/src/PlaylistDeNapia.textos'
import { M, add, bajado, deUnoTuyo, dir, enPlaylist, lib, pasarTodo, pedido, plan, pls, preparar, raiz, renglones, req, revisado, tema, tuyo } from './fixtures/playlist-napia'

preparar()

describe('el pedido', () => {
  it('queda guardado para cuando PAILA abra; pedir de nuevo la misma lista reemplaza el pedido', () => {
    expect(playlistsPedidas([dir])).toEqual([])
    pedirPlaylist(dir, 'Fiesta', [tema('A', 'Uno')], 10)
    pedirPlaylist(dir, 'Otra', [tema('A', 'Uno')], 20)
    pedirPlaylist(dir, 'FIESTA', [tema('A', 'Uno'), tema('B', 'Dos')], 30)
    expect(playlistsPedidas([path.join(dir, 'no-esta'), dir])!.map((p) => [p.nombre, p.temas.length])).toEqual([['Otra', 1], ['FIESTA', 2]])
  })
  it('dos bajadas que se llaman igual son dos pedidos; la misma, uno', () => {
    pedirPlaylist(dir, 'Temas sueltos', [tema('A', 'Uno')], 10, 'x')
    pedirPlaylist(dir, 'Temas sueltos', [tema('A', 'Dos')], 20, 'y')
    pedirPlaylist(dir, 'Temas sueltos', [tema('A', 'Uno'), tema('A', 'Tres')], 30, 'x')
    expect(playlistsPedidas([dir])!.map((p) => [p.de, p.temas.length])).toEqual([['y', 1], ['x', 2]])
  })
  it('si el orden de la lista no se sabe, viaja y la ventana no dice que es el mismo', () => {
    pedirPlaylist(dir, 'Vieja', [tema('A', 'Uno')], 10, 'x', true); pedirPlaylist(dir, 'Nueva', [tema('A', 'Uno')], 20, 'y')
    expect(playlistsPedidas([dir])!.map((p) => plan(p).sinOrden)).toEqual([true, undefined])
    expect([T.sub(true), T.sub(false), T.sub(null)].map((x) => /mismo orden/.test(x))).toEqual([true, false, false])
  })
  it('un archivo roto o con otra cosa adentro no rompe nada', () => {
    fs.writeFileSync(path.join(dir, ARCHIVO_PLAYLISTS), JSON.stringify([{ id: 'a', hora: 1, nombre: 'x', temas: [{ artist: 3 }] }, null, 'x']))
    expect(playlistsPedidas([dir])).toEqual([])
  })
  it('se ofrece de entrada en una lista; en un disco o temas sueltos, aparte; nunca en lo que mandó PAILA ni con un tema solo', () => {
    expect(ofrecePlaylist({ name: 'Fiesta' }, 12)).toBe('principal')
    expect(ofrecePlaylist({ name: 'Signos', disco: { artista: 'Soda Stereo', titulo: 'Signos' } as never }, 8)).toBe('aparte')
    expect(ofrecePlaylist({ name: 'Temas sueltos 30-12-2026' }, 3)).toBe('aparte')
    expect(ofrecePlaylist({ name: 'PAILA - lo que falta' }, 30)).toBeNull()
    expect(ofrecePlaylist({ name: 'Fiesta' }, 1)).toBeNull()
  })
  it('viaja la lista entera y en orden: lo que falta va sin archivo, y lo elegido a mano se marca', () => {
    const lista = { name: 'Fiesta', source: '', skipped: [], tracks: ['Uno', 'Dos', 'Tres', 'Cuatro'].map((title) => ({ artist: 'A', title, album: null, duration: 200 })) }
    const e = { id: 'h', tandaId: 't', lista: 'Fiesta', llegaron: [{ artist: 'A', title: 'Tres', path: 'c.mp3', elegido: true }, { artist: 'A', title: 'Uno', path: 'a.mp3' }], paraEscuchar: [{ artist: 'A', title: 'Cuatro', path: 'd.mp3' }], faltan: [{ artist: 'A', title: 'Dos', estado: 'noEncontrado', detalle: null }] }
    expect(temasPedidos(comoQuedo(lista, [{ id: 't', list: lista, estado: 'terminada', reintento: false } as never], [e as never])).map((t) => [t.title, t.path, !!t.elegido, !!t.escuchar])).toEqual([['Uno', 'a.mp3', false, false], ['Dos', null, false, false], ['Tres', 'c.mp3', true, false], ['Cuatro', 'd.mp3', false, true]])
  })
})

describe('armarla', () => {
  it('entra lo tuyo; lo de la Bandeja se muestra antes y entra a su lugar al pasarlo; lo que falta queda anotado', async () => {
    tuyo('Bahia.mp3', 'Sombra Citrica', 'Bahia'); tuyo('Norte.mp3', 'Kilometro Cero', 'Hacia el norte')
    const brasas = bajado('Vela Rota - Brasas.mp3')
    const p = pedido([tema('Vela Rota', 'Brasas', brasas), tema('Sombra Citrica', 'Bahia'), tema('Los Faroles', 'Volver a casa'), tema('Kilometro Cero', 'Hacia el norte')])
    const v = plan(p, [brasas])
    expect(v.temas.map((t) => t.donde)).toEqual(['bandeja', 'musica', 'falta', 'musica'])
    expect(v.pasar.items.map((x) => x.rel)).toEqual(['Recibidos/Vela Rota - Brasas.mp3'])
    expect(v.existe).toBeNull()

    const d = armarPlaylist(lib.db, req, v)
    expect(fs.existsSync(brasas)).toBe(true) // armarla no mueve nada
    expect(enPlaylist(d.playlistId!)).toEqual(['Bahia', 'Hacia el norte'])
    expect(lib.db.prepare('SELECT title, status FROM wanted ORDER BY title').all().map((x) => ({ ...x }))).toEqual([{ title: 'Brasas', status: 'llego' }, { title: 'Volver a casa', status: 'pendiente' }])

    expect((await add.apply(v.pasar, [brasas])).added).toBe(1)
    expect(plan(p).temas[0].donde).toBe('sumando') // ya se movió y PAILA todavía no lo leyó
    tuyo('Recibidos/Vela Rota - Brasas.mp3', 'Vela Rota', 'Brasas')
    expect(req.sync()).toBe(1)
    expect(enPlaylist(d.playlistId!)).toEqual(['Brasas', 'Bahia', 'Hacia el norte'])
    expect(plan(p).temas.map((t) => t.donde)).toEqual(['musica', 'musica', 'falta', 'musica'])
  })

  it('pedirla dos veces no hace dos: completa la que está', () => {
    tuyo('Bahia.mp3', 'Sombra Citrica', 'Bahia')
    const p = pedido([tema('Sombra Citrica', 'Bahia'), tema('Los Faroles', 'Volver a casa')])
    const a = armarPlaylist(lib.db, req, plan(p))
    tuyo('Volver.mp3', 'Los Faroles', 'Volver a casa')
    const v = plan(p)
    expect(v.existe?.id).toBe(a.id)
    const b = armarPlaylist(lib.db, req, v)
    expect([b.id, b.playlistId]).toEqual([a.id, a.playlistId])
    expect(enPlaylist(b.playlistId!)).toEqual(['Bahia', 'Volver a casa'])
    expect(pls.tree().filter((x) => x.name.startsWith('Fiesta'))).toHaveLength(1)
  })

  it('lo elegido a mano entra aunque sus tags digan otra versión; lo que NAPIA trajo sin que lo eligieras, no', async () => {
    const vivo = bajado('Los Faroles - Volver a casa (en vivo).mp3'), otro = bajado('Otro.mp3')
    const p = pedido([tema('Los Faroles', 'Volver a casa', vivo, { elegido: true }), tema('Laura Branigan', 'Self Control', otro)])
    const v = plan(p, [vivo, otro]), d = armarPlaylist(lib.db, req, v)
    await add.apply(v.pasar, [vivo, otro])
    const [a, b] = v.pasar.items.map((x) => x.rel) // llegaron juntos: van a Recibidos/Fiesta
    tuyo(a, 'Los Faroles', 'Volver a casa (en vivo)'); tuyo(b, 'Laura Branigan', 'Spanish Eddie')
    expect(req.sync()).toBe(1)
    expect(enPlaylist(d.playlistId!)).toEqual(['Volver a casa (en vivo)'])
  })

  it('lo recién bajado que la Bandeja no revisó se dice, y también si la Bandeja no mira esa carpeta', () => {
    const f = bajado('A - Uno.mp3'), p = pedido([tema('A', 'Uno', f), tema('B', 'Dos')])
    expect(plan(p)).toMatchObject({ sinBandeja: false, temas: [{ donde: 'mirando' }, { donde: 'falta' }] })
    expect(plan(p, [], null).sinBandeja).toBe(true)
    // se puede armar igual: entra cuando lo pases
    armarPlaylist(lib.db, req, plan(p))
    expect(lib.db.prepare("SELECT arrived_path AS p FROM wanted WHERE title = 'Uno'").get()).toEqual({ p: f })
  })

  it('si ya tenías uno y llegó otra copia, entra la tuya y la copia queda en la Bandeja', () => {
    tuyo('Uno.mp3', 'A', 'Uno')
    const f = bajado('A - Uno.mp3'), v = plan(pedido([tema('A', 'Uno', f), tema('B', 'Dos')]), [f])
    expect(v.temas[0]).toMatchObject({ donde: 'musica', otraCopia: true })
    expect(v.pasar.items).toEqual([])
  })

  it('lo que la Bandeja reconoció como uno tuyo, con otro nombre: entra el tuyo y la copia no se mueve', () => {
    const id = tuyo('Mio.mp3', 'Otro Nombre', 'Distinto'), p = () => pedido([tema('A', 'Uno', f), tema('B', 'Dos')]), f = bajado('A - Uno.mp3')
    for (const r of [{ yaTenes: { fileId: id, rel: 'Mio.mp3', title: 'Distinto' } }, { decision: 'no-sirve' as const, match: deUnoTuyo(id, 'Mio.mp3') }]) {
      const v = plan(p(), [revisado(f, r)])
      expect(v.temas[0]).toMatchObject({ donde: 'musica', otraCopia: true, mejor: false, item: { file: { id } } })
      expect(v.pasar.items).toEqual([])
    }
    const d = armarPlaylist(lib.db, req, plan(p(), [revisado(f, { decision: 'no-sirve', match: deUnoTuyo(id, 'Mio.mp3') })]))
    expect(enPlaylist(d.playlistId!)).toEqual(['Distinto'])
    expect(fs.existsSync(f)).toBe(true)
  })
  it('si llegó una mejor, o no se sabe si es el mismo, se dice y se decide en la Bandeja: nada viene tildado', () => {
    const id = tuyo('Mio.mp3', 'A', 'Uno'), f = bajado('A - Uno.mp3'), g = bajado('B - Dos.mp3'), h = bajado('C - Tres.mp3')
    const v = plan(pedido([tema('A', 'Uno', f), tema('B', 'Dos', g), tema('C', 'Tres', h)]), [revisado(f, { decision: 'reemplazar', match: deUnoTuyo(id, 'Mio.mp3') }), revisado(g, { decision: 'mirar', match: deUnoTuyo(id, 'Mio.mp3', 'dudoso') }), revisado(h, { decision: 'error' })])
    expect(v.temas.map((t) => [t.donde, t.mejor, t.tilda])).toEqual([['musica', true, false], ['decidir', false, false], ['decidir', false, false]])
    expect(v.pasar.items).toEqual([])
  })
  it('si para la lista se parece a uno tuyo, no viene tildado y dice a cuál; lo nuevo, sí', () => {
    tuyo('Mio.mp3', 'Vela Rota', 'Brasas del sur')
    const f = bajado('x.mp3'), g = bajado('y.mp3'), p = pedido([tema('Vela Rota', 'Brasas del sur', f, { duration: 206 }), tema('B', 'Dos', g)])
    const items = req.match(entradasDe(lib.db, p, raiz)); items[0] = { ...items[0], kind: 'probable', state: 'revisar' }
    const rs = [revisado(f), revisado(g)], v = planDePlaylist(p, items, { db: lib.db, raiz, resultados: rs, archivos: (ids) => req.files(ids), lista: (r) => req.detail(r)?.items ?? [], bandeja: path.join(dir, 'Bandeja'), pasar: (solo) => add.plan(rs, path.join(dir, 'Bandeja'), solo) })
    expect(v.temas.map((t) => [t.donde, t.tilda])).toEqual([['bandeja', false], ['bandeja', true]])
    expect(v.pasar.items.map((x) => x.tuyo?.title ?? null)).toEqual(['Brasas del sur', null])
  })
  it('dos versiones y dos iguales en la misma lista: cada renglón entra con su archivo, y el que falta sigue faltando', async () => {
    const [f1, f2, f3, f4] = ['A - Uno.mp3', 'A - Uno (Radio Edit).mp3', 'C - Tres.mp3', 'C - Tres (2).mp3'].map(bajado)
    const v = plan(pedido([tema('B', 'Cero'), tema('A', 'Uno', f1), tema('A', 'Uno (Radio Edit)', f2), tema('A', 'Uno (Remix)'), tema('C', 'Tres', f3), tema('C', 'Tres', f4, { duration: 260 })]), [f1, f2, f3, f4])
    const d = await pasarTodo(v, { 'A - Uno.mp3': ['A', 'Uno'], 'A - Uno (Radio Edit).mp3': ['A', 'Uno (Radio Edit)'], 'C - Tres.mp3': ['C', 'Tres'], 'C - Tres (2).mp3': ['C', 'Tres'] })
    expect(renglones(d)).toEqual([['Cero', null], ['Uno', 'A - Uno.mp3'], ['Uno (Radio Edit)', 'A - Uno (Radio Edit).mp3'], ['Uno (Remix)', null], ['Tres', 'C - Tres.mp3'], ['Tres', 'C - Tres (2).mp3']])
    expect(enPlaylist(d.playlistId!)).toEqual(['Uno', 'Uno (Radio Edit)', 'Tres', 'Tres'])
    expect(lib.db.prepare("SELECT title FROM wanted WHERE status = 'pendiente' ORDER BY title").all().map((x) => (x as { title: string }).title)).toEqual(['Cero', 'Uno (Remix)'])
  })
  it('el mismo tema dos veces en la lista, con un solo archivo: los dos renglones lo tienen', async () => {
    const f = bajado('A - Uno.mp3'), g = bajado('B - Dos.mp3')
    const d = await pasarTodo(plan(pedido([tema('A', 'Uno', f), tema('B', 'Dos', g), tema('A', 'Uno', f)]), [f, g]), { 'A - Uno.mp3': ['A', 'Uno'], 'B - Dos.mp3': ['B', 'Dos'] })
    expect(renglones(d)).toEqual([['Uno', 'A - Uno.mp3'], ['Dos', 'B - Dos.mp3'], ['Uno', 'A - Uno.mp3']])
    expect(enPlaylist(d.playlistId!)).toEqual(['Uno', 'Dos'])
  })
  it('un tema que estaba, se borró y volvió a llegar entra en su lugar, no el de la papelera', async () => {
    const id = tuyo('U.mp3', 'A', 'Uno'); tuyo('D.mp3', 'B', 'Dos')
    armarPlaylist(lib.db, req, plan(pedido([tema('A', 'Uno'), tema('B', 'Dos')])))
    lib.db.prepare("UPDATE files SET trashed_at = 'x' WHERE id = ?").run(id)
    const f = bajado('A - Uno.mp3'), v = plan(pedido([tema('A', 'Uno', f), tema('B', 'Dos')]), [f])
    expect(v.temas.map((t) => t.donde)).toEqual(['bandeja', 'musica'])
    const d = await pasarTodo(v, { 'A - Uno.mp3': ['A', 'Uno'] })
    expect(renglones(d)).toEqual([['Uno', 'A - Uno.mp3'], ['Dos', 'D.mp3']])
    expect(pls.trackIds(d.playlistId!).filter((x) => x !== id)).toHaveLength(2)
    expect(enPlaylist(d.playlistId!).filter((_, i) => pls.trackIds(d.playlistId!)[i] !== id)).toEqual(['Uno', 'Dos'])
  })
  it('la lista otra vez, con el título escrito apenas distinto: es el mismo renglón', async () => {
    const a = armarPlaylist(lib.db, req, plan(pedido([tema('A', 'Uno'), tema('B', 'Dos')])))
    const f = bajado('A - Uno.mp3'), d = await pasarTodo(plan(pedido([tema('a', 'Uno (Remastered)', f), tema('B', 'Dos')]), [f]), { 'A - Uno.mp3': ['A', 'Uno'] })
    expect([d.id, ...renglones(d)]).toEqual([a.id, ['Uno', 'A - Uno.mp3'], ['Dos', null]])
  })
  it('si en la lista que ya está confirmaste uno tuyo, entra ese y lo que llegó no se mueve', () => {
    tuyo('X.mp3', 'Otro', 'Nada que ver')
    const d = armarPlaylist(lib.db, req, plan(pedido([tema('A', 'Uno'), tema('B', 'Dos')]))), x = d.items[0].id
    lib.db.prepare("UPDATE request_items SET file_id = (SELECT id FROM files WHERE rel_path = 'X.mp3'), kind = 'probable', decision = 'si' WHERE id = ?").run(x)
    const f = bajado('A - Uno.mp3'), v = plan(pedido([tema('A', 'Uno', f), tema('B', 'Dos')]), [f])
    expect(v.temas[0]).toMatchObject({ donde: 'musica', otraCopia: true, item: { file: { rel: 'X.mp3' } } })
    expect(v.pasar.items).toEqual([])
  })
  it('si los datos del archivo dicen otro tema, se dice y no viene tildado; si lo tildás, entra', async () => {
    const f = bajado('Laura Branigan - Self Control.mp3'), v = plan(pedido([tema('Laura Branigan', 'Self Control', f), tema('B', 'Dos')]), [revisado(f, { artist: 'Laura Branigan', title: 'Spanish Eddie' })])
    expect(v.temas[0]).toMatchObject({ donde: 'bandeja', tilda: false, dice: 'Spanish Eddie' })
    const d = await pasarTodo(v, { [path.basename(f)]: ['Laura Branigan', 'Spanish Eddie'] })
    expect(enPlaylist(d.playlistId!)).toEqual(['Spanish Eddie'])
  })
  it('si se deshizo el paso, el tema vuelve a figurar en la Bandeja', async () => {
    const f = bajado('A - Uno.mp3'), p = pedido([tema('A', 'Uno', f), tema('B', 'Dos')]), v = plan(p, [f])
    const r = await add.apply(v.pasar, [f])
    await add.undo(r.batch)
    expect(plan(p, [f]).temas[0].donde).toBe('bandeja')
  })

  it('si ya tenés una tuya con ese nombre, se dice antes cómo se va a llamar; la tuya no se toca', () => {
    tuyo('U.mp3', 'A', 'Uno'); const mia = pls.create('fiesta'); pls.create('Fiesta (2)')
    const v = plan(pedido([tema('A', 'Uno'), tema('B', 'Dos')]))
    expect(v).toMatchObject({ existe: null, sera: 'Fiesta (3)' })
    const d = armarPlaylist(lib.db, req, v)
    expect([d.playlistName, pls.trackIds(mia)]).toEqual(['Fiesta (3)', []])
    // la segunda vez completa esa, y la nombra como se llama
    expect(plan(pedido([tema('A', 'Uno'), tema('B', 'Dos')]))).toMatchObject({ existe: { id: d.id }, sera: 'Fiesta (3)' })
    expect(plan(pedido([tema('A', 'Uno')], 'Otra')).sera).toBe('Otra')
  })
  it('el mismo tema dos veces en la lista se cuenta una vez al pasarlo', () => {
    const f = bajado('A - Uno.mp3'), g = bajado('B - Dos.mp3'), v = plan(pedido([tema('A', 'Uno', f), tema('B', 'Dos', g), tema('A', 'Uno', f)]), [f, g])
    expect(archivosQuePasan(v, () => true)).toEqual([f, g])
    expect(v.pasar.items).toHaveLength(2)
    expect(archivosQuePasan(v, (t) => t.item.title === 'Dos')).toEqual([g])
  })
  it('si en un momento no se puede leer lo que pidió NAPIA, vale lo último que se leyó', () => {
    const p = pedido([tema('A', 'Uno')]); let hay: PedidoPlaylist[] | null = null
    const leer = conMemoria(() => hay)
    expect(leer()).toEqual([])
    hay = [p]; expect(leer()).toEqual([p])
    hay = null; expect(leer()).toEqual([p])
    hay = []; expect(leer()).toEqual([])
  })
  it('si se pasó, se borró y llegó otra vez, se ofrece de nuevo; si se borró y no volvió, falta', async () => {
    const f = bajado('A - Uno.mp3'), p = pedido([tema('A', 'Uno', f), tema('B', 'Dos')]), v = plan(p, [f])
    await add.apply(v.pasar, [f])
    const rel = v.pasar.items[0].rel, id = tuyo(rel, 'A', 'Uno'), destino = path.join(M(), ...rel.split('/'))
    expect(plan(p).temas[0].donde).toBe('musica')
    lib.db.prepare("UPDATE files SET trashed_at = 'x' WHERE id = ?").run(id); fs.rmSync(destino)
    expect(plan(p).temas[0].donde).toBe('falta')
    bajado('A - Uno.mp3')
    const w = plan(p, [f])
    expect(w.temas[0]).toMatchObject({ donde: 'bandeja', tilda: true })
    expect(w.pasar.items).toHaveLength(1)
    // pasado otra vez al mismo lugar: PAILA todavía no lo leyó, aunque la fila de antes siga en la papelera
    await add.apply(w.pasar, [f])
    expect(plan(p).temas[0].donde).toBe('sumando')
    // y si alguien lo sacó de ahí antes de que PAILA lo lea, no lo «está sumando» para siempre
    fs.rmSync(destino)
    expect(plan(p).temas[0].donde).toBe('falta')
  })
  it('mientras espera, no compara de nuevo con toda la música si nada cambió', async () => {
    let veces = 0, hora = 0
    const mirar = compararSiCambio(lib.db, async (e) => { veces++; return req.match(e) }, () => hora), e = entradasDe(lib.db, pedido([tema('A', 'Uno'), tema('B', 'Dos')]), raiz)
    expect((await mirar(e)).map((i) => i.state)).toEqual(['falta', 'falta'])
    await mirar(e); await mirar(e)
    expect(veces).toBe(1)
    lib.db.prepare("INSERT INTO settings (key, value) VALUES ('x', '1')").run(); await mirar(e) // cambió la base, no la música
    expect(veces).toBe(1)
    tuyo('U.mp3', 'A', 'Uno')
    expect((await mirar(e)).map((i) => i.state)).toEqual(['tenes', 'falta'])
    await mirar(entradasDe(lib.db, pedido([tema('A', 'Uno')]), raiz)) // otra lista
    expect(veces).toBe(3)
    hora = 61_000; lib.db.prepare("UPDATE settings SET value = '2' WHERE key = 'x'").run(); await mirar(e)
    expect(veces).toBe(4)
  })

  it('2.000 temas, sin trabarse', () => {
    const p = pedido(Array.from({ length: 2000 }, (_, i) => tema(`Artista ${i}`, `Tema ${i}`)))
    const v = plan(p), antes = performance.now(), d = armarPlaylist(lib.db, req, v)
    expect(performance.now() - antes).toBeLessThan(6000) // eran 13 s: cada tema leía a todos los que faltan (faltan-por-nombre.ts)
    expect(d.counts.falta).toBe(2000)
  }, 60_000)
})
