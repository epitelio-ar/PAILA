// Nunca consigo mismo (E211, 25/12): si la carpeta de NAPIA está adentro de tu música, un mismo archivo es tema de la biblioteca
// y recién llegado. La Bandeja lo comparaba consigo mismo y proponía apartarlo a «no-sirvió», o cambiar una copia descartada por
// él y mandarlo a «usados»: la única copia buena salía de su lugar. Tres barreras, cada una con su prueba: la Bandeja no revisa,
// no propone ni mueve un tema de tu música; el emparejador no lo da por candidato de sí mismo; el reemplazo se niega (esa, en
// tests/mismo-archivo.test.ts). Y la Bandeja de afuera sigue como siempre. Con audio generado, como tests/sonido-reemplazos.test.ts.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe, probe } from '@paila/core/probe'
import { Inbox } from '@paila/core/inbox'
import { Wanted } from '@paila/core/wanted'
import { InboxFlow, REJECT_DIR, USED_DIR } from '@paila/core/inboxflow'
import { InboxAdd, RECEIVED_DIR } from '@paila/core/inboxadd'
import { Replacer, describeCandidate } from '@paila/core/replace'
import { aplicarReemplazos, proponerDeLaBandeja } from '@paila/core/sonido-reemplazos'
import { propuestas } from '@paila/core/propuestas'
import { matchByPrint } from '@paila/core/printmatch'
import { YaEsTuyo } from '@paila/core/mismo-archivo'
import { analyzeFile, analyzePrints } from '@paila/core/analysis/analyze'
import type { AnalysisRunner } from '@paila/core/analysis/pool'
import type { InboxPlan, InboxResult } from '@paila/shared/types'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const ffprobe = findFfprobe()!
const real: AnalysisRunner = { full: analyzeFile, prints: analyzePrints }
const SONG_A = "0.3*sin(2*PI*(220+110*gte(mod(t,4),2))*t)+0.2*sin(2*PI*330*t)*lt(mod(t,3),1.5)+0.1*sin(2*PI*523*t)*gte(mod(t,5),2.5)"
const SONG_B = "0.3*sin(2*PI*(294+98*gte(mod(t,3),1))*t)+0.2*sin(2*PI*370*t)*lt(mod(t,2),1)+0.1*sin(2*PI*440*t)*gte(mod(t,7),3)"
const SONG_C = "0.3*sin(2*PI*(196+65*gte(mod(t,5),2))*t)+0.2*sin(2*PI*247*t)*lt(mod(t,2.5),1)+0.15*sin(2*PI*392*t)*gte(mod(t,3),1.5)"
const SONG_D = "0.3*sin(2*PI*(165+55*gte(mod(t,6),3))*t)+0.2*sin(2*PI*277*t)*lt(mod(t,4),2)+0.15*sin(2*PI*466*t)*gte(mod(t,2),1)"

