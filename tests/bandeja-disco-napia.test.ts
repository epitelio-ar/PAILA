// El autor bajó con NAPIA «Almafuerte - Toro y Pampa» (14/12, 1.1.1): la Bandeja lo trató como 9 problemas «Sin pareja», un tema
// quedó emparejado con un audio de WhatsApp de 10 s, el disco terminó separado al pasar a la Música y Ordenar, dos textos se tocaban
// sin que pasara nada y cuatro pedidos trababan la ventana. Un test por arreglo, sin reloj (docs/pruebas/2026-12-14-bandeja-disco-napia.md).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { tipoPorHuella } from '@paila/core/printmatch'
import { FRAMES_PER_SECOND, type Alignment } from '@paila/core/soundmatch'
import { InboxAdd, RECEIVED_DIR, carpetasJuntas } from '@paila/core/inboxadd'
import { discoJunto } from '@paila/core/organizer-disco-junto'
import type { TagRow } from '@paila/core/organizer'
import { AlbumCheck } from '@paila/core/albumrun'
import { AlbumSources } from '@paila/core/albumsources'
import { Wanted } from '@paila/core/wanted'
import { planBackup } from '@paila/core/ops/backup'
import { carpetaDeLista } from '@paila/core/carpeta-lista'
import type { InboxResult } from '@paila/shared/types'
import { faltanComparar, repartir } from '../apps/paila/ui/src/bandejaDiscos'

let dir = '', db: Db | null = null
afterEach(() => { vi.restoreAllMocks(); db?.close(); db = null; if (dir) fs.rmSync(dir, { recursive: true, force: true }); dir = '' })
const tmp = () => (dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-disco-napia-')))
const leer = (f: string) => fs.readFileSync(f, 'utf8')

/** Una base con la Música en `<dir>/M` y temas (rel, disco). */
function base(temas: [string, string | null][] = []) {
  const d = openDb(path.join(dir, 'paila.db'))
  db = d
  d.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', ?)").run(dir)
  d.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
  const ins = d.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, artist, title, album, duration) VALUES (1, ?, 1000, 1, 'musica', 'mp3', 'Soda Stereo', ?, ?, 200)")
  for (const [rel, album] of temas) ins.run(rel, path.posix.basename(rel, '.mp3'), album)
  return d
}

const nuevo = (p: string, decision: InboxResult['decision'] = 'sin-pareja'): InboxResult => ({
  path: p, name: path.win32.basename(p), ext: 'flac', size: 1, kbps: 1000, duration: 200, codec: 'flac', artist: 'Almafuerte', title: path.win32.basename(p, '.flac'),
  match: null, missing: null, check: null, decision, why: '', libStamp: null, checkedAt: '',
} as InboxResult)

describe('la huella no empareja un audio de 10 s con un tema de 3 minutos', () => {
  // lo que dio «La Máquina de Picar Carne» contra «WhatsApp Audio …mp3» (10,5 s, pedido en Mejorar calidad): 0 s en común
  const al = (o: Partial<Alignment> = {}): Alignment => ({ offset: 0, sim: 0.72, overlap: 80, matched: 0, background: 0.6, contrast: 0.12, ...o })
  const s = (x: number) => Math.round(x * FRAMES_PER_SECOND)

  it('menos de 10 s de huella del lado de la biblioteca: nada', () => {
    expect(tipoPorHuella(al(), 201.8, 10.5, s(201.8), s(10.5))).toBeNull()
  })
  it('sin segundos en común y uno dura menos de la mitad que el otro: nada', () => {
    expect(tipoPorHuella(al(), 201.8, 60, s(201.8), s(60))).toBeNull()
  })
  it('lo dudoso de verdad sigue siendo dudoso: duraciones parecidas con contraste, o segundos en común', () => {
    expect(tipoPorHuella(al(), 201.8, 195, s(201.8), s(195))).toBe('dudoso')
    expect(tipoPorHuella(al({ matched: s(6), contrast: 0 }), 201.8, 60, s(201.8), s(60))).toBe('dudoso')
  })
})

