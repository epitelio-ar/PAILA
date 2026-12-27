// Lo lento que encontró el banco de velocidad del 14/12 (D:\PAILA-trabajo\velocidad\2026-12-14_02-19): un test por cada arreglo, sin
// mirar el reloj. Ordenar tardaba 6,7 s en mostrar algo (también la segunda vez), «sonido:resumen» trababa la ventana 2,3 s, «lo que
// falta» revisaba todo en cada entrada y NAPIA corría dos veces netsh y PowerShell al abrir. Lo que devuelven es lo mismo que antes.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { guardarPorMarca, marcaBase } from '@paila/core/marca-base'
import { UltimoArmado } from '@paila/core/ultimo-armado'
import { Organizer } from '@paila/core/organizer'
import { Changes } from '@paila/core/changes'
import { elegirCarpetas } from '@paila/core/revision-armar'
import { leerRevision } from '@paila/core/revision'
import { officialNames, type NombreOficial } from '@paila/core/nombres-oficiales'
import { leerFirewall, type Sistema } from '@paila/core/sockseek/firewall-sistema'
import { datosDeRed, type Red } from '@paila/core/sockseek/router'
import { infoDisco, infoDiscoLuego } from '@paila/core/sockseek/carpetas'

let dir = '', db: Db | null = null
afterEach(() => { db?.close(); db = null; if (dir) fs.rmSync(dir, { recursive: true, force: true }); dir = '' })

function base(temas: { rel: string; artist: string; title: string }[] = []) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-velocidad-'))
  fs.mkdirSync(path.join(dir, 'M'))
  const d = openDb(path.join(dir, 'paila.db'))
  db = d
  d.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', ?)").run(dir)
  d.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
  const ins = d.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, artist, title, duration) VALUES (1, ?, 1000, 1, 'musica', 'mp3', ?, ?, 200)")
  for (const t of temas) ins.run(t.rel, t.artist, t.title)
  return d
}
const escribir = (d: Db, v: string) => d.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('prueba-velocidad', ?)").run(v)

describe('lo guardado mientras la base no cambia (core/marca-base.ts)', () => {
  it('la marca cambia con cada escritura y no con las lecturas', () => {
    const d = base()
    const m = marcaBase(d)
    d.prepare('SELECT COUNT(*) FROM files').get()
    expect(marcaBase(d)).toBe(m)
    escribir(d, '1')
    expect(marcaBase(d)).not.toBe(m)
  })

  it('guardarPorMarca recalcula solo si la base o lo de afuera cambió, o si venció; lo que escribe el cálculo no cuenta', () => {
    const d = base()
    let calculos = 0, extra = 'a', ahora = 0
    const g = guardarPorMarca(d, () => { calculos++; escribir(d, `c${calculos}`); return calculos }, { extra: () => extra, vigencia: 60_000, ahora: () => ahora })
    expect([g(), g(), g()]).toEqual([1, 1, 1])
    escribir(d, 'otro')
    expect(g()).toBe(2)
    extra = 'b'
    expect(g()).toBe(3)
    ahora = 60_000
    expect(g()).toBe(4)
    g.olvidar()
    expect(g()).toBe(5)
  })

  it('Ordenar: lo último armado vale mientras no cambie nada; la marca de «ya ordenaste» no lo invalida', () => {
    let marca = 'm1', ahora = 0
    const u = new UltimoArmado<string>(() => marca, 10_000, () => ahora)
    expect(u.vigente()).toBeNull()
    u.anotar('plan')
    expect(u.vigente()).toEqual({ plan: 'plan' })
    u.sinCambiar(() => { marca = 'm2' })
    expect(u.vigente()).toEqual({ plan: 'plan' })
    marca = 'm3'
    expect(u.vigente()).toBeNull()
    u.anotar('plan2')
    ahora = 10_000
    expect(u.vigente()).toBeNull()
  })
})

describe('Ordenar se muestra con lo guardado mientras arma', () => {
  it('leerRevision con plan null no hace la cuenta de las carpetas (~1 s en el hilo de la ventana); sin plan, sí', () => {
    const d = base([{ rel: 'Sueltos/Soda Stereo - Persiana Americana.mp3', artist: 'Soda Stereo', title: 'Persiana Americana' }])
    const organizer = new Organizer(d, () => path.join(dir, 'M'))
    const changes = new Changes(d, () => null, 'ffmpeg-no-se-usa', path.join(dir, 'resguardo'))
    elegirCarpetas({ db: d, organizer }, { rule: '%artista%/%titulo%', dest: 'Biblioteca' }) // idioma-ok: una regla
    let planes = 0
    const plan = organizer.plan.bind(organizer)
    organizer.plan = ((...a: Parameters<Organizer['plan']>) => { planes++; return plan(...a) }) as Organizer['plan']
    const sin = leerRevision(d, changes, organizer, null)
    expect(planes).toBe(0)
    const con = leerRevision(d, changes, organizer)
    expect(planes).toBeGreaterThan(0)
    // lo demás es lo mismo: solo faltan las cartas que salen de la cuenta, que llegan con la próxima lectura
    expect(sin.grupos).toEqual(con.grupos)
  })
})

