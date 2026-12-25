// Lo que escribe un programa de afuera (ffmpeg, mpv) llega de a pedazos, y un pedazo puede terminar en la mitad de una letra
// acentuada (en UTF-8 ocupa dos o más bytes). Si cada pedazo se pasa a texto por separado, esa letra sale rota («Canci��n»): pasaba
// en las etiquetas que lee el análisis (E193, 24/12), en los motivos de error y en los avisos de mpv. Acá, programas de mentira que
// cortan la letra al medio a propósito, por los caminos de verdad; y un control de que ningún lugar del proyecto junte texto así.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const falso = vi.hoisted(() => ({ guion: '', modo: '' }))
vi.mock('node:child_process', async (importar) => {
  const cp = await importar<typeof import('node:child_process')>()
  const spawn = ((cmd: string, args: string[], opts: object) =>
    cmd === 'programa-de-mentira' ? cp.spawn(process.execPath, [falso.guion, falso.modo, ...args], opts) : cp.spawn(cmd, args, opts)) as typeof cp.spawn
  return { ...cp, spawn, default: { ...cp, spawn } }
})
const { analyzeFile } = await import('@paila/core/analysis/analyze')
const { correrFfmpeg } = await import('@paila/core/sinavance')
const { Mpv } = await import('@paila/core/mpv')
type MpvEvent = import('@paila/core/mpv').MpvEvent

// El programa de mentira: escribe hasta la mitad de la «ó» (su primer byte), espera, y sigue. Así los dos bytes llegan en pedazos distintos.
const GUION = `
const fs = require('fs'), net = require('net')
const [modo, ...args] = process.argv.slice(2)
const partir = (texto) => { const b = Buffer.from(texto, 'utf8'), k = b.indexOf(0xc3) + 1; return [b.subarray(0, k), b.subarray(k)] }
const deAPedazos = (escribir, texto, despues) => { const [a, b] = partir(texto); escribir(a); setTimeout(() => { escribir(b); despues() }, 150) }
if (modo === 'analisis') {
  const dijo = "Input #0, mp3, from 'tema.mp3':\\n  Metadata:\\n    title           : Canción\\n  Duration: 00:00:01.00\\nOutput #0, f32le, to 'pipe:1':\\n"
  deAPedazos((b) => fs.writeSync(2, b), dijo, () => { fs.writeSync(1, Buffer.alloc(44100 * 8)); process.exit(0) })
} else if (modo === 'falla') {
  deAPedazos((b) => fs.writeSync(2, b), 'tema de la canción.mp3: Invalid data found when processing input\\n', () => process.exit(1))
} else if (modo === 'dice') {
  deAPedazos((b) => fs.writeSync(1, b), 'title=Canción\\n', () => process.exit(0))
} else if (modo === 'mpv') {
  const canal = args.find((a) => a.startsWith('--input-ipc-server=')).slice('--input-ipc-server='.length)
  net.createServer((s) => { s.on('error', () => {}); deAPedazos((b) => s.write(b), JSON.stringify({ event: 'property-change', name: 'media-title', data: 'Canción' }) + '\\n', () => {}) }).listen(canal)
}
`
let dir: string
beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-pedazos-')); falso.guion = path.join(dir, 'falso.cjs'); fs.writeFileSync(falso.guion, GUION) })
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('una letra acentuada partida entre dos pedazos llega entera', () => {
  it('en las etiquetas que el análisis lee de ffmpeg', async () => {
    falso.modo = 'analisis'
    const r = await analyzeFile({ ffmpeg: 'programa-de-mentira', file: path.join(dir, 'tema.mp3'), ext: 'm4a', lossless: false, sampleRate: 44100, bits: null, channels: 2, duration: 1, withDj: false, withPrints: false })
    expect(r.meta.title).toBe('Canción')
  })
  it('en el motivo cuando ffmpeg falla', async () => {
    falso.modo = 'falla'
    const e = await correrFfmpeg('programa-de-mentira', ['-i', 'x', '-'], (c) => `ffmpeg ${c}`).then(() => null, (x: Error) => x)
    expect(e?.message).toBe('tema de la canción.mp3: Invalid data found when processing input')
  })
  it('en lo que ffmpeg contesta por su salida común', async () => {
    falso.modo = 'dice'
    expect(await correrFfmpeg('programa-de-mentira', ['-i', 'x', '-'], (c) => `ffmpeg ${c}`)).toBe('title=Canción\n')
  })
  it('en los avisos de mpv', async () => {
    falso.modo = 'mpv'
    const avisos: MpvEvent[] = []
    const mpv = new Mpv('programa-de-mentira', (e) => avisos.push(e), () => {})
    await mpv.start('auto', { pipe: process.platform === 'win32' ? `\\\\.\\pipe\\paila-pedazos-${process.pid}` : path.join(dir, 'mpv.sock') })
    try { await vi.waitFor(() => expect(avisos.length).toBe(1), 5000) } finally { await mpv.stop() }
    expect(avisos[0].data).toBe('Canción')
  })
})

