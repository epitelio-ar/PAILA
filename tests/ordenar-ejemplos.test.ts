// Los ejemplos de «¿Cómo querés tus carpetas?» (27/12): con 20.000 temas y la pregunta sin contestar, la ventana quedaba clavada 36 s,
// porque cada opción armaba el plan entero en el proceso principal. Acá se mira que lo que dice un ejemplo sea lo que hace la opción, y
// que el trabajo no crezca con la biblioteca: se cuentan pasos, no segundos.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { EjemplosJuntos } from '@paila/core/ejemplos-hilo'
import { fallasHacia } from '@paila/core/fallas'
import { Organizer } from '@paila/core/organizer'
import { movesDeEjemplo } from '@paila/core/revision-armar'
import type { OrganizeOptions } from '@paila/shared/types'
import type { Ctx } from '../apps/paila/electron/context'
import { ejemplosEnHilo, planEnHilo } from '../apps/paila/electron/plan-hilo'

const FORMAS: OrganizeOptions[] = [
  { rule: '%artista%/%año% - %album%/%n% - %titulo%', dest: 'Biblioteca' }, // idioma-ok: las formas que ofrece la pregunta
  { rule: '%genero%/%artista%/%n% - %titulo%', dest: 'Biblioteca' }, // idioma-ok
  { rule: '%artista%/%album%/%titulo%', dest: '', soloCarpetas: true }, // idioma-ok
]
let dir = '', db: Db | null = null
afterEach(() => { vi.restoreAllMocks(); fallasHacia(null); db?.close(); db = null; if (dir) fs.rmSync(dir, { recursive: true, force: true }); dir = '' })

const letras = (i: number) => String(i).replace(/\d/g, (c) => 'abcdefghij'[+c])
/** Una biblioteca desordenada: repetidos, compilados, el mismo género y disco escritos de dos formas, sin tags, sets y ya ordenados. */
function base(n: number) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-ejemplos-')); fs.mkdirSync(path.join(dir, 'M'))
  const d = db = openDb(path.join(dir, 'paila.db'))
  d.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', ?)").run(dir)
  d.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
  const ins = d.prepare(`INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, artist, album_artist, title, album, year, track, genre, duration)
    VALUES (1, ?, 1000, 1, 'musica', 'mp3', ?, ?, ?, ?, ?, ?, ?, ?)`)
  d.exec('BEGIN')
  for (let i = 0; i < n; i++) {
    const disco = Math.floor(i / 6), a = `Artista ${disco % 40}`, va = disco % 11 === 5, title = i % 13 === 4 ? 'Intro' : i % 17 === 3 ? `Tema ${letras(i - 1)}` : i % 31 === 2 ? `Track ${i}` : `Tema ${letras(i)}`
    const album = disco % 7 === 2 ? null : i % 5 === 1 ? `DISCO ${disco}` : `Disco ${disco}`, nombre = String(i % 6 + 1).padStart(2, '0')
    const rel = disco % 4 === 0 && album ? `Biblioteca/${a}/1999 - Disco ${disco}/${nombre} - ${title} ${i}.mp3` : disco % 4 === 1 ? `Descargas/${a} - ${title} ${i}.mp3` : `Varios/${disco}/${i}.mp3`
    ins.run(rel, i % 19 === 7 ? null : va ? `Artista ${i % 40}` : a, va ? 'Various Artists' : null, i % 23 === 9 ? null : title, album, i % 29 === 8 ? null : String(1990 + disco % 20), String(i % 6 + 1),
      [null, 'cumbia', 'Cumbia', 'Rock', 'House', 'Funk'][disco % 6], i % 41 === 40 ? 4000 : 200)
  }
  d.exec('COMMIT')
  return { db: d, organizer: new Organizer(d, () => path.join(dir, 'M')) }
}