describe('un disco que llegó junto a la Bandeja pasa junto a la Música', () => {
  it('lo de una carpeta de adentro con dos temas o más va a Recibidos/<carpeta>; lo suelto, suelto como siempre', () => {
    tmp()
    const bandeja = path.join(dir, 'NAPIA'), disco = path.join(bandeja, 'Almafuerte - Toro y Pampa'), sola = path.join(bandeja, 'Temas sueltos 10-12-2026')
    const archivos = [path.join(disco, 'Almafuerte - Debes Saberlo.flac'), path.join(disco, 'Almafuerte - Por Ser Yo.flac'), path.join(sola, 'Uno.flac'), path.join(bandeja, 'Suelto.flac')]
    for (const f of archivos) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'x') }
    expect([...carpetasJuntas(archivos, bandeja).entries()]).toEqual([[disco, 'Almafuerte - Toro y Pampa']])
    fs.mkdirSync(path.join(dir, 'M'), { recursive: true })
    const add = new InboxAdd(base(), { rootPath: () => path.join(dir, 'M') })
    const plan = add.plan(archivos.map((f) => nuevo(f)), bandeja)
    expect(plan.items.map((x) => x.rel).sort()).toEqual([
      `${RECEIVED_DIR}/Almafuerte - Toro y Pampa/Almafuerte - Debes Saberlo.flac`, `${RECEIVED_DIR}/Almafuerte - Toro y Pampa/Almafuerte - Por Ser Yo.flac`,
      `${RECEIVED_DIR}/Suelto.flac`, `${RECEIVED_DIR}/Uno.flac`,
    ])
    // sin saber cuál es la Bandeja, como antes: todo suelto
    expect(add.plan(archivos.map((f) => nuevo(f))).items.every((x) => path.posix.dirname(x.rel) === RECEIVED_DIR)).toBe(true)
  })

  it('un disco no se parte (el autor, 18/12): con lo nuevo vienen los otros temas de su carpeta, y lo que llega después va con su disco', () => {
    tmp()
    const bandeja = path.join(dir, 'NAPIA'), disco = path.join(bandeja, 'Los Gatos - Los Gatos')
    const f = (n: string) => path.join(disco, n)
    for (const n of ['1.flac', '2.flac', '3.flac']) { fs.mkdirSync(disco, { recursive: true }); fs.writeFileSync(f(n), 'x') }
    fs.mkdirSync(path.join(dir, 'M'), { recursive: true })
    const add = new InboxAdd(base(), { rootPath: () => path.join(dir, 'M') })
    // uno solo es nuevo: antes pasaba suelto a Recibidos y los otros dos quedaban en la Bandeja
    const rs = [nuevo(f('1.flac')), nuevo(f('2.flac'), 'mirar'), nuevo(f('3.flac'), 'no-sirve')]
    const plan = add.plan(rs, bandeja)
    expect(plan.items.map((x) => [x.name, x.decision, x.disco])).toEqual([['1.flac', 'sin-pareja', 'Los Gatos - Los Gatos'], ['2.flac', 'mirar', 'Los Gatos - Los Gatos'], ['3.flac', 'no-sirve', 'Los Gatos - Los Gatos']])
    // elegido a mano, va aunque no sea nuevo
    expect(add.plan(rs, bandeja, [f('3.flac')]).items.map((x) => x.rel)).toEqual([`${RECEIVED_DIR}/Los Gatos - Los Gatos/3.flac`])
    // si la carpeta del disco ya está en Recibidos (una parte pasó antes), el que llega solo va con el resto
    fs.mkdirSync(path.join(dir, 'M', RECEIVED_DIR, 'Los Gatos - Los Gatos'), { recursive: true })
    expect(add.plan([nuevo(f('1.flac'))], bandeja).items.map((x) => x.rel)).toEqual([`${RECEIVED_DIR}/Los Gatos - Los Gatos/1.flac`])
  })

  it('al aplicar, arma la carpeta del disco adentro de Recibidos', async () => {
    tmp()
    const disco = path.join(dir, 'NAPIA', 'Disco')
    const archivos = [path.join(disco, 'a.flac'), path.join(disco, 'b.flac')]
    for (const f of archivos) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'x') }
    fs.mkdirSync(path.join(dir, 'M'), { recursive: true })
    const add = new InboxAdd(base(), { rootPath: () => path.join(dir, 'M') })
    const plan = add.plan(archivos.map((f) => nuevo(f)), path.join(dir, 'NAPIA'))
    const r = await add.apply(plan, archivos)
    expect(r.added).toBe(2)
    expect(fs.readdirSync(path.join(dir, 'M', RECEIVED_DIR, 'Disco')).sort()).toEqual(['a.flac', 'b.flac'])
    // después del escaneo, la playlist de lo que pasó (el autor, 18/12): los temas de la tanda, en orden
    const ins = db!.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext) VALUES (1, ?, 1, 1, 'musica', 'flac')")
    const ids = plan.items.map((x) => Number(ins.run(x.rel).lastInsertRowid))
    const puestas: [string, number[]][] = []
    const listas = { ponerEn: (nombre: string, x: number[]) => puestas.push([nombre, x]) }
    expect(add.listaDeTanda(r.batch, '  ', listas)).toBe(false)
    expect(add.listaDeTanda(r.batch, 'Disco', listas)).toBe(true)
    expect(puestas).toEqual([['Disco', ids]])
    expect(leer('apps/paila/electron/ipc/inbox-pasar.ts')).toMatch(/pedirEscaneo\(lista\?\.trim\(\) \? \{ tanda: r\.batch, lista \} : undefined, r\.folder\)/)
  })
})

