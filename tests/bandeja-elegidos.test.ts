// Reemplazar los que la persona elige en un disco de la Bandeja (core/inbox-elegidos.ts, D231): la vista previa dice cuál queda mejor, igual o
// peor y cuál no se puede; al confirmar se vuelve a mirar cada uno; la tuya va a la papelera y se deshace; apretar dos veces no cambia dos
// veces. Todo con audio generado y una base propia, en una carpeta temporal.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { Inbox } from '@paila/core/inbox'
import { InboxAdd } from '@paila/core/inboxadd'
import { Wanted } from '@paila/core/wanted'
import { InboxFlow } from '@paila/core/inboxflow'
import { Replacer, describeCandidate } from '@paila/core/replace'
import { cambiarElegidos, planElegidos, type ElegidosDeps } from '@paila/core/inbox-elegidos'
import { conNombreDelTuyo } from '@paila/core/inbox-otro-nombre'
import { aplicarReemplazos, proponerDeLaBandeja } from '@paila/core/sonido-reemplazos'
import { propuestas } from '@paila/core/propuestas'
import { P } from '@paila/core/inboxflow.textos'
import type { InboxResult } from '@paila/shared/types'
import { analyzeFile, analyzePrints } from '@paila/core/analysis/analyze'
import type { AnalysisRunner } from '@paila/core/analysis/pool'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static'), ffprobe = findFfprobe()!
const real: AnalysisRunner = { full: analyzeFile, prints: analyzePrints }
let dir: string, lib: Library, flow: InboxFlow, d: ElegidosDeps, add: InboxAdd, replacer: Replacer, unoId: number
const M = (rel: string) => path.join(dir, 'M', ...rel.split('/')), B = (n = '') => path.join(dir, 'Bandeja', ...(n ? ['Un disco', n] : []))
const ff = (...a: string[]) => execFileSync(ffmpeg, ['-v', 'error', '-y', ...a])
const master = (k: number) => {
  const out = path.join(dir, 'src', `${k}.flac`); fs.mkdirSync(path.dirname(out), { recursive: true })
  const f = 180 + k * 47, expr = `0.3*sin(2*PI*(${f}+${60 + k * 13}*gte(mod(t,${3 + (k % 3)}),${1 + (k % 2)}))*t)+0.2*sin(2*PI*${f * 1.7}*t)*lt(mod(t,${2 + (k % 4)}),1)`
  ff('-f', 'lavfi', '-i', `aevalsrc='${expr}':s=44100:d=30`, '-f', 'lavfi', '-i', `anoisesrc=d=30:c=pink:a=0.08:s=${k + 1}:r=44100`, '-filter_complex', 'amix=inputs=2:normalize=0', '-ac', '2', '-sample_fmt', 's16', out)
  return out
}
const derivar = (src: string, out: string, args: string[], titulo: string) => { fs.mkdirSync(path.dirname(out), { recursive: true }); ff('-i', src, '-map_metadata', '-1', ...args, '-metadata', 'artist=Los Inventados', '-metadata', `title=${titulo}`, out) }
const idOf = (rel: string) => (lib.db.prepare('SELECT id FROM files WHERE rel_path = ?').get(rel) as { id: number }).id
const sha = (f: string) => fs.readFileSync(f).toString('base64').length + ':' + fs.statSync(f).size
const fotoDeMusica = () => (fs.readdirSync(M(''), { recursive: true }) as string[]).filter((f) => fs.statSync(M(f.replace(/\\/g, '/'))).isFile()).sort()

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-elegidos-'))
  const [uno, dos, tres, cuatro, otro] = [1, 2, 3, 4, 5].map(master)
  derivar(uno, M('Disco/Uno.mp3'), ['-b:a', '96k'], 'Uno'); derivar(uno, B('Uno.flac'), [], 'Uno') // mejora
  derivar(dos, M('Disco/Dos.flac'), [], 'Dos'); derivar(dos, B('Dos.mp3'), ['-b:a', '96k'], 'Dos') // empeora
  derivar(tres, M('Disco/Tres.mp3'), ['-b:a', '96k'], 'Tres'); derivar(otro, M('Disco/Tres.flac'), [], 'Otro'); derivar(tres, B('Tres.flac'), [], 'Tres') // el lugar está ocupado
  derivar(cuatro, B('Cuatro.flac'), [], 'Cuatro') // nuevo
  lib = new Library(path.join(dir, 'paila.db'), ffprobe)
  await lib.addRoot(path.join(dir, 'M'), [{ rel: '', kind: 'musica' }]); await lib.scan(); await lib.analyze(real, ffmpeg, 2)
  const rootPath = (rid: number) => lib.roots().find((r) => r.id === rid)?.path ?? null
  replacer = new Replacer(lib.db, rootPath, ffprobe, ffmpeg)
  const wanted = new Wanted(lib.db), inbox = new Inbox(lib.db, ffprobe, path.join(dir, 'work'), ffmpeg, wanted, rootPath)
  flow = new InboxFlow(lib.db, inbox, wanted, replacer, { ffprobe, describe: (f) => describeCandidate(real, ffprobe, ffmpeg, f), inRekordbox: () => [] })
  add = new InboxAdd(lib.db, { rootPath } as ConstructorParameters<typeof InboxAdd>[1])
  unoId = idOf('Disco/Uno.mp3')
  d = { db: lib.db, flow, replacer, wanted, inRekordbox: (ids) => ids.filter((i) => i === unoId) }
  for (const f of await inbox.expand([B()])) await flow.evaluate(f)
  fs.cpSync(B(), path.join(dir, 'guardado'), { recursive: true })
}, 240_000)
/** Lo guardado de una llegada, con otra cosa (lo que PAILA habría anotado): vuelve a como estaba al terminar `f`. */
const conGuardado = <R,>(p: string, cambiar: (r: InboxResult) => void, f: () => R): R => {
  const de = lib.db.prepare('SELECT result FROM inbox_items WHERE path = ?').get(p) as { result: string }, r = JSON.parse(de.result) as InboxResult, poner = lib.db.prepare('UPDATE inbox_items SET result = ? WHERE path = ?')
  cambiar(r); delete r.idiomas
  poner.run(JSON.stringify(r), p)
  try { return f() } finally { poner.run(de.result, p) }
}
const conProblema = (que: { es: string; en: string }) => (r: InboxResult) => { r.decision = 'no-sirve'; Object.assign(r.check!, { ok: false, problems: [que.es], problemsEs: [que.es] }) }
afterAll(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

it('la vista previa dice cómo queda cada uno y cuál no se puede, sin tocar nada', () => {
  const antes = fotoDeMusica()
  const [uno, dos, tres, cuatro, no] = planElegidos(d, [B('Uno.flac'), B('Dos.mp3'), B('Tres.flac'), B('Cuatro.flac'), B('no-existe.flac')])
  expect([uno.como, uno.noVa, uno.inRekordbox, uno.newRel, uno.otroTema]).toEqual(['mejor', null, true, 'Disco/Uno.flac', false])
  expect([dos.como, dos.noVa, dos.inRekordbox]).toEqual(['peor', null, false])
  expect(tres.noVa).toMatch(/Tres\.flac/) // ahí hay otro archivo: se dice antes de apretar
  expect(cuatro.noVa).toMatch(/No se parece|doesn't look/)
  expect(no.noVa).toMatch(/ya no está|no longer/)
  expect(fotoDeMusica()).toEqual(antes)
})

it('de un archivo descartado nunca dice «mejor», con el motivo corto y la misma nota que la fila', () => {
  // un FLAC hecho de un MP3 como el tuyo: el análisis le da una nota alta y PAILA la corrige a la del tuyo
  const x = conGuardado(B('Uno.flac'), conProblema(P.hechoDelTuyo(16000)), () => { const [y] = planElegidos(d, [B('Uno.flac')]); return { y, fila: flow.cached(B('Uno.flac'))!.check!.newGrade } })
  expect([x.y.como, x.y.motivo, x.y.nueva!.grade]).toEqual(['igual', 'hecho de un archivo como el tuyo', x.fila])
  // dañado, con cortes, cortado o más saturado: peor, aunque la nota sea más alta
  for (const [que, dice] of [[P.danado(), 'está dañado'], [P.conHuecos(), 'tiene cortes'], [P.duraMenos(200, 90), 'dura bastante menos'], [P.masFuerte(90, 1), 'más saturado que el tuyo']] as const)
    expect(conGuardado(B('Uno.flac'), conProblema(que), () => planElegidos(d, [B('Uno.flac')])).map((y) => [y.como, y.motivo])).toEqual([['peor', dice]])
  // más largo: puede ser otra versión, y se avisa como tal
  expect(conGuardado(B('Uno.flac'), conProblema(P.duraMas(200, 400)), () => planElegidos(d, [B('Uno.flac')])).map((y) => [y.como, y.otroTema])).toEqual([['igual', true]])
})

it('sin comparar (otra versión, o se parece un poco), avisa si por el formato el nuevo es claramente peor', () => {
  const sinComparar = (mas: Partial<InboxResult>) => (r: InboxResult) => { Object.assign(r, { decision: 'mirar', check: null, nueva: undefined, ...mas }); r.match!.kind = 'version' }
  const como = (p: string, mas: Partial<InboxResult> = {}) => conGuardado(B(p), sinComparar(mas), () => planElegidos(d, [B(p)])).map((y) => [y.como, y.motivo])
  expect(como('Dos.mp3', { kbps: 128 })).toEqual([['peor', 'por el formato']]) // tu FLAC por un MP3
  expect(como('Uno.flac')).toEqual([['no-se-sabe', null]]) // al revés no se afirma nada
  expect(como('Uno.flac', { ext: 'mp3', codec: 'mp3', kbps: 56 })).toEqual([['peor', 'por el formato']]) // el tuyo es de 96
  expect(como('Uno.flac', { ext: 'mp3', codec: 'mp3', kbps: 80 })).toEqual([['no-se-sabe', null]])
})

it('la nota, el formato y los kbps del tuyo son los de hoy, no los del día en que se revisó', () => {
  const de = conGuardado(B('Uno.flac'), (r) => Object.assign(r.match!, { grade: null, kbps: 7, ext: 'ogg' }), () => planElegidos(d, [B('Uno.flac')])[0].tuya)
  const hoy = lib.db.prepare('SELECT f.ext, f.kbps, a.grade FROM files f JOIN analysis a ON a.file_id = f.id WHERE f.id = ?').get(unoId) as object
  expect(de).toEqual({ ...hoy })
})

it('mostrar lo de hoy no cambia lo guardado, ni lo que decide PAILA, ni lo que haría el modo automático', () => {
  // el día que se revisó tu tema no tenía nota; hoy sí
  conGuardado(B('Uno.flac'), (r) => { r.match!.grade = null; r.check!.oldGrade = null }, () => {
    const todo = () => JSON.stringify([lib.db.prepare('SELECT path, result FROM inbox_items ORDER BY path').all(), flow.results(B()), flow.plan(B()), ['Uno.flac', 'Dos.mp3', 'Tres.flac'].map((n) => flow.autoItem(B(), B(n)))])
    const antes = todo(), rs = conNombreDelTuyo(lib.db, flow.results(B())), decide = (xs: InboxResult[]) => xs.map((x) => [x.name, x.decision])
    expect(rs.find((x) => x.name === 'Uno.flac')!.match!.grade).toBe('F')
    expect(decide(rs)).toEqual(decide(flow.results(B())))
    expect(todo()).toBe(antes)
  })
})

it('dos archivos para el mismo tema: ninguno va hasta que quede uno solo', async () => {
  fs.copyFileSync(B('Uno.flac'), B('Uno otra vez.flac'))
  await flow.evaluate(B('Uno otra vez.flac'))
  const plan = planElegidos(d, [B('Uno.flac'), B('Uno otra vez.flac')])
  expect(plan.map((x) => x.noVa)).toEqual([expect.stringMatching(/dos archivos|two files/), expect.stringMatching(/dos archivos|two files/)])
  // y si alguien los mandara igual, tampoco
  const r = await cambiarElegidos(d, B(), plan.map((x) => ({ ...x, noVa: null })))
  expect([r.hechos, r.failed.length]).toEqual([0, 2])
  fs.rmSync(B('Uno otra vez.flac'))
})

it('lo que cambió desde que se mostró no se toca', async () => {
  const plan = planElegidos(d, [B('Dos.mp3')])
  const ahora = new Date(Date.now() - 5000), id = idOf('Disco/Dos.flac'), antes = lib.db.prepare('SELECT mtime FROM files WHERE id = ?').get(id) as { mtime: number }
  fs.utimesSync(B('Dos.mp3'), ahora, ahora)
  const r = await cambiarElegidos(d, B(), plan)
  expect([r.hechos, r.failed.length, fs.existsSync(M('Disco/Dos.flac'))]).toEqual([0, 1, true])
  expect(lib.db.prepare('SELECT mtime FROM files WHERE id = ?').get(id)).toEqual(antes)
  await flow.evaluate(B('Dos.mp3'), { force: true })
})

it('reemplaza los elegidos (también el peor, si lo confirmaste), pasa el nuevo, no repite y se deshace', async () => {
  const [u, dd] = [idOf('Disco/Uno.mp3'), idOf('Disco/Dos.flac')], original = sha(M('Disco/Dos.flac'))
  const plan = planElegidos(d, [B('Uno.flac'), B('Dos.mp3'), B('Tres.flac')])
  const r = await cambiarElegidos(d, B(), plan)
  expect(r).toEqual({ hechos: 2, failed: [] }) // el que no se podía ni se intenta: ya se había dicho
  expect([fs.existsSync(M('Disco/Uno.flac')), fs.existsSync(M('Disco/Uno.mp3')), fs.existsSync(M('Disco/Dos.mp3')), fs.existsSync(M('Disco/Dos.flac'))]).toEqual([true, false, true, false])
  expect(fs.readdirSync(path.join(B(), 'usados')).sort()).toEqual(['Dos.mp3', 'Uno.flac'])
  expect(replacer.list().map((x) => x.fileId).sort()).toEqual([u, dd].sort())
  // otra vez el mismo pedido (doble clic): no hace nada más
  const otra = await cambiarElegidos(d, B(), plan)
  expect([otra.hechos, otra.failed.length, replacer.list().length]).toEqual([0, 2, 2])
  // el nuevo, con el plan de siempre
  const pasa = add.plan(flow.results(B()), B(), [B('Cuatro.flac')]), p = await add.apply(pasa, [B('Cuatro.flac')])
  expect([p.added, p.failed, fs.existsSync(path.join(dir, 'M', ...pasa.items[0].rel.split('/')))]).toEqual([1, [], true])
  // y vuelve atrás
  for (const x of replacer.list()) replacer.undo(x.id)
  expect([fs.existsSync(M('Disco/Uno.mp3')), sha(M('Disco/Dos.flac')), fs.existsSync(M('Disco/Dos.mp3'))]).toEqual([true, original, false])
}, 60_000)

/** Los temas de antes, otra vez en la Bandeja y revisados (después de deshacer). */
const otraVez = async () => { await lib.analyze(real, ffmpeg, 2); for (const n of ['Uno.flac', 'Dos.mp3']) { fs.copyFileSync(path.join(dir, 'guardado', 'Un disco', n), B(n)); await flow.evaluate(B(n), { force: true }) } }
const deshacer = () => { for (const x of replacer.list()) try { replacer.undo(x.id) } catch { /* ya estaba deshecho */ } }

/** Lo mismo, con guardar los ZIP ya usados fallando siempre. */
const conZipRoto = async (f: () => Promise<void>) => {
  await otraVez()
  const roto = vi.spyOn(flow, 'retireZips').mockRejectedValue(new Error('disco lleno'))
  try { await f() } finally { roto.mockRestore(); deshacer() }
}
const DISCO_LLENO = [expect.stringMatching(/disco lleno/)]
it('si falla guardar un ZIP ya usado, «Reemplazar todos» y pasar dicen igual lo que hicieron', () => conZipRoto(async () => {
  const todos = await flow.apply(B(), { replace: flow.plan(B()).replace.filter((x) => x.fileId === unoId), reject: [], rekordbox: 0 })
  expect([todos.replaced, todos.failed.map((x) => x.error)]).toEqual([1, DISCO_LLENO])
  const uno = path.join(dir, 'Bandeja', 'Suelto.flac'); fs.copyFileSync(path.join(dir, 'src', '4.flac'), uno); await flow.evaluate(uno)
  const plan = add.plan(flow.results(path.dirname(uno)), path.dirname(uno), [uno]), p = await flow.addToMusic(path.dirname(uno), add, plan, [uno])
  expect([p.added, p.failed.map((x) => x.error)]).toEqual([1, DISCO_LLENO])
}), 60_000)

it('y reemplazar los elegidos, también', () => conZipRoto(async () => {
  const r = await cambiarElegidos(d, B(), planElegidos(d, [B('Dos.mp3')]))
  expect([r.hechos, r.failed.map((x) => x.error)]).toEqual([1, DISCO_LLENO])
}), 60_000)

it('si reemplaza pero no puede guardar el que llegó, cuenta como hecho y lo dice: en «Reemplazar todos», Sonido y los elegidos', async () => {
  const dice = [expect.stringMatching(/^Se reemplazó bien\. El archivo que llegó no se pudo mover/)]
  const conTomado = async (f: () => Promise<[number, string[]]>) => {
    await otraVez()
    const tomado = vi.spyOn(flow, 'moveDone').mockRejectedValue(Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' }))
    try { expect(await f()).toEqual([1, dice]); expect(fs.existsSync(B('Uno.flac'))).toBe(true) } finally { tomado.mockRestore(); deshacer(); lib.db.prepare('DELETE FROM inbox_ignored').run() }
  }
  await conTomado(async () => { const r = await flow.apply(B(), { replace: flow.plan(B()).replace.filter((x) => x.fileId === unoId), reject: [], rekordbox: 0 }); return [r.replaced, r.failed.map((x) => x.error)] })
  await conTomado(async () => { const r = await cambiarElegidos(d, B(), planElegidos(d, [B('Uno.flac')])); return [r.hechos, r.failed.map((x) => x.error)] })
  await conTomado(async () => {
    proponerDeLaBandeja(lib.db, flow, B())
    const props = propuestas(lib.db, 'reemplazo').filter((p) => p.fileId === unoId), r = await aplicarReemplazos({ ...d, carpeta: () => B() }, props)
    return [r.hechos, r.failed.map((x) => x.error)]
  })
}, 60_000)

it('ese archivo no se vuelve a ofrecer ni a aplicar solo, tampoco después de deshacer', async () => {
  await otraVez()
  const enLaBandeja = () => flow.plan(B()).replace.filter((x) => x.fileId === unoId).length
  expect([enLaBandeja(), flow.autoItem(B(), B('Uno.flac')) != null]).toEqual([1, true])
  const tomado = vi.spyOn(flow, 'moveDone').mockRejectedValue(new Error('EBUSY'))
  try { await flow.apply(B(), { replace: flow.plan(B()).replace.filter((x) => x.fileId === unoId), reject: [], rekordbox: 0 }) } finally { tomado.mockRestore() }
  deshacer(); await lib.analyze(real, ffmpeg, 2); await flow.evaluate(B('Uno.flac'), { force: true })
  expect([fs.existsSync(B('Uno.flac')), flow.results(B()).find((x) => x.name === 'Uno.flac')?.decision, enLaBandeja(), flow.autoItem(B(), B('Uno.flac'))]).toEqual([true, 'reemplazar', 0, null])
  lib.db.prepare('DELETE FROM inbox_ignored').run()
}, 60_000)

it('si el tuyo está abierto en otro programa, lo dice con palabras y no toca nada', async () => {
  await otraVez()
  const abierto = vi.spyOn(replacer, 'replace').mockRejectedValue(Object.assign(new Error("EBUSY: resource busy or locked, rename 'C:/x' -> 'C:/y'"), { code: 'EBUSY' }))
  try {
    const r = await cambiarElegidos(d, B(), planElegidos(d, [B('Uno.flac')]))
    expect([r.hechos, r.failed.map((x) => x.error), fs.existsSync(B('Uno.flac'))]).toEqual([0, [expect.stringMatching(/^Está abierto en otro programa/)], true])
  } finally { abierto.mockRestore() }
}, 60_000)

it('si se cancela, frena, lo dice y lo que no llegó a hacer queda como estaba', async () => {
  await otraVez()
  const temas = () => fotoDeMusica().filter((f) => !f.startsWith('_PAILA')), antes = temas() // sin la papelera
  let k = 0
  const r = await cambiarElegidos(d, B(), planElegidos(d, [B('Uno.flac'), B('Dos.mp3')]), { cancelled: () => k++ > 0 })
  expect([r.hechos, r.cancelado, r.sinHacer, fs.existsSync(B('Dos.mp3'))]).toEqual([1, true, 1, true])
  deshacer()
  expect(temas()).toEqual(antes)
}, 60_000)
