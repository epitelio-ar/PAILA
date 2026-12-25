// Un reemplazo quedó a medias y PAILA espera para terminarlo sola (E211, segunda mirada). La copia nueva la tiene tomada DE VERDAD otro
// programa (un ffmpeg que la lee despacio; en Mac, bloqueada). Mientras espera: nada más toca ese tema, vaciar la papelera no se lleva el original, y al
// terminar saca solo la copia que dejó aquel intento, nunca otro archivo que la persona haya puesto ahí.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { bloquearEnMac } from './archivo-tomado'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const otroPrograma = vi.hoisted(() => ({ toma: null as string | null, procesos: [] as import('node:child_process').ChildProcess[], bloqueos: [] as (() => void)[] }))
vi.mock('@paila/core/probe', async (importar) => {
  const real = await importar<typeof import('@paila/core/probe')>()
  const { SinAvance } = await import('@paila/core/sinavance')
  return { ...real, probe: async (f: string, p: string) => {
    if (p !== otroPrograma.toma) return real.probe(f, p)
    if (process.platform === 'darwin') { otroPrograma.bloqueos.push(bloquearEnMac(p)); throw new SinAvance() }
    const otro = spawn(ffmpeg, ['-nostdin', '-nostats', '-v', 'info', '-re', '-i', p, '-f', 'null', '-'], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
    otroPrograma.procesos.push(otro)
    // hasta que lo diga él («Input #0»: ya la tiene abierta). Antes se miraba cambiándole el nombre un instante: si ffmpeg la buscaba
    // justo ahí, no la encontraba, se iba, y la prueba seguía con el archivo libre (pasó el 25/12, con la PC cargada)
    await new Promise<void>((r, no) => {
      let dicho = ''
      otro.stderr.on('data', (d) => { dicho = (dicho + d).slice(-4000); if (dicho.includes('Input #0')) r() })
      otro.once('error', no); otro.once('exit', () => no(new Error(`el otro programa se fue sin tomar el archivo: ${dicho}`)))
    })
    throw new SinAvance()
  } }
})
const { Library } = await import('@paila/core/library')
const { findFfprobe } = await import('@paila/core/probe')
const { recover } = await import('@paila/core/recovery')
const { Replacer } = await import('@paila/core/replace')
const { Changes } = await import('@paila/core/changes')
const { Organizer } = await import('@paila/core/organizer')
const { Trash } = await import('@paila/core/trash')
const { Playlists } = await import('@paila/core/playlists')
const { purgeTrash, trashUsage } = await import('@paila/core/purge')

const ffprobe = findFfprobe()!, opts = { keepTags: false, keepCover: false, sameName: true }
let base: string
const libs: InstanceType<typeof Library>[] = []
const soltar = async () => {
  otroPrograma.toma = null
  for (const f of otroPrograma.bloqueos.splice(0)) f()
  await Promise.all(otroPrograma.procesos.splice(0).map((p: ChildProcess) => new Promise<void>((r) => { if (p.exitCode != null || p.signalCode != null) r(); else { p.once('exit', () => r()); p.kill() } })))
}
const tono = (hz: number, seg: number, out: string) => execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${hz}:duration=${seg}`, '-metadata', 'artist=Fulano', '-metadata', `title=T${hz}`, out])
beforeAll(() => { base = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-espera-')); for (const ext of ['mp3', 'wav']) tono(880, 600, path.join(base, `nuevo.${ext}`)) })
afterEach(soltar)
afterAll(() => { for (const l of libs) l.close(); fs.rmSync(base, { recursive: true, force: true }) })

async function setup() {
  const root = path.join(fs.mkdtempSync(path.join(base, 'e-')), 'M')
  fs.mkdirSync(root); tono(440, 2, path.join(root, 'a.mp3'))
  const lib = new Library(path.join(path.dirname(root), 'paila.db'), ffprobe)
  libs.push(lib)
  await lib.addRoot(root, [{ rel: '', kind: 'musica' }]); await lib.scan()
  const rootPath = () => root, id = lib.tracks()[0][0] as number, at = (rel: string) => path.join(root, rel)
  const rep = new Replacer(lib.db, rootPath, ffprobe, ffmpeg)
  return {
    lib, id, root, rootPath, at, rep, roots: () => lib.roots() as never,
    /** Un reemplazo que falla con la copia nueva tomada por otro programa. */
    trabar: async (ext: 'mp3' | 'wav') => { otroPrograma.toma = at(`a.${ext}`); const e = await rep.replace(id, path.join(base, `nuevo.${ext}`), opts).catch((x: Error) => x) as Error; otroPrograma.toma = null; return e.message },
    terminar: async () => (await recover(lib.db, { rootPath, ffmpeg })).items.at(-1)!,
    abiertas: () => (lib.db.prepare('SELECT COUNT(*) AS n FROM op_journal WHERE recovered_at IS NULL').get() as { n: number }).n,
    enBase: () => (lib.db.prepare('SELECT rel_path AS rel, size FROM files WHERE id = ?').get(id) as { rel: string; size: number }),
    papelera: () => (fs.readdirSync(at('_PAILA/papelera'), { recursive: true }) as string[]).filter((f) => /\.(mp3|wav)$/.test(f)).map((f) => at(path.join('_PAILA', 'papelera', f))),
  }
}
const igual = (f: string, b: Buffer) => fs.existsSync(f) && fs.readFileSync(f).equals(b)
const A_MEDIAS = /quedó algo a medias/

describe('con la copia nueva tomada por otro programa', () => {
  it('otra extensión: el original vuelve enseguida y la copia nueva se saca cuando la sueltan', async () => {
    const x = await setup(), antes = fs.readFileSync(x.at('a.mp3'))
    expect(await x.trabar('wav')).toMatch(/a tiempo/)
    expect([igual(x.at('a.mp3'), antes), fs.existsSync(x.at('a.wav')), x.abiertas()]).toEqual([true, true, 1])
    expect(await x.terminar()).toMatchObject({ result: 'sin-terminar' })
    await soltar()
    await x.terminar()
    expect([igual(x.at('a.mp3'), antes), fs.existsSync(x.at('a.wav')), x.abiertas()]).toEqual([true, false, 0])
  })
  it('mismo nombre: el original queda a salvo y vuelve cuando la sueltan, también si PAILA se cierra y se abre en el medio', async () => {
    const x = await setup(), antes = fs.readFileSync(x.at('a.mp3'))
    expect(await x.trabar('mp3')).toMatch(/a tiempo.*vuelve a probar sola/)
    expect(x.papelera().map((p) => igual(p, antes))).toEqual([true])
    x.lib.close()
    await soltar()
    const lib2 = new Library(path.join(path.dirname(x.root), 'paila.db'), ffprobe); libs.splice(libs.indexOf(x.lib), 1, lib2)
    expect((await recover(lib2.db, { rootPath: x.rootPath, ffmpeg })).items.at(-1)).toMatchObject({ result: 'vuelto-atras' })
    expect(igual(x.at('a.mp3'), antes)).toBe(true)
    expect(x.papelera()).toHaveLength(1) // la copia nueva, a la papelera: no se borra
  })
})

describe('mientras PAILA espera para terminar un reemplazo', () => {
  it.each([['mismo nombre, el original espera en la papelera', 'mp3'], ['otra extensión, el original ya volvió', 'wav']] as const)('ninguna otra acción toca ese tema: lo dice, y después se puede (%s)', async (_n, ext) => {
    const x = await setup(), ch = new Changes(x.lib.db, (i) => x.lib.trackPath(i), ffmpeg), org = new Organizer(x.lib.db, x.rootPath)
    const trash = new Trash(x.lib.db, x.rootPath, new Playlists(x.lib.db, (i) => x.lib.trackPath(i)))
    // de antes: un reemplazo y un cambio de tags que salieron bien (se podrían deshacer)
    const otro = path.join(path.dirname(x.root), 'otro.mp3'); tono(660, 3, otro)
    const previo = await x.rep.replace(x.id, otro, opts)
    ch.stage([x.id], 'genre', 'Tango'); const tanda = await ch.apply()
    expect(tanda.failed).toEqual([])
    const antes = fs.readFileSync(x.at('a.mp3')), base0 = x.enBase()
    await x.trabar(ext)
    await soltar() // la soltaron, y PAILA todavía no volvió a probar
    const enSuLugar = fs.readFileSync(x.at('a.mp3'))
    ch.stage([x.id], 'title', 'Otro título')
    const plan = org.plan({ rule: '%artista%/%titulo%', dest: 'Bib' })
    const motivos = {
      reemplazar: await x.rep.replace(x.id, path.join(base, 'nuevo.mp3'), opts).then(() => 'SE HIZO', (e: Error) => e.message),
      convertir: await x.rep.replace(x.id, path.join(base, 'nuevo.wav'), opts).then(() => 'SE HIZO', (e: Error) => e.message),
      tags: (await ch.apply()).failed[0]?.error ?? 'SE HIZO',
      mover: (await org.apply(plan)).failed[0]?.error ?? 'SE HIZO',
      papelera: (await trash.trash([x.id], 'Duplicados')).failed[0]?.error ?? 'SE HIZO',
      deshacerReemplazo: (() => { try { x.rep.undo(previo.replacementId); return 'SE HIZO' } catch (e) { return (e as Error).message } })(),
      deshacerTags: (await ch.undo(tanda.batchId!)).failed[0]?.error ?? 'SE HIZO',
    }
    // con el mismo nombre, a los tags los frena antes un chequeo más viejo: en su lugar está la copia nueva, no el archivo que se miró
    for (const [que, m] of Object.entries(motivos)) expect(m, que).toMatch(que === 'tags' && ext === 'mp3' ? /cambió.*no se tocó/ : A_MEDIAS)
    expect([igual(x.at('a.mp3'), enSuLugar), x.enBase()]).toEqual([true, base0])
    expect(await x.terminar()).toMatchObject({ result: ext === 'mp3' ? 'vuelto-atras' : 'no-hecho' })
    expect([igual(x.at('a.mp3'), antes), x.abiertas()]).toEqual([true, 0])
    // ahora sí: el nuevo queda, la base dice lo mismo que el disco y deshacer devuelve el original de verdad
    const r = await x.rep.replace(x.id, path.join(base, `nuevo.${ext}`), opts), nuevo = fs.readFileSync(path.join(base, `nuevo.${ext}`))
    await x.terminar()
    expect(x.enBase()).toEqual({ rel: `a.${ext}`, size: nuevo.length })
    expect(igual(x.at(`a.${ext}`), nuevo)).toBe(true)
    x.rep.undo(r.replacementId)
    expect(igual(x.at('a.mp3'), antes)).toBe(true)
  })

  it('vaciar la papelera deja el original y dice por qué; el resto se vacía, y eso también cuando se resuelve', async () => {
    const x = await setup(), antes = fs.readFileSync(x.at('a.mp3'))
    await x.trabar('mp3')
    const suelto = x.at('_PAILA/papelera/2026-01-01_00-00-00_tanda-9_abcd/viejo.mp3')
    fs.mkdirSync(path.dirname(suelto), { recursive: true }); fs.writeFileSync(suelto, 'x')
    const vaciar = () => purgeTrash(x.lib.db, x.roots, trashUsage(x.lib.db, x.roots).folders.map((f) => f.key))
    const r = vaciar()
    expect(r).toMatchObject({ deleted: 1, failed: [], kept: [{ rel: expect.stringMatching(/reemplazo-.*\/a\.mp3$/), why: expect.stringMatching(/a medias/) }] })
    expect(x.papelera().map((p) => igual(p, antes))).toEqual([true])
    await soltar()
    expect(await x.terminar()).toMatchObject({ result: 'vuelto-atras' })
    expect(igual(x.at('a.mp3'), antes)).toBe(true)
    expect(vaciar()).toMatchObject({ deleted: 1, kept: [], failed: [] }) // la copia nueva que había quedado ahí
    expect([igual(x.at('a.mp3'), antes), x.papelera()]).toEqual([true, []])
  })
})

describe('al terminarlo, si en el lugar de la copia nueva hay otro archivo', () => {
  it('otra extensión: el archivo de la persona no se toca, y se dice', async () => {
    const x = await setup(), antes = fs.readFileSync(x.at('a.mp3'))
    await x.trabar('wav')
    await soltar()
    tono(300, 5, x.at('a.wav')) // la persona borró la copia a medias y puso la suya
    const suyo = fs.readFileSync(x.at('a.wav'))
    const r = await x.terminar()
    expect(r.message).toMatch(/quedó como estaba.*"a\.wav" no es la copia que había dejado PAILA: no se tocó/)
    expect([igual(x.at('a.mp3'), antes), igual(x.at('a.wav'), suyo), x.abiertas()]).toEqual([true, true, 0])
  })
  it('mismo nombre: no se toca, el original sigue en la papelera y se dice dónde', async () => {
    const x = await setup(), antes = fs.readFileSync(x.at('a.mp3'))
    await x.trabar('mp3')
    await soltar()
    tono(300, 5, x.at('a.mp3'))
    const suyo = fs.readFileSync(x.at('a.mp3')), r = await x.terminar()
    expect(r).toMatchObject({ result: 'revisar', message: expect.stringMatching(/hay otro archivo.*El original está entero en _PAILA\/papelera\/.*reemplazo-/) })
    expect([igual(x.at('a.mp3'), suyo), x.papelera().map((p) => igual(p, antes))]).toEqual([true, [true]])
  })
  it('si el original ya no está en ningún lado, no dice «quedó como estaba» ni saca lo único que hay', async () => {
    const x = await setup()
    await x.trabar('mp3')
    await soltar()
    fs.rmSync(x.papelera()[0]) // borrado a mano, desde Windows
    expect(await x.terminar()).toMatchObject({ result: 'revisar', message: expect.stringMatching(/No se encuentra el original/) })
    expect(fs.existsSync(x.at('a.mp3'))).toBe(true)
  })
})
