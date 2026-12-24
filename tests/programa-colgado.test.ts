// Tres cortes por falta de avance que no tenían prueba propia (E211): los tags de WMA, la comparación al recortar un MP3 y la tapa chica.
// El «ffmpeg» colgado es un node que no hace nada (o que escribe un pedazo de su archivo de salida y se queda): no informa, no sale.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

const colgar = vi.hoisted(() => ({ si: null as null | ((args: string[]) => boolean), escribe: false, lanzados: [] as { pid?: number; kill: () => boolean; exitCode: number | null }[], falso: '' }))
vi.mock('node:child_process', async (importar) => {
  const cp = await importar<typeof import('node:child_process')>()
  const spawn = ((cmd: string, args: string[], opts: object) => {
    if (/ffmpeg/i.test(cmd) && colgar.si?.(args)) {
      const p = cp.spawn(process.execPath, [colgar.falso, colgar.escribe ? 'escribe' : 'calla', ...args], opts)
      colgar.lanzados.push(p)
      return p
    }
    return cp.spawn(cmd, args, opts)
  }) as typeof cp.spawn
  return { ...cp, spawn, default: { ...cp, spawn } }
})
const { SinAvance } = await import('@paila/core/sinavance')
const { writeAsfTags } = await import('@paila/core/asftags')
const { trimToFile } = await import('@paila/core/trimfile')
const { readTags } = await import('@paila/core/tagio')
const { coverThumb } = await import('../apps/paila/electron/media')
const { REINTENTO_MS } = await import('../apps/paila/ui/src/thumbs')
const { Library } = await import('@paila/core/library')
const { findFfprobe } = await import('@paila/core/probe')
const { Changes } = await import('@paila/core/changes')

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const ffprobe = findFfprobe()!
const TOPE = 3000
let dir: string
const sha = (f: string) => fs.readFileSync(f).toString('base64')
const comoTermina = (p: Promise<unknown>, ms = TOPE * 8) => Promise.race([p.then((v) => ['bien', v] as const, (e: unknown) => ['error', e] as const), new Promise<readonly ['colgado', null]>((r) => setTimeout(() => r(['colgado', null]), ms))])

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-colgado-'))
  colgar.falso = path.join(dir, 'falso.cjs')
  // 'escribe': deja medio archivo en su salida (lo último de los argumentos) y se queda con él abierto
  fs.writeFileSync(colgar.falso, "const fs=require('fs');const a=process.argv.slice(2);const sal=a[a.length-1];if(a[0]==='escribe'&&sal!=='-'&&!/^pipe:/.test(sal)){const fd=fs.openSync(sal,'w');fs.writeSync(fd,Buffer.alloc(5000,7))}setInterval(()=>{},1<<30)")
  vi.stubEnv('PAILA_SIN_AVANCE_MS', String(TOPE))
})
afterEach(() => { colgar.si = null; colgar.escribe = false; for (const p of colgar.lanzados.splice(0)) if (p.exitCode == null) p.kill() })
afterAll(() => { vi.unstubAllEnvs(); fs.rmSync(dir, { recursive: true, force: true }) })

const wma = (f: string) => execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', '-c:a', 'wmav2', '-b:a', '128k', '-metadata', 'title=Dia de sol', f])