describe('Ordenar no separa un disco que llegó junto', () => {
  const fila = (id: number, rel: string, album: string | null): TagRow => ({ id, rootId: 1, rel, ext: 'flac', kind: 'musica', artist: 'Almafuerte', albumArtist: 'Almafuerte', title: path.posix.basename(rel, '.flac'), album, track: null, year: null, genre: null })
  const toro = (i: number) => fila(i, `Recibidos/Almafuerte - Toro y Pampa/T${i}.flac`, 'Toro y Pampa')

  it('el tema que trae de tag otro disco (que no tiene más temas) va a la carpeta del disco con el que llegó', () => {
    const porSerYo = fila(9, 'Recibidos/Almafuerte - Toro y Pampa/Por Ser Yo.flac', 'Piedra Libre')
    const sinDisco = fila(10, 'Recibidos/Almafuerte - Toro y Pampa/Sin disco.flac', null)
    const rows = [toro(1), toro(2), toro(3), toro(4), porSerYo, sinDisco]
    discoJunto(rows)
    expect(porSerYo.album).toBe('Toro y Pampa')
    expect(sinDisco.album).toBe('Toro y Pampa')
  })
  it('si su disco tiene otros temas en la biblioteca, o es de otro artista, o la carpeta no es casi toda un disco: no se toca', () => {
    const conSuDisco = fila(9, 'Recibidos/Almafuerte - Toro y Pampa/Sé Vos.flac', 'Almafuerte')
    const otroDelMismoDisco = fila(20, 'Biblioteca/Almafuerte/Almafuerte/Triunfo.flac', 'Almafuerte')
    const otroArtista = { ...fila(10, 'Recibidos/Almafuerte - Toro y Pampa/Otro.flac', 'Suelto'), artist: 'Rata Blanca', albumArtist: 'Rata Blanca' }
    const rows = [toro(1), toro(2), toro(3), toro(4), toro(5), toro(6), conSuDisco, otroDelMismoDisco, otroArtista]
    discoJunto(rows)
    expect([conSuDisco.album, otroArtista.album]).toEqual(['Almafuerte', 'Suelto'])
    const mezcla = [toro(1), toro(2), toro(3), fila(7, 'Recibidos/Almafuerte - Toro y Pampa/x.flac', 'A'), fila(8, 'Recibidos/Almafuerte - Toro y Pampa/y.flac', 'B'), fila(11, 'Recibidos/Almafuerte - Toro y Pampa/z.flac', null)]
    discoJunto(mezcla)
    expect(mezcla.slice(3).map((r) => r.album)).toEqual(['A', 'B', null]) // 3 de 6: la carpeta no es casi toda un disco
  })
})