describe('los ejemplos de las carpetas', () => {
  it('lo que muestra cada uno es lo que después hace la opción, y ninguno choca con otro', () => {
    const b = base(900), de = movesDeEjemplo(b, FORMAS)
    FORMAS.forEach((o, i) => {
      const plan = b.organizer.plan(o, true), va = new Map(plan.moves.map((m) => [m.fileId, m.to])), chocan = new Set(plan.clashes!.flatMap((c) => [c.with, c.to]))
      expect(de[i].length).toBeGreaterThanOrEqual(3)
      for (const e of de[i]) { expect([e.fileId, va.get(e.fileId)]).toEqual([e.fileId, e.to]); expect(chocan.has(e.to)).toBe(false) }
    })
  })

  /** Los ejemplos de esas formas, y que cada uno sea tal cual lo que hace el plan. */
  const comoElPlan = (b: ReturnType<typeof base>, formas: OrganizeOptions[]) => movesDeEjemplo(b, formas).map((es, i) => {
    const plan = b.organizer.plan(formas[i], true), va = new Map(plan.moves.map((m) => [m.fileId, m.to]))
    for (const e of es) expect(va.get(e.fileId)).toBe(e.to)
    return es.length
  })
  const poner = (b: ReturnType<typeof base>, temas: { artist: string; title: string; album?: string; genre?: string; rel?: string }[]) => {
    const ins = b.db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, artist, title, album, genre, duration) VALUES (1, ?, 1, 1, 'musica', 'mp3', ?, ?, ?, ?, 200)")
    temas.forEach((t, i) => ins.run(t.rel ?? `Descargas/${String(i).padStart(5, '0')}.mp3`, t.artist, t.title, t.album ?? null, t.genre ?? null)); return b
  }
  const n = (cuantos: number, t: (i: number) => { artist: string; title: string; genre?: string }) => Array.from({ length: cuantos }, (_, i) => t(i + 1))
  const SUELTAS = ['%artista%/%titulo%', '%genero%/%artista% - %titulo%', '%genero%/%artista%/%titulo%'].map((rule): OrganizeOptions => ({ rule, dest: '' })) // idioma-ok
  it.each<[string, (i: number) => { artist: string; title: string; genre?: string }]>([
    ['«Tema 1»… «Tema 250», cada uno de un artista', (i) => ({ artist: `Artista ${letras(i)}`, title: `Tema ${i}`, genre: `G${letras(i % 9)}` })],
    ['250 con el mismo título, cada uno de un artista', (i) => ({ artist: `Artista ${letras(i)}`, title: 'Intro', genre: `G${letras(i % 9)}` })],
  ])('%s: hay ejemplos, y son ciertos', (_n, t) => { for (const k of comoElPlan(poner(base(0), n(250, t)), SUELTAS)) expect(k).toBeGreaterThanOrEqual(3) })
  it('si no se puede asegurar ninguno, no inventa: 250 repetidos del mismo tema', () => {
    expect(comoElPlan(poner(base(0), n(250, () => ({ artist: 'Ana', title: 'Intro', genre: 'Rock' }))), SUELTAS)).toEqual([0, 0, 0])
  })
  it('las carpetas se escriben como las crea el plan, con mayúsculas y tildes mezcladas', () => {
    const G = ['CUMBIA', 'Cumbia', 'cumbia', 'Canción', 'CANCIÓN', 'Canción'.normalize('NFD'), 'rock', 'Rock']
    const b = poner(base(0), n(600, (i) => ({ artist: `Artista ${letras(i % 90)}`, title: `Tema ${letras(i % 170)}`, genre: G[(i * 7 + (i >> 3)) % G.length] })))
    for (const k of comoElPlan(b, [...SUELTAS, { rule: '%artista%/%genero%/%titulo%', dest: 'Biblioteca' }])) expect(k).toBeGreaterThanOrEqual(3) // idioma-ok
  })

  it('con cuatro veces más temas no calcula más lugares, y nunca arma el plan', () => {
    const pasos = (n: number) => {
      const b = base(n), plan = vi.spyOn(b.organizer, 'plan')
      let lee = 0 // cada lugar que se calcula lee la regla
      const formas = FORMAS.map((o) => ({ ...o, get rule() { lee++; return o.rule } }))
      movesDeEjemplo(b, formas); expect(plan).not.toHaveBeenCalled()
      b.db.close(); db = null; fs.rmSync(dir, { recursive: true, force: true })
      return lee
    }
    const pocos = pasos(6000), muchos = pasos(24000); expect(muchos).toBeLessThan(pocos * 1.5) // mira hasta 3.000 temas por forma
  })
  it('con miles de «Track 1», «Track 2»… tampoco', () => {
    const pasos = (cuantos: number) => {
      const b = poner(base(0), n(cuantos, (i) => ({ artist: `Artista ${letras(i)}`, title: `Track n ${i}`, genre: 'Rock' })))
      let lee = 0; const de = movesDeEjemplo(b, SUELTAS.map((o) => ({ ...o, get rule() { lee++; return o.rule } })))
      expect(de.every((x) => x.length > 0)).toBe(true); b.db.close(); db = null; fs.rmSync(dir, { recursive: true, force: true }); return lee
    }
    const pocos = pasos(1000); expect(pasos(4000)).toBeLessThan(pocos * 1.5)
  })

  it('el plan busca las letras una vez por carpeta, no por cada tema', () => {
    const b = base(0), N = 300, d = path.join(dir, 'M', 'Descargas'); fs.mkdirSync(d)
    const ins = b.db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, artist, title, duration) VALUES (1, ?, 1, 1, 'musica', 'mp3', ?, ?, 200)")
    for (let i = 0; i < N; i++) { ins.run(`Descargas/t${i}.mp3`, `Artista ${i}`, `Tema ${i}`); fs.writeFileSync(path.join(d, `t${i}.mp3`), 'x') }
    fs.writeFileSync(path.join(d, 't7.lrc'), 'x')
    const mira = vi.spyOn(path, 'extname'), plan = b.organizer.plan(FORMAS[0], true)
    expect(plan.extras.map((x) => x.to)).toEqual(['Biblioteca/Artista 7/Tema 7.lrc'])
    expect(mira.mock.calls.length).toBeLessThan(N * 20) // tema por archivo serían 90.000
  })
})