let dir: string, lib: Library, wanted: Wanted, replacer: Replacer, inbox: Inbox, flow: InboxFlow, viejo: InboxFlow, add: InboxAdd
let planViejo: InboxPlan, deAntes: InboxResult[]
const M = (rel: string) => path.join(dir, 'M', ...rel.split('/'))
/** La carpeta de NAPIA, adentro de tu música; la misma por un enlace de carpeta; y una Bandeja de afuera, la de siempre. */
const N = (rel = '') => path.join(dir, 'M', 'NAPIA', ...rel.split('/').filter(Boolean))
const ATAJO = (rel = '') => path.join(dir, 'Atajo', ...rel.split('/').filter(Boolean))
const B = (rel = '') => path.join(dir, 'Bandeja', ...rel.split('/').filter(Boolean))
const DOS = 'lista/Los Dos - Dos.mp3', UNO = 'lista/Los Uno - Uno.flac', UNO_MALO = 'lista/descartados/Los Uno - Uno.mp3'
const ff = (...args: string[]) => execFileSync(ffmpeg, ['-v', 'error', '-y', ...args])
const master = (name: string, expr: string) => {
  const out = path.join(dir, 'src', `${name}.flac`)
  fs.mkdirSync(path.dirname(out), { recursive: true })
  ff('-f', 'lavfi', '-i', `aevalsrc='${expr}':s=44100:d=30`, '-f', 'lavfi', '-i', 'anoisesrc=d=30:c=pink:a=0.08:s=7:r=44100',
    '-filter_complex', 'amix=inputs=2:normalize=0', '-ac', '2', '-sample_fmt', 's16', out)
  return out
}
const derive = (src: string, out: string, args: string[], meta: Record<string, string> = {}) => {
  fs.mkdirSync(path.dirname(out), { recursive: true })
  ff('-i', src, '-map_metadata', '-1', ...args, ...Object.entries(meta).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]), out)
}
const idOf = (rel: string) => (lib.db.prepare('SELECT id FROM files WHERE rel_path = ?').get(rel) as { id: number }).id
const rootPath = (rid: number) => lib.roots().find((r) => r.id === rid && r.available)?.path ?? null
const armar = (raiz: typeof rootPath) => {
  const i = new Inbox(lib.db, ffprobe, path.join(dir, 'work'), ffmpeg, wanted, raiz)
  return { i, f: new InboxFlow(lib.db, i, wanted, replacer, { ffprobe, describe: (f) => describeCandidate(real, ffprobe, ffmpeg, f), inRekordbox: () => [] }) }
}
/** Lo que hay en tu música y en la base: nada salió de su lugar ni figura desaparecido. */
const enSuLugar = () => {
  for (const rel of [DOS, UNO, UNO_MALO]) expect(fs.existsSync(N(rel)), rel).toBe(true)
  for (const sub of [USED_DIR, REJECT_DIR]) expect(fs.existsSync(N(sub)), sub).toBe(false)
  expect(fs.existsSync(M('_PAILA'))).toBe(false)
  expect(lib.db.prepare('SELECT COUNT(*) AS n FROM files WHERE missing_at IS NOT NULL OR trashed_at IS NOT NULL').get()).toEqual({ n: 0 })
}

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-consigo-'))
  const A = master('A', SONG_A), Bm = master('B', SONG_B), C = master('C', SONG_C)
  // NAPIA bajó adentro de tu música y el escaneo ya lo sumó todo: la copia buena, la que NAPIA descartó y un tema que es el único
  derive(A, N(UNO), [], { artist: 'Los Uno', title: 'Uno' })
  derive(A, N(UNO_MALO), ['-b:a', '96k'], { artist: 'Los Uno', title: 'Uno' })
  derive(Bm, N(DOS), ['-b:a', '128k'], { artist: 'Los Dos', title: 'Dos' })
  derive(C, M('Rock/tres.mp3'), ['-b:a', '96k'], { artist: 'Los Tres', title: 'Tres' })
  lib = new Library(path.join(dir, 'paila.db'), ffprobe)
  await lib.addRoot(path.join(dir, 'M'), [{ rel: '', kind: 'musica' }])
  await lib.scan()
  await lib.analyze(real, ffmpeg, 2)
  fs.symlinkSync(N(), ATAJO(), 'junction')
  // la Bandeja de afuera: una copia mejor de un tema tuyo y un tema que no tenías
  derive(C, B('Los Tres - Tres.flac'), [])
  derive(master('D', SONG_D), B('Los Cuatro - Cuatro.flac'), [], { artist: 'Los Cuatro', title: 'Cuatro' })
  wanted = new Wanted(lib.db)
  replacer = new Replacer(lib.db, rootPath, ffprobe, ffmpeg)
  add = new InboxAdd(lib.db, { rootPath });
  ({ i: inbox, f: flow } = armar(rootPath))
  // la versión publicada: no sabe dónde está tu música, así que no reconoce ningún archivo como tuyo
  viejo = armar(() => null).f
}, 240_000)
afterEach(() => vi.restoreAllMocks())
afterAll(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })
type Visto = { dev: bigint; ino: bigint; size: bigint; mtimeNs: bigint }
/** Lo que el disco dice de cada archivo, cambiado por `como`: para armar discos que acá no hay (como en tests/mismo-archivo.test.ts). */
const disfrazar = (como: (p: string, s: Visto) => Partial<Visto>) => {
  const real = fs.statSync
  vi.spyOn(fs, 'statSync').mockImplementation(((p: fs.PathLike, o?: fs.StatSyncOptions) => {
    const s = real(p, o) as fs.Stats | fs.BigIntStats | undefined
    if (!o?.bigint || !s) return s
    const v = { dev: s.dev, ino: s.ino, size: s.size, mtimeNs: (s as fs.BigIntStats).mtimeNs } as Visto
    return { ...v, ...como(String(p), v) }
  }) as typeof fs.statSync)
}