describe('la Bandeja: lo nuevo por disco y lo que falta comparar aparte', () => {
  const B = 'C:\\Users\\x\\Music\\NAPIA', D = `${B}\\Almafuerte - Toro y Pampa`
  it('una carpeta con dos o más y algo nuevo va como un disco, con todos sus temas (también los que no son nuevos); lo suelto, en su sección', () => {
    const rs = [nuevo(`${D}\\a.flac`), nuevo(`${D}\\b.flac`, 'falta'), { ...nuevo(`${D}\\c.flac`), decision: 'no-sirve' as const }, nuevo(`${B}\\suelto.flac`)]
    const { discos, sueltos } = repartir(rs, B, [`${D}\\d.flac`, `${B}\\otro.flac`])
    expect(discos.map((d) => [d.nombre, d.temas.length, d.nuevos.length, d.otros.length, d.porRevisar])).toEqual([['Almafuerte - Toro y Pampa', 3, 2, 1, 1]])
    expect(sueltos.map((r) => r.name)).toEqual(['suelto.flac'])
    // una carpeta donde nada es nuevo no es un disco nuevo: sus temas siguen en sus secciones
    const viejos = repartir([{ ...nuevo(`${D}\\a.flac`), decision: 'mirar' as const }, { ...nuevo(`${D}\\b.flac`), decision: 'no-sirve' as const }], B)
    expect([viejos.discos.length, viejos.sueltos.length, viejos.mismo.length, viejos.yaEstan.length]).toEqual([0, 0, 1, 1])
  })
  it('lo que falta comparar es lo de la cola que todavía no tiene resultado (y de la carpeta pedida, si hay)', () => {
    const rs = [nuevo(`${D}\\a.flac`)]
    expect(faltanComparar([`${D}\\a.flac`, `${D}\\b.flac`, `${B}\\c.flac`], rs)).toEqual([`${D}\\b.flac`, `${B}\\c.flac`])
    expect(faltanComparar([`${D}\\b.flac`, `${B}\\e.flac`], [], D)).toEqual([`${D}\\b.flac`])
  })
  it('la pantalla usa el grupo, deja ver lo que falta comparar y el motivo con pareja lleva al tema emparejado', () => {
    const ui = leer('apps/paila/ui/src/Inbox.tsx')
    expect(ui).toMatch(/repartir\(shown, st\?\.folder/)
    expect(ui).toMatch(/faltanComparar\(st\?\.porRevisar/)
    // el porqué está en el «⋯» de cada tema, con «Ver la ficha del tuyo» al lado
    expect(leer('apps/paila/ui/src/BandejaFilas.tsx')).toMatch(/className="bj-porque muted small">\{porque\}[\s\S]*op\(T\.verTuyo, \(\) => abrirFicha\(m\.fileId\)\)/)
    expect(leer('apps/paila/electron/ipc/inbox.ts')).toMatch(/porRevisar: watcher\.porRevisar\(\)\.filter\(\(p\) => \{ try \{ return !inbox\.ignored\(p\)/) // lo ignorado no llega a la pantalla
    expect(leer('apps/paila/electron/ipc/inbox-pasar.ts')).toMatch(/rs = d\.resultados\(\)\s+return conTuyoAlLado\(c\.inboxAdd\.plan\(rs, d\.carpeta\(\), solo\), rs\)/) // los mismos resultados que cuenta el botón
  })
})

describe('«NAPIA terminó…» lleva a lo que llegó', () => {
  it('la carpeta de la lista, si está; si no, null (toda la Bandeja)', () => {
    tmp()
    fs.mkdirSync(path.join(dir, 'Almafuerte - Toro y Pampa'))
    expect(carpetaDeLista(dir, 'Almafuerte - Toro y Pampa')).toBe(path.join(dir, 'Almafuerte - Toro y Pampa'))
    expect(carpetaDeLista(dir, 'No está')).toBeNull()
    expect(carpetaDeLista(null, 'x')).toBeNull()
    expect(leer('apps/paila/ui/src/NapiaBanda.tsx')).toMatch(/new CustomEvent\('paila:ir-bandeja', \{ detail: donde === 'musica' \? '\?' : fin\.carpeta \?\? '' \}\)/) // a Tu música, si llegó ahí sin Bandeja (tests/llegada-avisos.test.tsx)
    expect(leer('apps/paila/ui/src/App.tsx')).toMatch(/window\.addEventListener\('paila:ir-bandeja', irDe\)/)
  })
})

describe('cuatro pedidos que trababan la ventana', () => {
  const sinRed = (async () => ({ ok: false, status: 404, json: async () => ({}) })) as never
  it('albums:toWanted arma el informe solo de los discos elegidos (no el de toda la Música)', () => {
    tmp()
    const d = base([['Soda Stereo/Signos/Signos.mp3', 'Signos'], ['Soda Stereo/Signos/Persiana americana.mp3', 'Signos'], ['Soda Stereo/Signos/Final caja negra.mp3', 'Signos'],
      ['Soda Stereo/Doble Vida/En la ciudad de la furia.mp3', 'Doble Vida'], ['Soda Stereo/Doble Vida/Picnic.mp3', 'Doble Vida'], ['Soda Stereo/Doble Vida/Lección de vuelo.mp3', 'Doble Vida']])
    const albums = new AlbumCheck(d, new AlbumSources(d, { ua: 't', fetchFn: sinRed, gapMs: 0 }))
    const todos = albums.report().reports
    expect(todos.length).toBe(2)
    const report = vi.spyOn(albums, 'report')
    expect(albums.reportDe([todos[0].key])).toEqual([todos[0]])
    albums.toWanted(new Wanted(d), [todos[0].key])
    expect(report).not.toHaveBeenCalled()
    const ipc = leer('apps/paila/electron/ipc/albums.ts')
    expect(ipc).toMatch(/guardarPorMarcaLuego\(c\.lib\.db, \(\) => check\(\)\.reportLuego\(breather\(30\)\)[\s\S]*const informe = async \(\) => \{ const s = await segunInternet\(\)[\s\S]*pedido\('albums:report', informe\)/)
  })
  it('want:list espera los nombres oficiales en el hilo antes de armar la lista', () => {
    expect(leer('apps/paila/electron/ipc/inbox.ts')).toMatch(/pedido\('want:list', async \(_e[^)]*\) => \{\s*await wanted\.official\?\.alDia\?\.\(\)/)
  })
  it('respaldos:plan lee los metadatos de una muestra (64), no de cada archivo de la tanda', () => {
    tmp()
    const M = path.join(dir, 'M')
    fs.mkdirSync(M, { recursive: true })
    const items = Array.from({ length: 300 }, (_, i) => { fs.writeFileSync(path.join(M, `t${i}.mp3`), 'ID3'); return { rootId: 1, rel: `t${i}.mp3` } })
    const d = base()
    const abiertos = vi.spyOn(fs, 'openSync')
    const p = planBackup(d, items, { rootPath: () => M })
    expect(p.files).toBe(300)
    expect(abiertos.mock.calls.length).toBeLessThanOrEqual(64)
  })
})

describe('la grilla a mano (E69, el autor 16/12: «muy escondida y se confunde con un botón superior»)', () => {
  it('tiene su pantalla en el grupo «DJ» del costado (con la vista de DJ; D248) y no está al fondo de Programas de DJ', async () => {
    const { HERRAMIENTAS, SOLO_DJ } = await import('../apps/paila/ui/src/marco')
    expect(HERRAMIENTAS).not.toContain('grilla')
    expect(SOLO_DJ.has('grilla')).toBe(true)
    expect(leer('apps/paila/ui/src/AnalizarGrilla.tsx')).toMatch(/detail: 'grilla'/)
    expect(leer('apps/paila/ui/src/Rekordbox.tsx')).not.toMatch(/<GridSection/)
    expect(leer('apps/paila/ui/src/App.tsx')).toMatch(/grilla: \(\) => <GrillaPagina/)
  })
})
