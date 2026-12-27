// Un reemplazo que falla con la copia nueva tomada por otro programa (E211): el original vuelve a su lugar igual, o PAILA lo devuelve
// sola cuando la sueltan, y a la persona se le dice por qué falló de verdad, no el «EPERM» de querer limpiar.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { OpJournal } from '@paila/core/journal'
import { recover } from '@paila/core/recovery'
import { Replacer } from '@paila/core/replace'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const ffprobe = findFfprobe()!
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-trabado-')), libs: Library[] = []
afterAll(() => { for (const l of libs) l.close(); fs.rmSync(base, { recursive: true, force: true }) })
const tono = (hz: number, out: string) => execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${hz}:duration=1`, out])
async function setup() {
  const dir = fs.mkdtempSync(path.join(base, 'e-')), root = path.join(dir, 'M')
  fs.mkdirSync(root); tono(440, path.join(root, 'a.mp3'))
  const lib = new Library(path.join(dir, 'paila.db'), ffprobe)
  libs.push(lib)
  await lib.addRoot(root, [{ rel: '', kind: 'musica' }]); await lib.scan()
  return { dir, root, lib, rootPath: () => root }
}
type Env = Awaited<ReturnType<typeof setup>>
const at = (env: Env, rel: string) => path.join(env.root, rel)
const openEntries = (lib: Library) => (lib.db.prepare('SELECT COUNT(*) AS n FROM op_journal WHERE recovered_at IS NULL').get() as { n: number }).n

describe('un reemplazo que falla con la copia nueva tomada por otro programa', () => {
  // Windows no deja sacar un archivo que otro programa (un ffmpeg colgado) tiene abierto
  const tomar = (cual: string) => {
    const rm = fs.rmSync
    return vi.spyOn(fs, 'rmSync').mockImplementation((p, o) => { if (String(p) === cual) throw Object.assign(new Error('EPERM: operation not permitted, unlink'), { code: 'EPERM' }); rm(p, o) })
  }
  it.each([['con otra extensión: el original vuelve enseguida', 'nuevo.wav', 'a.wav', true], ['con el mismo nombre: vuelve cuando la sueltan', 'nuevo.mp3', 'a.mp3', false]])('%s, y se dice el motivo de verdad', async (_n, archivo, nuevo, enseguida) => {
    const env = await setup(), antes = fs.readFileSync(at(env, 'a.mp3')), cand = path.join(env.dir, archivo)
    tono(880, cand)
    const rep = new Replacer(env.lib.db, env.rootPath, ffprobe, ffmpeg), espia = tomar(at(env, nuevo))
    const paso = vi.spyOn(OpJournal.prototype, 'done').mockImplementationOnce(() => { throw new Error('no se pudo leer a tiempo') })
    try {
      const e = await rep.replace(env.lib.tracks()[0][0] as number, cand, { keepTags: false, keepCover: false, sameName: true }).catch((x: Error) => x) as Error
      expect(e.message).toMatch(/^no se pudo leer a tiempo/)
      expect(e.message).not.toMatch(/EPERM|Ya hay/)
      expect(/vuelve a probar sola/.test(e.message)).toBe(!enseguida)
      expect(fs.readFileSync(at(env, 'a.mp3')).equals(antes)).toBe(enseguida)
      expect(openEntries(env.lib)).toBe(1)
    } finally { espia.mockRestore(); paso.mockRestore() }
    await recover(env.lib.db, { rootPath: env.rootPath, ffmpeg }) // la soltaron
    expect(fs.readFileSync(at(env, 'a.mp3')).equals(antes)).toBe(true)
    if (enseguida) expect(fs.existsSync(at(env, nuevo))).toBe(false)
    expect(openEntries(env.lib)).toBe(0)
  })
})

describe('un archivo de otro aparece donde iba la copia nueva, justo mientras se reemplaza', () => {
  it.each([['con otra extensión: el original vuelve', 'nuevo.wav', 'a.wav', true], ['con el mismo nombre: el original queda en la papelera y se dice', 'nuevo.mp3', 'a.mp3', false]])('%s, y el ajeno no se pisa ni se borra', async (_n, archivo, nuevo, vuelve) => {
    const env = await setup(), antes = fs.readFileSync(at(env, 'a.mp3')), cand = path.join(env.dir, archivo)
    tono(880, cand)
    const mover = fs.renameSync
    // aparece apenas el original salió de su lugar: después de que PAILA miró que estaba libre
    const espia = vi.spyOn(fs, 'renameSync').mockImplementationOnce((a, b) => { mover(a, b); fs.writeFileSync(at(env, nuevo), 'es de otro programa') })
    const rep = new Replacer(env.lib.db, env.rootPath, ffprobe, ffmpeg)
    const e = await rep.replace(env.lib.tracks()[0][0] as number, cand, { keepTags: false, keepCover: false, sameName: true }).catch((x: Error) => x) as Error
    espia.mockRestore()
    expect(e).toBeInstanceOf(Error)
    expect(e.message).toContain(nuevo)
    expect(fs.readFileSync(at(env, nuevo), 'utf8')).toBe('es de otro programa')
    await recover(env.lib.db, { rootPath: env.rootPath, ffmpeg })
    expect(fs.readFileSync(at(env, nuevo), 'utf8')).toBe('es de otro programa')
    // el original está entero: en su lugar, o en la papelera si su lugar quedó ocupado
    const enPapelera = fs.readdirSync(at(env, '_PAILA/papelera'), { recursive: true }).map(String).filter((p) => p.endsWith('a.mp3')).map((p) => at(env, `_PAILA/papelera/${p}`))
    expect((vuelve ? fs.readFileSync(at(env, 'a.mp3')) : fs.readFileSync(enPapelera[0])).equals(antes)).toBe(true)
  })
})