describe('la falla: NAPIA adentro de tu música, sin la barrera', () => {
  it('la Bandeja compara cada tema consigo mismo: propone apartar el único y cambiar la copia descartada por la buena', async () => {
    expect(lib.db.prepare("SELECT rel_path FROM files WHERE rel_path LIKE 'NAPIA/%' ORDER BY rel_path").all().map((r) => r.rel_path)).toEqual([`NAPIA/${DOS}`, `NAPIA/${UNO}`, `NAPIA/${UNO_MALO}`])
    for (const f of await inbox.expand([N()])) await viejo.evaluate(f)
    deAntes = viejo.results(N())
    planViejo = viejo.plan(N())
    expect(planViejo.reject.map((r) => r.path)).toEqual([N(DOS)]) // el único Dos que tenés, a «no-sirvió»
    expect(planViejo.replace.map((r) => [r.path, r.rel])).toEqual([[N(UNO), `NAPIA/${UNO_MALO}`]]) // y la buena termina en «usados»
    expect(deAntes.find((r) => r.path === N(DOS))!.match!.fileId).toBe(idOf(`NAPIA/${DOS}`)) // emparejado consigo mismo
  })
})

describe('barrera 1: la Bandeja no revisa, no propone ni mueve un tema de tu música', () => {
  it('lo revisado de antes no vale: ni resultados, ni «Reemplazar todos», ni modo automático, ni Sonido', () => {
    expect(flow.results(N())).toEqual([])
    expect(flow.plan(N())).toEqual({ replace: [], reject: [], rekordbox: 0 })
    expect(flow.autoItem(N(), N(UNO))).toBeNull()
    expect(flow.cached(N(DOS))).toBeNull()
    expect(proponerDeLaBandeja(lib.db, flow, N())).toBe(0)
  })

  it('una vista previa armada antes («Reemplazar todos», «Apartar») no mueve nada: cada uno queda con el motivo', async () => {
    const r = await flow.apply(N(), planViejo)
    expect(r).toMatchObject({ replaced: 0, rejected: 0 })
    expect(r.failed.map((f) => f.error)).toEqual(Array(2).fill('Este archivo ya es un tema de tu música: la Bandeja no lo toca.'))
    await expect(flow.moveDone(N(), N(DOS), REJECT_DIR, 'x')).rejects.toThrow(/ya es un tema de tu música/)
    enSuLugar()
  })

  it('una propuesta de reemplazo que quedó en Sonido no se aplica, y la próxima vez ya no está', async () => {
    expect(proponerDeLaBandeja(lib.db, viejo, N())).toBe(1)
    const r = await aplicarReemplazos({ db: lib.db, flow, replacer, wanted, carpeta: () => N() }, propuestas(lib.db, 'reemplazo'))
    expect(r.hechos).toBe(0)
    expect(r.failed.map((f) => f.error)).toEqual(['Este archivo ya es un tema de tu música: la Bandeja no lo toca.'])
    enSuLugar()
    expect(proponerDeLaBandeja(lib.db, flow, N())).toBe(0)
    expect(propuestas(lib.db, 'reemplazo')).toEqual([])
  })

  it('«Pasar a tu Música» no lo ofrece ni lo pasa, tampoco si la Bandeja llega a esa carpeta por un enlace', async () => {
    const porAtajo = deAntes.map((r) => ({ ...r, path: ATAJO(path.relative(N(), r.path)), decision: 'sin-pareja' as const }))
    expect(add.plan(porAtajo, ATAJO(), porAtajo.map((r) => r.path)).items).toEqual([])
    // una vista previa de antes, con los dos adentro
    const plan = { root: M(''), folder: M(RECEIVED_DIR), items: porAtajo.map((r) => ({ path: r.path, name: r.name, rel: `${RECEIVED_DIR}/${r.name}`, decision: r.decision, artist: null, title: null, why: '', disco: null })) }
    const r = await add.apply(plan, porAtajo.map((x) => x.path))
    expect(r.added).toBe(0)
    expect(r.failed.map((f) => f.error)).toEqual(Array(2).fill('Este archivo ya es un tema de tu música: la Bandeja no lo toca.'))
    expect(fs.existsSync(M(RECEIVED_DIR))).toBe(false)
    enSuLugar()
  })

  it('arrastrado a la ventana: se dice que ya es tuyo y no se le busca pareja', async () => {
    const items = await inbox.inspect([N(DOS), ATAJO(UNO)], { includeIgnored: true })
    expect(items.map((i) => [i.name, i.match, i.looksBetter, i.note])).toEqual([
      ['Los Dos - Dos.mp3', null, null, 'Este archivo ya es un tema de tu música: la Bandeja no lo toca.'],
      ['Los Uno - Uno.flac', null, null, 'Este archivo ya es un tema de tu música: la Bandeja no lo toca.'],
    ])
  })

  it('al revisar (sola, o con «revisar de nuevo») no lo evalúa y saca lo guardado; un enlace duro en la Bandeja de afuera, igual', async () => {
    for (const f of await inbox.expand([N()])) await expect(flow.evaluate(f)).rejects.toBeInstanceOf(YaEsTuyo)
    await expect(flow.evaluate(ATAJO(DOS), { force: true })).rejects.toBeInstanceOf(YaEsTuyo)
    expect(lib.db.prepare('SELECT COUNT(*) AS n FROM inbox_items').get()).toEqual({ n: 0 })
    fs.mkdirSync(B(), { recursive: true })
    fs.linkSync(M('Rock/tres.mp3'), B('el mismo tres.mp3'))
    await expect(flow.evaluate(B('el mismo tres.mp3'))).rejects.toBeInstanceOf(YaEsTuyo)
    await expect(flow.moveDone(B(), B('el mismo tres.mp3'), REJECT_DIR, 'x')).rejects.toThrow(/ya es un tema de tu música/)
    fs.rmSync(B('el mismo tres.mp3'))
    enSuLugar()
  })
})

