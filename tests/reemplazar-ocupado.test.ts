// Reemplazar con el lugar ocupado (27/12, uso real): en la misma carpeta están el MP3 y el FLAC del mismo tema y llega otro FLAC. La Bandeja
// ofrecía cambiar el MP3 por el nuevo, que iba a parar justo donde está el FLAC: nunca podía andar y se decía recién al apretar. Ahora la
// ventana lo sabe de entrada (core/reemplazo-destino.ts, la misma cuenta del nombre que usa el reemplazo) y la Bandeja dice que ya lo
// tenés en FLAC. En una tanda, ese falla con su motivo y los demás siguen. Con audio generado, en una carpeta temporal.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { Inbox } from '@paila/core/inbox'
import { Wanted } from '@paila/core/wanted'
import { InboxFlow } from '@paila/core/inboxflow'
import { Replacer, describeCandidate } from '@paila/core/replace'
import { aplicarReemplazos, proponerDeLaBandeja } from '@paila/core/sonido-reemplazos'
import { propuestas } from '@paila/core/propuestas'
import { destinoDe } from '@paila/core/reemplazo-destino'
import { analyzeFile, analyzePrints } from '@paila/core/analysis/analyze'
import type { AnalysisRunner } from '@paila/core/analysis/pool'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const ffprobe = findFfprobe()!
const real: AnalysisRunner = { full: analyzeFile, prints: analyzePrints }
const SONG_A = "0.3*sin(2*PI*(220+110*gte(mod(t,4),2))*t)+0.2*sin(2*PI*330*t)*lt(mod(t,3),1.5)+0.1*sin(2*PI*523*t)*gte(mod(t,5),2.5)"
const SONG_B = "0.3*sin(2*PI*(294+98*gte(mod(t,3),1))*t)+0.2*sin(2*PI*370*t)*lt(mod(t,2),1)+0.1*sin(2*PI*440*t)*gte(mod(t,7),3)"

