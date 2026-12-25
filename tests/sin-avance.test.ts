// Un archivo o un disco que deja de responder no cuelga a PAILA (core/sinavance.ts, E211): ffmpeg y ffprobe se cortan cuando dejan de
// avanzar, no por tardar mucho; lo cortado dice la verdad (nunca «dañado»), no queda anotado como error y se vuelve a probar; y una
// conversión cortada no deja nada a medias. El archivo que se cuelga es de mentira (tests/archivo-colgado.ts).
import { execFileSync, spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { archivoLento, type ArchivoFalso } from './archivo-colgado'

// el escaneo y la Bandeja leen archivos de verdad de una carpeta: acá, estos dejan de responder
const colgados = new Set<string>()
vi.mock('@paila/core/probe', async (importar) => {
  const de = await importar<typeof import('@paila/core/probe')>()
  const { SinAvance } = await import('@paila/core/sinavance')
  return { ...de, probe: (f: string, p: string) => (colgados.has(path.basename(p)) ? Promise.reject(new SinAvance()) : de.probe(f, p)) }
})
const { findFfprobe, probe } = await import('@paila/core/probe')
const { AVISA_CADA_CUADRO, SinAvance, correrFfmpeg, vigilarAvance } = await import('@paila/core/sinavance')
const { pcmHash } = await import('@paila/core/audiohash')
const { analyzeFile, analyzePrints } = await import('@paila/core/analysis/analyze')
const { WorkerPool } = await import('@paila/core/analysis/pool')
const { convertForDj, djUnreadable } = await import('@paila/core/convert')
const { hashBefore, remuxFragmented } = await import('@paila/core/tagio')
const { decodeStereo } = await import('@paila/core/stems/correr')
const { ondaFina } = await import('../apps/paila/electron/ondafina')
const { spectrogram, waveform } = await import('../apps/paila/electron/media')
const { Library } = await import('@paila/core/library')
const { Inbox } = await import('@paila/core/inbox')
const { InboxFlow } = await import('@paila/core/inboxflow')
const { recover } = await import('@paila/core/recovery')
const { OpJournal } = await import('@paila/core/journal')

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const ffprobe = findFfprobe()!
const TOPE = 3000
let dir: string, wav: string, datos: Buffer
const abiertos: ArchivoFalso[] = []
/** `hasta`: cuánto entrega antes de callarse (a ffprobe le alcanza con poco para contestar). */
const colgado = async (hasta = 400_000) => { const a = await archivoLento(datos, { hasta }); abiertos.push(a); return a.ruta }
/** Para los sanos: con la PC cargada, ffmpeg solo tarda segundos en arrancar. */
const HOLGADO = 10_000
const holgado = () => vi.stubEnv('PAILA_SIN_AVANCE_MS', String(HOLGADO))
/** Tarda bastante más que ese tope en llegar entero, pero nunca deja de llegar. */
const lento = async (que = datos, partes = 20) => { holgado(); const a = await archivoLento(que, { cada: 800, partes }); abiertos.push(a); return a.ruta }
/** Cómo terminó, sin esperar para siempre: con el código de antes, 'colgado'. */
const comoTermina = (p: Promise<unknown>, ms = TOPE * 6) => Promise.race([p.then(() => 'bien', (e: unknown) => e), new Promise((r) => setTimeout(() => r('colgado'), ms))])
const job = (file: string) => ({ ffmpeg, file, ext: 'wav', lossless: true, sampleRate: 44100, bits: 16, channels: 2, duration: 20, withDj: false })

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-colgado-'))
  wav = path.join(dir, 'tono.wav')
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=20', '-ac', '2', wav])
  datos = fs.readFileSync(wav)
  vi.stubEnv('PAILA_SIN_AVANCE_MS', String(TOPE))
})
afterEach(async () => { vi.stubEnv('PAILA_SIN_AVANCE_MS', String(TOPE)); colgados.clear(); await Promise.all(abiertos.splice(0).map((a) => a.cerrar())) })
afterAll(() => { vi.unstubAllEnvs(); fs.rmSync(dir, { recursive: true, force: true }) })