describe('barrera 2: el emparejador no da por candidata la fila del mismo archivo', () => {
  it('por el sonido: el único queda sin pareja y el que tiene otra copia se empareja con la otra, nunca consigo', async () => {
    const dos = await inbox.identify(N(DOS), await probe(ffprobe, N(DOS)))
    expect(dos.match).toBeNull()
    const uno = await inbox.identify(ATAJO(UNO), await probe(ffprobe, N(UNO)))
    expect(uno.match).toMatchObject({ fileId: idOf(`NAPIA/${UNO_MALO}`), kind: 'mismo', by: 'sonido' })
    const malo = await inbox.identify(N(UNO_MALO), await probe(ffprobe, N(UNO_MALO)))
    expect(malo.match).toMatchObject({ fileId: idOf(`NAPIA/${UNO}`) })
  })

  it('por el nombre y los tags (sin poder comparar el sonido), tampoco', async () => {
    const sinSonido = new Inbox(lib.db, ffprobe, path.join(dir, 'work'), null, wanted, rootPath)
    expect((await sinSonido.identify(N(DOS), await probe(ffprobe, N(DOS)))).match).toBeNull()
    expect((await sinSonido.identify(N(UNO), await probe(ffprobe, N(UNO)))).match).toMatchObject({ fileId: idOf(`NAPIA/${UNO_MALO}`), kind: 'probable' })
  })

  it('la huella sola lo encontraría primero: se saca aunque sea un tema pedido', async () => {
    const id = idOf(`NAPIA/${DOS}`), cp = (await analyzePrints({ ffmpeg, file: N(DOS), channels: 2 })).chromaprint!
    expect((await matchByPrint(lib.db, cp, { duration: 30 }))[0]).toMatchObject({ fileId: id, kind: 'mismo' })
    expect(await matchByPrint(lib.db, cp, { duration: 30, sin: [id], prefer: [id] })).toEqual([])
  })
})