describe('los nombres oficiales en un hilo aparte (sonido:resumen trababa 2,3 s)', () => {
  // una base falsa: la consulta de «qué cambió» y nada más (sin caché de internet no hay nombres oficiales)
  const falsa = (c: number) => ({ prepare: () => ({ get: () => ({ n: 1, p: null, j: null, c, l: null }), all: () => [] }) }) as unknown as Db

  it('alDia trae lo del hilo una vez por cambio y las consultas que siguen no recalculan', async () => {
    const of = officialNames(falsa(3), 0)
    let pedidos = 0
    const nombres: [number, NombreOficial][] = [[7, { artist: 'La Renga', title: 'Bien Alto' }]]
    of.enHilo(async () => { pedidos++; return nombres })
    await Promise.all([of.alDia(), of.alDia()]) // dos a la vez esperan al mismo
    expect(pedidos).toBe(1)
    expect(of(7)).toEqual({ artist: 'La Renga', title: 'Bien Alto' })
    expect(of(8)).toBeNull()
    await of.alDia()
    expect(pedidos).toBe(1)
  })

  it('sin nada buscado en internet no pide nada al hilo; si el hilo falla, la consulta sigue andando como antes', async () => {
    const vacia = officialNames(falsa(0), 0)
    let pedidos = 0
    vacia.enHilo(async () => { pedidos++; return [] })
    await vacia.alDia()
    expect(pedidos).toBe(0)
    const rota = officialNames(falsa(2), 0)
    rota.enHilo(async () => { throw new Error('se cayó el hilo') })
    await expect(rota.alDia()).resolves.toBeUndefined()
  })
})

describe('NAPIA al abrir', () => {
  it('dos lecturas del firewall a la vez corren netsh y PowerShell una sola vez', async () => {
    let reglas = 0, estados = 0
    const s: Sistema = {
      reglas: async () => { reglas++; await new Promise((r) => setTimeout(r, 5)); return '' },
      estado: async () => { estados++; return null },
      elevado: async () => 0,
    } as unknown as Sistema
    const [a, b] = await Promise.all([leerFirewall('C:/x/sockseek.exe', s), leerFirewall('C:/x/sockseek.exe', s)])
    expect(a).toEqual(b)
    expect([reglas, estados]).toEqual([1, 1])
    await leerFirewall('C:/x/sockseek.exe', s) // terminada la anterior, una nueva lectura mira de nuevo
    expect([reglas, estados]).toEqual([2, 2])
  })

  it('el disco de la carpeta de descargas se pregunta por detrás (dos pedidos a la vez, una respuesta) y da lo mismo que parado', async () => {
    const d = os.tmpdir()
    const [a, b] = await Promise.all([infoDiscoLuego(d), infoDiscoLuego(d)])
    const { libre: _l1, ...sinLibreA } = a
    const { libre: _l2, ...sinLibreB } = b
    const { libre: _l3, ...parado } = infoDisco(d) // el espacio libre cambia solo; lo demás es lo mismo
    expect(sinLibreA).toEqual(sinLibreB)
    expect(sinLibreA).toEqual(parado)
  }, 30_000)

  it('la puerta de enlace se puede averiguar sin trabar (una promesa) y da lo mismo', async () => {
    const red = { defaultGateway: async () => '192.168.18.1', localIpFor: async () => '192.168.18.6' } as unknown as Red
    expect(await datosDeRed(red)).toEqual({ gateway: '192.168.18.1', ipLocal: '192.168.18.6' })
  })
})

describe('«estado:leer» se pedía 96 veces a ~170 ms (registro del autor, 14/12)', () => {
  it('con la base sin cambios no vuelve a armar la firma; con una escritura, sí', async () => {
    const { Estado } = await import('@paila/core/estado')
    const { Organizer } = await import('@paila/core/organizer')
    const d = base([{ rel: 'a.mp3', artist: 'X', title: 'Y' }])
    const e = new Estado(d, { pathOf: () => null, organizer: new Organizer(d, () => path.join(dir, 'M')) })
    const firma = vi.spyOn(e as unknown as { firma: () => string }, 'firma')
    const uno = e.leer()
    await e.listo()
    firma.mockClear()
    expect(e.leer()).toBe(e.leer())
    expect(firma).not.toHaveBeenCalled()
    escribir(d, 'algo')
    e.leer()
    expect(firma).toHaveBeenCalled()
    expect(uno.total).toBe(1)
  })
})

describe('mpv sin trabar', () => {
  it('listDevicesLuego sin mpv da vacío, como listDevices', async () => {
    const { listDevices, listDevicesLuego } = await import('@paila/core/mpv')
    const falso = path.join(os.tmpdir(), 'no-existe-mpv.exe')
    expect(await listDevicesLuego(falso)).toEqual(listDevices(falso))
  })
})

describe('Historial y Mover (15/12)', () => {
  it('history:list no se rearma si la base no cambió, aunque armar escriba en ella', async () => {
    const d = base()
    const { History } = await import('@paila/core/history')
    const h = new History(d, { rootPath: () => null } as never) as unknown as { list(): unknown[]; armarLista(): unknown[] }
    let n = 0
    h.armarLista = () => { n++; escribir(d, String(n)); return [] }
    h.list(); h.list(); h.list()
    expect(n).toBe(1)
    escribir(d, 'otro') // una escritura que el Historial no muestra (18/12: antes lo rearmaba, ~0,5 s cada 2-4 s)
    h.list()
    expect(n).toBe(1)
    d.exec('PRAGMA foreign_keys = OFF'); d.prepare("INSERT INTO trash_log (batch_id, file_id, orig_rel, trash_rel, created_at) VALUES (1, 1, 'a.mp3', 'x', '')").run()
    h.list()
    expect(n).toBe(2)
  })
  it('propuestas:mover calcula el plan en el hilo, no en el proceso principal', async () => {
    const fs2 = await import('node:fs')
    expect(fs2.readFileSync('apps/paila/electron/ipc/aplicar.ts', 'utf8')).toMatch(/await planes\(o, \.\.\.comoCuentaCarpetas\(db\)\)/)
  })
})