describe.skipIf(process.platform !== 'win32')('un archivo que deja de responder', () => {
  it.each<[string, (f: string) => Promise<unknown>, number?]>([
    ['ffprobe', (f: string) => probe(ffprobe, f), 20_000],
    ['la huella del sonido', (f: string) => pcmHash(ffmpeg, f)],
    ['las huellas', (f: string) => analyzePrints({ ffmpeg, file: f, channels: 2 })],
    ['el análisis entero', (f: string) => analyzeFile(job(f))],
    ['guardar tags', (f: string) => hashBefore(ffmpeg, f)],
    ['reacomodar un M4A', (f: string) => remuxFragmented(ffmpeg, f, path.join(dir, 'reacomodado.m4a'))],
    ['separar la voz', (f: string) => decodeStereo(ffmpeg, f)],
    ['la onda de cerca', (f: string) => ondaFina(ffmpeg, path.join(dir, 'ondas'), 1, { path: f, size: 1, mtime: 1 } as never)],
    ['la onda', (f: string) => waveform(ffmpeg, path.join(dir, 'ondas'), 1, { path: f, size: 1, mtime: 1 } as never)],
    ['el espectrograma', (f: string) => spectrogram(ffmpeg, path.join(dir, 'ondas'), 2, { path: f, size: 1, mtime: 1 } as never, true, 20)],
  ])('%s se corta y dice que no se pudo leer a tiempo, no que esté dañado', async (_n, leer, hasta) => {
    const e = await comoTermina(leer(await colgado(hasta)))
    expect(e).toBeInstanceOf(/^(la onda|el espectrograma)$/.test(_n) ? Error : SinAvance) // las imágenes van directo a la pantalla
    expect((e as Error).message).toMatch(/a tiempo/)
    expect((e as Error).message).not.toMatch(/dañado|incompleto/)
  })

  it('uno lento que no deja de avanzar no se corta, aunque tarde más que el tope: da lo mismo que leerlo de una', async () => {
    const t0 = Date.now()
    const [md5, a] = await Promise.all([pcmHash(ffmpeg, await lento()), analyzeFile(job(await lento()))])
    expect(Date.now() - t0).toBeGreaterThan(HOLGADO * 1.4)
    expect(md5).toBe(await pcmHash(ffmpeg, wav))
    expect(a.decodeErrors).toBe(0)
    expect(a.prints.chromaprint).toBe((await analyzeFile(job(wav))).prints.chromaprint)
  })

  it('las huellas de un tema de 10 minutos que llega de a poco: después de los 2 primeros no sale nada hasta el final, y no se corta', async () => {
    const largo = path.join(dir, 'largo.wav')
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=600:sample_rate=8000', largo])
    const { audioMd5, chromaprint } = await analyzePrints({ ffmpeg, file: largo, channels: 1 })
    expect(await analyzePrints({ ffmpeg, file: await lento(fs.readFileSync(largo), 40), channels: 1 })).toMatchObject({ audioMd5, chromaprint })
  })

  it('los dibujos de uno lento, que salen enteros al final, tampoco se cortan', async () => {
    const f = async () => ({ path: await lento(), size: 2, mtime: 2 }) as never
    const r = await Promise.all([waveform(ffmpeg, path.join(dir, 'lentos'), 1, await f()), spectrogram(ffmpeg, path.join(dir, 'lentos'), 2, await f(), true, 20)])
    expect(r.every((x) => x.startsWith('data:image/png'))).toBe(true)
  })

  it('un programa callado que sigue escribiendo su archivo está trabajando (al cerrar un M4A, ffmpeg lo reescribe entero sin avisar)', async () => {
    const f = path.join(dir, 'crece.bin'), cortes: unknown[] = []
    holgado()
    const p = spawn(process.execPath, ['-e', `let n=0;const iv=setInterval(()=>{require('fs').appendFileSync(${JSON.stringify(f)},'x');if(++n>20)clearInterval(iv)},700)`], { windowsHide: true })
    vigilarAvance(p, (e) => cortes.push(e), async () => (await fs.promises.stat(f)).size)
    await new Promise((r) => p.once('close', r))
    expect([cortes, fs.statSync(f).size]).toEqual([[], 21])
  })

  it('recortar uno lento: descartar el principio también es avanzar, y el sonido es el mismo', async () => {
    const md5 = (f: string, antes = '') => correrFfmpeg(ffmpeg, ['-v', 'error', '-nostdin', '-i', f, '-af', `${antes}atrim=start_sample=793800`, '-f', 'md5', '-'], () => 'falló')
    expect(await md5(await lento(), `${AVISA_CADA_CUADRO},`)).toBe(await md5(wav))
  })

  it('una conversión que se cuelga: queda como fallada con el motivo, sin archivo a medias y sin tocar el tema', async () => {
    const lib = new Library(path.join(dir, 'conv.db'), ffprobe), m = path.join(dir, 'Conv'), work = path.join(dir, 'work')
    fs.mkdirSync(m)
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-i', wav, '-t', '3', '-c:a', 'libvorbis', path.join(m, 'tema.ogg')])
    try {
      await lib.addRoot(m, [{ rel: '', kind: 'musica' }]); await lib.scan()
      const ruta = await colgado(), reemplazos: string[] = []
      const p = convertForDj(lib.db, djUnreadable(lib.db).map((u) => u.id), 'mp3', () => ruta, { replace: async () => { reemplazos.push('x') } } as never, ffmpeg, ffprobe, work)
      expect(await comoTermina(p)).toBe('bien')
      const r = await p
      expect(r.converted).toBe(0)
      expect(r.failed).toEqual([{ rel: 'tema.ogg', error: expect.stringMatching(/a tiempo/) }])
      expect(reemplazos).toEqual([])
      expect(fs.readdirSync(work)).toEqual([])
      expect(fs.existsSync(path.join(m, 'tema.ogg'))).toBe(true)
    } finally { lib.close() }
  })

  it('la copia de resguardo que no responde: no se da por «no coincide» ni queda para revisar a mano; cuando responde se restaura, salvo que el tema haya cambiado', async () => {
    const lib = new Library(path.join(dir, 'rec.db'), ffprobe), m = path.join(dir, 'Rec')
    fs.mkdirSync(m); fs.copyFileSync(wav, path.join(m, 'a.wav'))
    try {
      await lib.addRoot(m, [{ rel: '', kind: 'musica' }])
      fs.copyFileSync(wav, path.join(m, 'b.wav'))
      const j = new OpJournal(lib.db), copia = path.join(dir, 'copia.wav'), roto = Buffer.concat([datos.subarray(0, 5000), Buffer.alloc(9000)]), medio = (n: string) => path.join(m, n)
      const md5 = await pcmHash(ffmpeg, wav), tuberia = await colgado()
      for (const n of ['a.wav', 'b.wav']) {
        fs.writeFileSync(medio(n), roto) // el corte lo dejó a medio escribir
        const id = j.begin({ op: 'tags', rootId: 1, fileId: null, src: n, dst: n, backup: tuberia, data: null })
        j.phase(id, 'resguardo'); j.hash(id, md5!)
      }
      const p = recover(lib.db, { rootPath: () => m, ffmpeg })
      expect(await comoTermina(p, TOPE * 12)).toBe('bien')
      const sinTerminar = expect.objectContaining({ result: 'sin-terminar', message: expect.stringMatching(/a tiempo/) })
      expect((await p).items).toEqual([sinTerminar, sinTerminar])
      expect(fs.readFileSync(medio('a.wav')).equals(roto)).toBe(true)
      // el disco vuelve a responder; mientras tanto, b.wav lo cambió la persona
      fs.writeFileSync(medio('b.wav'), 'otra cosa')
      for (const id of [1, 2]) { fs.copyFileSync(wav, copia + id); lib.db.prepare('UPDATE op_journal SET backup = ? WHERE id = ?').run(copia + id, id) }
      const cambio = expect.objectContaining({ result: 'revisar', message: expect.stringMatching(/cambió después/) })
      expect((await recover(lib.db, { rootPath: () => m, ffmpeg })).items).toEqual([expect.objectContaining({ result: 'vuelto-atras' }), cambio])
      expect(fs.readFileSync(medio('a.wav')).equals(datos)).toBe(true)
      expect(fs.readFileSync(medio('b.wav'), 'utf8')).toBe('otra cosa')
    } finally { lib.close() }
  })
})