describe('sin escanear: lo que la base sabe del archivo ya no coincide', () => {
  it('fecha sin redondear (un tag aplicado), otro tamaño y la carpeta con otra mayúscula: sigue siendo tuyo, y lo revisado así no vale', async () => {
    if (!fs.existsSync(N('LISTA'))) return // un disco que distingue mayúsculas: «Lista» sería otra carpeta
    lib.db.prepare("UPDATE files SET mtime = mtime + 0.8147 WHERE rel_path LIKE 'NAPIA/%'").run() // como la deja core/changes-file.ts
    lib.db.prepare('UPDATE files SET size = size + 7 WHERE rel_path = ?').run(`NAPIA/${DOS}`) // y a este lo cambió otro programa
    fs.renameSync(N('lista'), N('Lista'))
    try {
      const llegan = await inbox.expand([N()])
      expect(llegan.every((f) => f.includes(`${path.sep}Lista${path.sep}`))).toBe(true)
      for (const f of llegan) await viejo.evaluate(f)
      const deAntes2 = viejo.plan(N())
      expect(deAntes2.reject.length + deAntes2.replace.length).toBe(2) // la falla, también por este camino
      expect(flow.results(N())).toEqual([])
      expect(flow.plan(N())).toEqual({ replace: [], reject: [], rekordbox: 0 })
      for (const f of llegan) expect(flow.autoItem(N(), f)).toBeNull()
      const r = await flow.apply(N(), deAntes2)
      expect(r).toMatchObject({ replaced: 0, rejected: 0 })
      expect(r.failed).toHaveLength(2)
      for (const f of llegan) await expect(flow.evaluate(f)).rejects.toBeInstanceOf(YaEsTuyo)
      expect(await flow.revisar(llegan[0], { force: true })).toBeNull() // «revisar de nuevo»: no es una falla
    } finally {
      fs.renameSync(N('Lista'), N('lista'))
      lib.db.prepare("UPDATE files SET mtime = ROUND(mtime - 0.8147) WHERE rel_path LIKE 'NAPIA/%'").run()
      lib.db.prepare('UPDATE files SET size = size - 7 WHERE rel_path = ?').run(`NAPIA/${DOS}`)
    }
    expect(lib.db.prepare('SELECT COUNT(*) AS n FROM inbox_items').get()).toEqual({ n: 0 })
    enSuLugar()
  })

  it('renombrado a mano: no se compara contra su propia fila, que apunta a donde ya no hay nada', async () => {
    const nuevo = N('lista/Dos, renombrado.mp3')
    fs.renameSync(N(DOS), nuevo)
    try {
      const r = await flow.evaluate(nuevo)
      expect([r.decision, r.match]).toEqual(['sin-pareja', null])
      expect(flow.plan(N())).toEqual({ replace: [], reject: [], rekordbox: 0 })
      expect((await inbox.inspect([nuevo], { includeIgnored: true }))[0].match).toBeNull()
    } finally { fs.renameSync(nuevo, N(DOS)); lib.db.prepare('DELETE FROM inbox_items').run() }
    enSuLugar()
  })
})

describe('una copia exacta de un tema tuyo, en la Bandeja de afuera', () => {
  const COPIA = () => B('copia de tres.mp3')
  const copiar = () => { const st = fs.statSync(M('Rock/tres.mp3')); fs.copyFileSync(M('Rock/tres.mp3'), COPIA()); fs.utimesSync(COPIA(), st.atime, st.mtime) }
  const sacar = () => { fs.rmSync(COPIA(), { force: true }); lib.db.prepare('DELETE FROM inbox_items WHERE path = ?').run(COPIA()) }

  it('tu música en un disco y la Bandeja en otro: es una llegada como cualquiera, se revisa y no queda escondida', async () => {
    copiar()
    disfrazar((p, s) => (path.resolve(p).startsWith(B()) ? { dev: s.dev + 1n } : {})) // otro número de disco, como exFAT y NTFS
    const r = await flow.evaluate(COPIA())
    expect(r.copiaExacta).toBeUndefined()
    expect(r.match).toMatchObject({ fileId: idOf('Rock/tres.mp3'), kind: 'mismo' })
    expect(flow.results(B()).map((x) => x.name)).toContain('copia de tres.mp3')
    expect((await inbox.inspect([COPIA()], { includeIgnored: true }))[0].note ?? '').not.toMatch(/tema de tu música/)
    sacar()
  })

  it('si el disco no deja comprobarlo, no desaparece ni dice que es tuyo: queda para mirar, dice que parece una copia exacta y no se mueve', async () => {
    copiar()
    disfrazar(() => ({ ino: 0n })) // un disco que no da número de archivo
    const dice = /^Parece una copia exacta de "tres\.mp3", un tema de tu música/
    const r = await flow.evaluate(COPIA())
    expect([r.decision, r.match, r.copiaExacta]).toEqual(['mirar', null, true])
    expect(r.why).toMatch(dice)
    expect(r.idiomas!.en.why).toMatch(/^It looks like an exact copy of "tres\.mp3"/)
    expect(flow.results(B()).map((x) => [x.name, x.decision])).toContainEqual(['copia de tres.mp3', 'mirar'])
    const plan = flow.plan(B())
    expect([...plan.replace, ...plan.reject].map((x) => x.path)).not.toContain(COPIA())
    await expect(flow.moveDone(B(), COPIA(), REJECT_DIR, 'x')).rejects.toThrow(dice)
    expect((await inbox.inspect([COPIA()], { includeIgnored: true }))[0]).toMatchObject({ match: null, note: expect.stringMatching(dice) })
    const aMano = add.plan([r], B(), [COPIA()])
    expect(aMano.items).toHaveLength(1)
    expect((await add.apply(aMano, [COPIA()])).failed.map((f) => f.error)).toEqual([expect.stringMatching(dice)])
    expect(fs.existsSync(COPIA())).toBe(true)
    sacar()
  })
})