describe('los pedidos de ejemplos se juntan (core/ejemplos-hilo.ts)', () => {
  const armar = () => {
    const e = { marca: 'a', pedidos: [] as number[], falla: false }
    const j = new EjemplosJuntos(async (os) => { e.pedidos.push(os.length); if (e.falla) throw new Error('se cortó'); return os.map((o) => [{ fileId: 1, from: 'x', to: o.rule }]) }, () => e.marca)
    return { e, j }
  }
  it('las tres opciones salen en un solo pedido, cada una con lo suyo, y volver a la pregunta no calcula de nuevo', async () => {
    const { e, j } = armar(), pedir = () => Promise.all(FORMAS.map((o) => j.pedir(o)))
    expect((await pedir()).map((x) => x[0].to)).toEqual(FORMAS.map((o) => o.rule))
    await pedir(); expect(e.pedidos).toEqual([3])
    e.marca = 'b'; await pedir(); expect(e.pedidos).toEqual([3, 3]) // la biblioteca cambió
  })
  it('lo que falló se puede volver a pedir', async () => {
    const { e, j } = armar(); e.falla = true
    await expect(j.pedir(FORMAS[0])).rejects.toThrow('se cortó')
    e.falla = false; expect((await j.pedir(FORMAS[0]))[0].to).toBe(FORMAS[0].rule)
  })
  it('si el hilo falla, se calculan igual y queda anotado', async () => {
    const b = base(60), anotado: string[] = []; fallasHacia((donde) => { anotado.push(donde) })
    const c = { userData: path.join(dir, 'no-esta'), lib: { db: b.db, roots: () => [{ id: 1, available: true, path: path.join(dir, 'M') }] }, organizer: b.organizer } as unknown as Ctx
    expect(await ejemplosEnHilo(c).pedir(FORMAS[0])).toEqual(movesDeEjemplo(b, [FORMAS[0]])[0])
    expect((await planEnHilo(c)(FORMAS[0], true)).moves.length).toBeGreaterThan(0)
    expect(anotado).toEqual(['calcular en el hilo los ejemplos de las carpetas', 'calcular en el hilo el plan de carpetas'])
  })
  it('la app los pide al hilo', () => {
    const ipc = fs.readFileSync(path.join(__dirname, '../apps/paila/electron/ipc/ordenar.ts'), 'utf8')
    expect(ipc).toMatch(/pedido\('ordenar:ejemplos',.*ejemplos\.pedir\(o\)/); expect(ipc).not.toContain('movesDeEjemplo')
  })
})