// Ningún lugar junta texto pasando cada pedazo por separado: el que lee texto de un programa (o de un canal) lo pide ya como texto,
// con `.setEncoding(…)` pegado al `.on('data', …)`, que guarda el medio carácter hasta que llega el resto.
describe('nadie pasa a texto los pedazos de a uno', () => {
  const RAIZ = path.resolve(__dirname, '..')
  const archivos: string[] = []
  const juntar = (d: string) => {
    for (const e of fs.readdirSync(path.join(RAIZ, d), { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name === 'dist' || e.name === 'out' || e.name === 'recursos') continue
      const rel = `${d}/${e.name}`
      if (e.isDirectory()) juntar(rel)
      else if (/\.(ts|tsx|mjs|cjs|js)$/.test(e.name)) archivos.push(rel)
    }
  }
  for (const d of ['packages', 'apps', 'scripts']) juntar(d)
  /** Lo que hace con cada pedazo es de texto: lo suma a un texto, lo convierte o lo mete en una plantilla. */
  const comoTexto = (n: string, cuerpo: string) => new RegExp(`\\+=\\s*${n}\\b(?!\\.)|\\+\\s*${n}\\s*\\)|String\\(${n}\\)|\\b${n}\\.toString\\(|\\$\\{${n}\\}|JSON\\.parse\\(${n}\\b|\\b${n}\\.(?:match|split|slice|indexOf|trim)\\(`).test(cuerpo)
  /** Los que reciben el pedazo sin leerlo (solo avisan que llegó algo) o lo guardan como bytes. */
  const SIN_LEER = ['v.avanzo']

  function sueltos(rel: string): string[] {
    const s = fs.readFileSync(path.resolve(RAIZ, rel), 'utf8'), mal: string[] = []
    for (const m of s.matchAll(/\.(?:on|once|addListener)\(\s*['"]data['"]\s*,\s*/g)) {
      const antes = s.slice(Math.max(0, m.index - 60), m.index), resto = s.slice(m.index + m[0].length)
      const renglon = s.slice(0, m.index).split('\n').length
      const flecha = resto.match(/^(?:async\s*)?\(?\s*(\w+)?\s*(?::\s*([\w.]+))?\s*\)?\s*=>/)
      if (/\.setEncoding\([^()]*\)\s*$/.test(antes)) {
        // pedido como texto: el que lo recibe lo tiene que decir (`d: string`). Así, pedirle texto a una salida de bytes (el sonido
        // crudo, una imagen: se arruinan sin avisar) no pasa los tipos, porque lo que se hace con bytes no se puede hacer con un texto
        if (/\.tsx?$/.test(rel) && flecha?.[1] && flecha[2] !== 'string') mal.push(`${rel}:${renglon} (setEncoding sin «: string»)`)
        continue
      }
      if (!flecha) { // una función con nombre: no se ve qué hace con el pedazo
        const nombre = resto.match(/^[\w.]+(?:\([^()]*\))?/)?.[0] ?? '?'
        if (!SIN_LEER.includes(nombre)) mal.push(`${rel}:${renglon} (${nombre})`)
        continue
      }
      if (!flecha[1]) continue // no mira el pedazo
      // el cuerpo: hasta el cierre del renglón si es de uno, o hasta el `})` con la misma sangría
      const sangria = s.slice(0, m.index).split('\n').pop()!.match(/^\s*/)![0]
      const fin = resto.search(new RegExp(`\\n${sangria}\\}\\)`))
      const unRenglon = resto.slice(0, resto.indexOf('\n'))
      const cuerpo = /\{\s*$/.test(unRenglon) && fin > 0 ? resto.slice(0, fin) : unRenglon
      if (comoTexto(flecha[1], cuerpo.slice(flecha[0].length))) mal.push(`${rel}:${renglon}`)
    }
    return mal
  }

  it('en packages, apps y scripts', () => {
    // Si este test te frenó: `p.stderr.setEncoding('utf8').on('data', (d: string) => …)`. Si son bytes de verdad (audio, una imagen),
    // guardalos como Buffer y pasalos a texto recién cuando estén todos juntos.
    expect(archivos.length).toBeGreaterThan(400)
    expect(archivos.flatMap(sueltos)).toEqual([])
  })
  it('el control ve los casos que tiene que ver', () => {
    const probar = (codigo: string) => { const f = path.join(dir, 'caso.ts'); fs.writeFileSync(f, codigo); return sueltos(path.relative(RAIZ, f).replace(/\\/g, '/')).length }
    expect(probar("p.stderr.on('data', (d) => { err += d })")).toBe(1)
    expect(probar("p.stderr.on('data', (d: Buffer) => { err = (err + d).slice(-100) })")).toBe(1)
    expect(probar("p.stdout.on('data', (b: Buffer) => {\n  out += b.toString('utf8')\n})")).toBe(1)
    expect(probar("p.stdout.on('data', leer)")).toBe(1)
    expect(probar("s.on('data', (d) => this.read(d.toString('utf8')))")).toBe(1)
    expect(probar("p.stderr.setEncoding('utf8').on('data', (d: string) => { err += d })")).toBe(0)
    expect(probar("p.stdout.on('data', (c: Buffer) => partes.push(c))")).toBe(0)
    expect(probar("p.stdout.on('data', (c: Buffer) => {\n  pesa += c.length\n  partes.push(c)\n})")).toBe(0)
    // una salida de bytes a la que se le pide texto: el que recibe sigue diciendo que son bytes, o no dice nada
    expect(probar("p.stdout.setEncoding('utf8').on('data', (c: Buffer) => chunks.push(c))")).toBe(1)
    expect(probar("p.stdout.setEncoding('utf8').on('data', (c) => chunks.push(c))")).toBe(1)
    expect(probar("p.stdout.setEncoding('utf8').on('data', () => avisar())")).toBe(0)
  })
})