describe('la Bandeja de afuera sigue como siempre', () => {
  let batch: number
  it('la copia mejor se reemplaza y va a «usados»; el tema nuevo pasa a tu Música', async () => {
    for (const f of await inbox.expand([B()])) await flow.evaluate(f)
    expect(flow.results(B()).map((r) => [r.name, r.decision])).toEqual([['Los Tres - Tres.flac', 'reemplazar'], ['Los Cuatro - Cuatro.flac', 'sin-pareja']])
    const r = await flow.apply(B(), flow.plan(B()))
    expect(r).toEqual({ replaced: 1, rejected: 0, failed: [] })
    expect(fs.existsSync(M('Rock/tres.flac'))).toBe(true)
    expect(fs.readdirSync(B(USED_DIR))).toEqual(['Los Tres - Tres.flac'])
    const plan = add.plan(flow.results(B()), B())
    expect(plan.items.map((x) => x.rel)).toEqual([`${RECEIVED_DIR}/Los Cuatro - Cuatro.flac`])
    const p = await add.apply(plan, plan.items.map((x) => x.path))
    expect(p).toMatchObject({ added: 1, failed: [] })
    batch = p.batch
    await lib.scan()
    expect(add.temasDeTanda(batch)).toHaveLength(1)
  })

  it('lo pasado y deshecho vuelve a la Bandeja y es otra vez una llegada; lo reemplazado y deshecho se puede reemplazar de nuevo', async () => {
    expect(await add.undo(batch)).toEqual({ done: 1, failed: [] })
    const vuelto = await flow.evaluate(B('Los Cuatro - Cuatro.flac')) // su fila quedó como desaparecida: no es un tema que esté ahí
    expect(vuelto.decision).toBe('sin-pareja')
    expect(add.plan(flow.results(B()), B()).items.map((x) => x.name)).toEqual(['Los Cuatro - Cuatro.flac'])
    replacer.undo(replacer.list()[0].id)
    expect(fs.existsSync(M('Rock/tres.mp3'))).toBe(true)
    fs.renameSync(B(`${USED_DIR}/Los Tres - Tres.flac`), B('Los Tres - Tres.flac'))
    await lib.analyze(real, ffmpeg, 2)
    expect((await flow.evaluate(B('Los Tres - Tres.flac'))).decision).toBe('reemplazar')
    expect(flow.plan(B()).replace.map((x) => x.rel)).toEqual(['Rock/tres.mp3'])
  })

  it('quien ya tenía la carpeta de NAPIA escaneada no pierde ni se le esconde ningún tema', async () => {
    await lib.scan()
    const filas = lib.db.prepare("SELECT rel_path, missing_at, trashed_at, excluded_at FROM files WHERE rel_path LIKE 'NAPIA/%' ORDER BY rel_path").all()
    expect(filas).toEqual([DOS, UNO, UNO_MALO].map((rel) => ({ rel_path: `NAPIA/${rel}`, missing_at: null, trashed_at: null, excluded_at: null })))
    for (const rel of [DOS, UNO, UNO_MALO]) expect(fs.existsSync(N(rel)), rel).toBe(true)
    for (const sub of [USED_DIR, REJECT_DIR]) expect(fs.existsSync(N(sub)), sub).toBe(false)
  })
})