let dir: string, lib: Library, inbox: Inbox, flow: InboxFlow, replacer: Replacer, wanted: Wanted, mp3: number, flac: number, otro: number
const M = (rel: string) => path.join(dir, 'M', ...rel.split('/'))
const B = (rel: string) => path.join(dir, 'Bandeja', ...rel.split('/'))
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
const NUEVO = 'Katy Perry - I Kissed A Girl.flac'
const TODO = { keepTags: true, keepCover: true }

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-ocupado-'))
  const A = master('A', SONG_A), Bm = master('B', SONG_B)
  const katy = { artist: 'Katy Perry', title: 'I Kissed A Girl' }
  derive(A, M('Pop/I Kissed A Girl.mp3'), ['-b:a', '96k'], katy)
  derive(A, M('Pop/I Kissed A Girl.flac'), [], katy)
  derive(Bm, M('Pop/Otro.mp3'), ['-b:a', '96k'], { artist: 'Los Otros', title: 'Otro' })
  lib = new Library(path.join(dir, 'paila.db'), ffprobe)
  await lib.addRoot(path.join(dir, 'M'), [{ rel: '', kind: 'musica' }])
  await lib.scan()
  await lib.analyze(real, ffmpeg, 2)
  derive(A, B(NUEVO), ['-compression_level', '1'], katy)
  derive(Bm, B('Los Otros - Otro.flac'), [])
  const rootPath = (rid: number) => lib.roots().find((r) => r.id === rid)?.path ?? null
  replacer = new Replacer(lib.db, rootPath, ffprobe, ffmpeg)
  wanted = new Wanted(lib.db)
  inbox = new Inbox(lib.db, ffprobe, path.join(dir, 'work'), ffmpeg, wanted, rootPath)
  flow = new InboxFlow(lib.db, inbox, wanted, replacer, { ffprobe, describe: (f) => describeCandidate(real, ffprobe, ffmpeg, f), inRekordbox: () => [] })
  mp3 = idOf('Pop/I Kissed A Girl.mp3'); flac = idOf('Pop/I Kissed A Girl.flac'); otro = idOf('Pop/Otro.mp3')
  for (const f of await inbox.expand([B('')])) await flow.evaluate(f)
}, 240_000)
afterAll(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('el nombre de destino, en una sola cuenta', () => {
  it('con el nombre del tema o con el del archivo nuevo; la extensión que ya tenía queda como estaba escrita', () => {
    expect(destinoDe('Pop/Tema.mp3', '/b/Otro nombre.FLAC', true)).toBe('Pop/Tema.flac')
    expect(destinoDe('Pop/Tema.mp3', '/b/Otro nombre.FLAC', false)).toBe('Pop/Otro nombre.flac')
    expect(destinoDe('Tema.Mp3', '/b/x.mp3', true)).toBe('Tema.Mp3')
    expect(destinoDe('Tema.v2.mp3', '/b/x.flac', true)).toBe('Tema.v2.flac')
  })
})

describe('mp3 y flac del mismo nombre, y llega otro flac', () => {
  it('la Bandeja lo empareja con el MP3 y dice que ya lo tenés en FLAC, con su nota', () => {
    const r = flow.cached(B(NUEVO))!
    expect(r.decision).toBe('reemplazar')
    expect(r.match?.fileId).toBe(mp3)
    expect(r.otra).toMatchObject({ fileId: flac, ext: 'flac', rel: 'Pop/I Kissed A Girl.flac' })
    expect(r.otra?.grade).toMatch(/^A/)
    expect(flow.cached(B('Los Otros - Otro.flac'))!.otra).toBeNull() // el que no tiene otra copia, no dice nada
  })

  it('lo propuesto en Sonido y en Aplicar también lo dice', () => {
    expect(proponerDeLaBandeja(lib.db, flow, B(''))).toBe(2)
    const frase = (id: number) => propuestas(lib.db, 'reemplazo').find((p) => p.fileId === id)!.dato.frase
    expect(frase(mp3)).toMatch(/\. También lo tenés en FLAC \(A\+?\)$/)
    expect(frase(otro)).not.toContain('También')
  })

  it('lo soltado en la ventana, igual', async () => {
    const [it0] = await inbox.inspect([B(NUEVO)], { includeIgnored: true })
    expect([it0.match?.fileId, it0.otra?.fileId]).toEqual([mp3, flac])
  })

  it('no se guarda: si esa otra copia ya no está, deja de decirlo; lo revisado antes de saberlo se revisa de nuevo', () => {
    lib.db.prepare("UPDATE files SET trashed_at = '2026-12-27' WHERE id = ?").run(flac)
    try { expect(flow.cached(B(NUEVO))!.otra).toBeNull() } finally { lib.db.prepare('UPDATE files SET trashed_at = NULL WHERE id = ?').run(flac) }
    const fila = lib.db.prepare('SELECT result FROM inbox_items WHERE path = ?').get(B(NUEVO)) as { result: string }
    const { iguales, ...viejo } = JSON.parse(fila.result) as { iguales: number[] }
    expect(iguales).toEqual([flac])
    lib.db.prepare('UPDATE inbox_items SET result = ? WHERE path = ?').run(JSON.stringify(viejo), B(NUEVO))
    try { expect(flow.cached(B(NUEVO))).toBeNull() } finally { lib.db.prepare('UPDATE inbox_items SET result = ? WHERE path = ?').run(fila.result, B(NUEVO)) }
  })

  it('la ventana sabe de entrada que el lugar está ocupado, por quién y que suena igual; con el otro nombre hay lugar', () => {
    const l = replacer.lugares(mp3, B(NUEVO))
    expect(l.mismoNombre).toMatchObject({ name: 'I Kissed A Girl.flac', ext: 'flac', propio: false, tema: { id: flac, suenaIgual: true } })
    expect(l.mismoNombre?.tema?.grade).toMatch(/^A/)
    expect(l.nombreNuevo).toBeNull()
    // comparado con el FLAC: es su propio lugar, no está ocupado
    expect(replacer.lugares(flac, B(NUEVO)).mismoNombre).toBeNull()
    expect(replacer.lugares(otro, B('Los Otros - Otro.flac'))).toEqual({ mismoNombre: null, nombreNuevo: null })
  })

  it('un archivo que no es un tema de la biblioteca se dice como tal; el mismo tema con otras mayúsculas, también', () => {
    fs.writeFileSync(M('Pop/Otro.flac'), 'no es de PAILA')
    try { expect(replacer.lugares(otro, B('Los Otros - Otro.flac')).mismoNombre).toEqual({ name: 'Otro.flac', ext: 'flac', propio: false, tema: null }) } finally { fs.rmSync(M('Pop/Otro.flac')) }
    const distingue = !fs.existsSync(M('Pop/OTRO.mp3')) // un disco que distingue mayúsculas: ahí es otro lugar, y está libre
    const l = replacer.lugares(otro, B('OTRO.mp3'))
    expect(l.mismoNombre).toBeNull()
    if (distingue) expect(l.nombreNuevo).toBeNull()
    else expect(l.nombreNuevo).toMatchObject({ propio: true, tema: null })
  })

  it('lo que dice la ventana es lo que hace el reemplazo: ocupado, no lo cambia y no toca nada', async () => {
    await expect(replacer.replace(mp3, B(NUEVO), { ...TODO, sameName: true })).rejects.toThrow('Ya existe un archivo llamado I Kissed A Girl.flac en esa carpeta: no se reemplazó')
    expect([M('Pop/I Kissed A Girl.mp3'), M('Pop/I Kissed A Girl.flac'), B(NUEVO)].map((f) => fs.existsSync(f))).toEqual([true, true, true])
  })

  it('en una tanda, ese falla con su motivo y los demás se reemplazan igual', async () => {
    const props = propuestas(lib.db, 'reemplazo').sort((a) => (a.fileId === mp3 ? -1 : 1)) // el ocupado, primero
    const r = await lib.ops.run('test', () => aplicarReemplazos({ db: lib.db, flow, replacer, wanted, carpeta: () => B('') }, props))
    expect(r.hechos).toBe(1)
    expect(r.failed.map((f) => [f.p.fileId, f.error])).toEqual([[mp3, 'Ya existe un archivo llamado I Kissed A Girl.flac en esa carpeta: no se reemplazó']])
    expect(fs.existsSync(M('Pop/Otro.flac'))).toBe(true)
    expect([M('Pop/I Kissed A Girl.mp3'), B(NUEVO)].map((f) => fs.existsSync(f))).toEqual([true, true])
  }, 120_000)
})