describe('lo que no se pudo leer a tiempo se vuelve a probar', () => {
  it('el escaneo: ni con error ni perdido; avisa y el próximo lo lee. Lo que ya estaba conserva sus datos', async () => {
    holgado() // b y c se cuelgan de mentira; a se lee de verdad, y la primera vez que la Mac abre un ffprobe recién instalado lo revisa antes
    const m = path.join(dir, 'Escaneo'), lib = new Library(path.join(dir, 'esc.db'), ffprobe)
    fs.mkdirSync(m)
    const tema = (n: string, titulo: string) => execFileSync(ffmpeg, ['-v', 'error', '-y', '-i', wav, '-t', '2', '-metadata', `title=${titulo}`, path.join(m, n)])
    const filas = () => lib.db.prepare('SELECT rel_path AS rel, title, error FROM files ORDER BY rel_path').all().map((r) => ({ ...r }))
    try {
      tema('a.mp3', 'A'); tema('b.mp3', 'B')
      await lib.addRoot(m, [{ rel: '', kind: 'musica' }]); await lib.scan()
      tema('b.mp3', 'B, con otro título'); tema('c.mp3', 'C')
      colgados.add('b.mp3').add('c.mp3')
      const s = await lib.scan()
      expect(filas()).toEqual([{ rel: 'a.mp3', title: 'A', error: null }, { rel: 'b.mp3', title: 'B', error: null }])
      expect(s.warnings.join()).toMatch(/2 archivos no se pudieron leer a tiempo/)
      colgados.clear()
      expect((await lib.scan()).warnings).toEqual([])
      expect(filas().map((f) => f.title)).toEqual(['A', 'B, con otro título', 'C'])
    } finally { lib.close() }
  })

  it('el análisis: queda pendiente, con un solo aviso, sin insistir en la misma vuelta; en la siguiente se analiza', async () => {
    const m = path.join(dir, 'Analisis'), lib = new Library(path.join(dir, 'ana.db'), ffprobe)
    fs.mkdirSync(m)
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-i', wav, '-t', '2', path.join(m, 'a.mp3')])
    let intentos = 0, responde = false
    const run = { full: async (j: Parameters<typeof analyzeFile>[0]) => { intentos++; if (!responde) throw new SinAvance(); return analyzeFile(j) }, prints: analyzePrints }
    const guardado = () => lib.db.prepare('SELECT error FROM analysis').all().map((r) => ({ ...r }))
    try {
      await lib.addRoot(m, [{ rel: '', kind: 'musica' }]); await lib.scan()
      const s = await lib.analyze(run, ffmpeg, 1)
      expect([intentos, guardado(), lib.pendingAnalysis()]).toEqual([1, [], 1])
      expect(s.warnings).toEqual([expect.stringMatching(/1 tema no se pudo leer a tiempo.*queda pendiente/)])
      responde = true
      await lib.analyze(run, ffmpeg, 1)
      expect([guardado(), lib.pendingAnalysis()]).toEqual([[{ error: null }], 0])
    } finally { lib.close() }
  })

  it('el aviso cruza desde el proceso aparte del análisis sin volverse un error cualquiera', async () => {
    const script = path.join(dir, 'w.cjs')
    fs.writeFileSync(script, "const {parentPort:p}=require('node:worker_threads');p.on('message',(m)=>p.postMessage({ok:false,error:'x',sinAvance:m.job.file==='colgado'}))")
    const pool = new WorkerPool(script, 1)
    const error = (file: string) => pool.prints({ ffmpeg, file, channels: 1 }).catch((e: unknown) => e)
    expect(await error('colgado')).toBeInstanceOf(SinAvance)
    expect(await error('roto')).not.toBeInstanceOf(SinAvance)
    await pool.close()
  })

  it('la Bandeja: lo muestra con el motivo y un rato después lo revisa sola, sin que el archivo cambie', async () => {
    const lib = new Library(path.join(dir, 'ban.db'), ffprobe), f = path.join(dir, 'llego.mp3')
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-i', wav, '-t', '2', f])
    const inbox = new Inbox(lib.db, ffprobe, path.join(dir, 'ban-work'), ffmpeg)
    const flow = new InboxFlow(lib.db, inbox, null as never, null as never, { ffprobe, describe: null as never, inRekordbox: () => [] })
    try {
      colgados.add('llego.mp3')
      expect(await flow.evaluate(f)).toMatchObject({ decision: 'error', why: expect.stringMatching(/a tiempo/) })
      expect(flow.results(dir).map((r) => r.name)).toEqual(['llego.mp3'])
      colgados.clear()
      expect((await flow.evaluate(f)).decision).toBe('error') // enseguida no insiste
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 40 * 60_000)
      expect((await flow.evaluate(f)).decision).toBe('sin-pareja')
    } finally { vi.restoreAllMocks(); lib.close() }
  })

  it('la Bandeja: si nunca responde, deja de probarlo y lo dice; «Probar de nuevo» lo prueba', async () => {
    const lib = new Library(path.join(dir, 'ban2.db'), ffprobe), f = path.join(dir, 'mudo.mp3')
    fs.writeFileSync(f, 'x')
    const flow = new InboxFlow(lib.db, new Inbox(lib.db, ffprobe, path.join(dir, 'ban-work'), ffmpeg), null as never, null as never, { ffprobe, describe: null as never, inRekordbox: () => [] })
    const real = Date.now(), reloj = vi.spyOn(Date, 'now')
    try {
      colgados.add('mudo.mp3')
      const veces = new Set<string>()
      for (let i = 0; i < 48; i++) { vi.setSystemTime(real + i * 31 * 60_000); reloj.mockReturnValue(real + i * 31 * 60_000); veces.add((await flow.evaluate(f)).checkedAt) }
      expect(veces.size).toBe(16)
      expect((await flow.evaluate(f)).why).toMatch(/a tiempo.*ya no prueba cada rato/)
      expect((await flow.evaluate(f, { force: true })).why).not.toMatch(/ya no prueba/)
      // al abrir PAILA de nuevo se prueba otra vez: mientras tanto, lo guardado no dice que no
      expect(new InboxFlow(lib.db, null as never, null as never, null as never, { ffprobe, describe: null as never, inRekordbox: () => [] }).cached(f)!.why).not.toMatch(/ya no prueba/)
    } finally { colgados.clear(); vi.useRealTimers(); vi.restoreAllMocks(); lib.close() }
  })
})