describe('tags de WMA con el programa colgado', () => {
  it.each([['callado', false], ['con medio archivo escrito', true]])('writeAsfTags %s: se corta, no toca el archivo y no deja el re-empaquetado', async (_n, escribe) => {
    const f = path.join(dir, `a-${escribe}.wma`); wma(f)
    const antes = sha(f)
    colgar.si = () => true; colgar.escribe = escribe
    const t0 = Date.now()
    const [como, e] = await comoTermina(writeAsfTags(ffmpeg, f, { title: 'Otro' }))
    expect(como).toBe('error')
    expect(e).toBeInstanceOf(SinAvance)
    expect((e as Error).message).toMatch(/a tiempo/)
    expect(Date.now() - t0).toBeGreaterThan(TOPE) // no antes del tope
    expect(sha(f)).toBe(antes)
    expect(fs.existsSync(`${f}.reempaquetado.wma`)).toBe(false)
    expect(colgar.lanzados.every((p) => p.exitCode != null || (p as { signalCode?: string | null }).signalCode != null)).toBe(true) // no quedó vivo
  })

  it('por el camino entero (Cambios pendientes → Aplicar): falla con el motivo, el WMA queda byte a byte, sin temporales ni anotación abierta, y después se puede', async () => {
    const m = path.join(dir, 'M'); fs.mkdirSync(m); wma(path.join(m, 'tema.wma'))
    const lib = new Library(path.join(dir, 'wma.db'), ffprobe)
    try {
      await lib.addRoot(m, [{ rel: '', kind: 'musica' }]); await lib.scan()
      const id = (lib.db.prepare('SELECT id FROM files').get() as { id: number }).id
      const ch = new Changes(lib.db, (i) => lib.trackPath(i), ffmpeg)
      const antes = sha(path.join(m, 'tema.wma'))
      ch.stage([id], 'title', 'Otro título')
      // solo el re-empaquetado se cuelga (su salida termina en .reempaquetado.wma); las huellas andan
      colgar.si = (a) => /reempaquetado\.wma$/.test(a[a.length - 1]); colgar.escribe = true
      const [como, r] = await comoTermina(ch.apply(), TOPE * 12)
      expect(como).toBe('bien')
      const res = r as { failed: { error: string }[]; done?: unknown }
      expect(res.failed).toHaveLength(1)
      expect(res.failed[0].error).toMatch(/a tiempo/)
      expect(res.failed[0].error).not.toMatch(/dañado|EPERM|EBUSY/)
      expect(sha(path.join(m, 'tema.wma'))).toBe(antes)
      expect((lib.db.prepare('SELECT COUNT(*) AS n FROM op_journal').get() as { n: number }).n).toBe(0)
      const sobras = (fs.readdirSync(m, { recursive: true }) as string[]).filter((x) => /reempaquetado|paila-tmp|escribiendo[\\/].+/.test(x))
      expect(sobras).toEqual([])
      expect((lib.db.prepare('SELECT title, error FROM files').get() as { title: string; error: string | null })).toEqual({ title: 'Dia de sol', error: null })
      // el disco vuelve a responder: el mismo cambio, que quedó pendiente, se aplica
      colgar.si = null
      const pend = (lib.db.prepare('SELECT COUNT(*) AS n FROM pending_changes').get() as { n: number }).n
      const lista = ch.list()
      expect((await ch.apply(lista.map((c) => c.id))).failed).toEqual([])
      expect(readTags(path.join(m, 'tema.wma')).title).toBe('Otro título')
      expect(pend).toBe(1) // lo cortado no se da por aplicado ni se pierde de la lista
    } finally { lib.close() }
  })
})

describe('recorte de MP3: la comparación con el programa colgado', () => {
  const mp3 = (f: string) => execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo:d=2', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100:duration=4', '-filter_complex', '[0:a][1:a]concat=n=2:v=0:a=1,aformat=channel_layouts=stereo', '-c:a', 'libmp3lame', '-b:a', '192k', f])
  it.each<[string, (a: string[], orig: string) => boolean]>([
    ['los dos', () => true],
    ['el que lee el original', (a, orig) => a.includes(orig)],
    ['el que lee el recortado', (a, orig) => !a.includes(orig)],
  ])('colgado %s: se corta con «a tiempo», no queda el recortado y el original no cambia', async (_n, cual) => {
    const src = path.join(dir, `s-${_n.length}.mp3`), out = path.join(dir, `o-${_n.length}.mp3`); mp3(src)
    const antes = sha(src)
    // sano primero: el recorte anda y deja el archivo
    await trimToFile(ffmpeg, src, 'mp3', 1.5, Infinity, out)
    expect(fs.statSync(out).size).toBeGreaterThan(1000)
    fs.rmSync(out)
    colgar.si = (a) => cual(a, src)
    const [como, e] = await comoTermina(trimToFile(ffmpeg, src, 'mp3', 1.5, Infinity, out))
    expect(como).toBe('error')
    expect(e).toBeInstanceOf(SinAvance)
    expect(fs.existsSync(out)).toBe(false)
    expect(sha(src)).toBe(antes)
  })
})

describe('tapa chica con el programa colgado', () => {
  it('se corta sin anotar «no trae tapa», y cuando el disco responde la tapa sale', async () => {
    const png = path.join(dir, 't.png'), f = path.join(dir, 'contapa.mp3'), tapas = path.join(dir, 'tapas')
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=300x300', '-frames:v', '1', png])
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-i', png, '-map', '0:a', '-map', '1:v', '-c:a', 'libmp3lame', '-c:v', 'png', '-disposition:v', 'attached_pic', '-id3v2_version', '3', f])
    const st = fs.statSync(f), tf = { path: f, size: st.size, mtime: st.mtimeMs, ext: 'mp3', codec: 'mp3' } as never
    // control: en otra carpeta de caché, sano, la tapa sale
    expect(await coverThumb(ffmpeg, path.join(dir, 'tapas-control'), 1, tf)).toMatch(/^data:image\/jpeg/)
    colgar.si = () => true
    const [como, v] = await comoTermina(coverThumb(ffmpeg, tapas, 1, tf))
    expect(como).toBe('bien') // no queda colgada
    expect(v).toBeUndefined() // no se pudo saber
    colgar.si = null
    vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime(Date.now() + REINTENTO_MS)
    const marcas = fs.readdirSync(tapas)
    const despues = await coverThumb(ffmpeg, tapas, 1, tf)
    vi.useRealTimers()
    expect({ marcas, despues: despues?.slice(0, 15) ?? null }).toEqual({ marcas: [], despues: 'data:image/jpeg' })
  })
})
