// Deshacer no pisa lo que la persona cambió después de aplicar (otro programa, u otra pantalla): ese tema queda como está, se dice por
// qué, y lo demás vuelve. Antes escribía el valor de antes encima, sin mirar. Con archivos de verdad.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { readTags, writeTags } from '@paila/core/tagio'
import { armar, ffmpeg, foto, type Bib } from './deshacer-borrado-base'

let b: Bib | null = null
afterEach(() => { b?.cerrar(); b = null })
const jpg = (dir: string, color: string) => { const f = path.join(dir, `${color}.jpg`); execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=32x32`, '-frames:v', '1', f]); return fs.readFileSync(f) }
const leer = (rel: string) => readTags(b!.M(rel), { exact: true }) as Record<string, string | null>

describe('lo que cambió la persona después de aplicar', () => {
  it('un título cambiado en otro programa queda como está; los otros temas vuelven', async () => {
    b = await armar({ copias: [] })
    const original = foto(b.M()), uno = b.id('uno.mp3'), dos = b.id('dos.mp3')
    b.changes.stage([uno, dos], 'title', 'De PAILA')
    const { tanda } = await b.aplicar()
    writeTags(b.M('Descargas/uno.mp3'), { title: 'De la persona' })
    const suyo = foto(b.M()).archivos['Descargas/uno.mp3']
    const r = await b.hist.undo('aplicar', tanda)
    expect(leer('Descargas/uno.mp3').title).toBe('De la persona')
    expect(foto(b.M()).archivos).toEqual({ ...original.archivos, 'Descargas/uno.mp3': suyo })
    expect(r).toMatchObject({ done: 1, failed: [{ rel: 'Descargas/uno.mp3', tuyo: true }] })
    expect(b.entrada(tanda)).toMatchObject({ undone: false, canUndo: true })
  })
  it('si cambió otro dato del mismo tema, vuelve lo de PAILA y lo suyo queda', async () => {
    b = await armar({ copias: [] })
    b.changes.stage([b.id('uno.mp3')], 'title', 'De PAILA')
    const { tanda } = await b.aplicar()
    writeTags(b.M('Descargas/uno.mp3'), { genre: 'Suyo' })
    expect((await b.hist.undo('aplicar', tanda)).failed).toEqual([])
    expect(leer('Descargas/uno.mp3')).toMatchObject({ title: 'Uno', genre: 'Suyo' })
  })
  it('un nombre cambiado por la persona (y visto al escanear) queda como está', async () => {
    b = await armar({ copias: [] })
    b.changes.stage([b.id('uno.mp3')], 'filename', 'De PAILA')
    const { tanda } = await b.aplicar()
    fs.renameSync(b.M('Descargas/De PAILA.mp3'), b.M('Descargas/De la persona.mp3')); await b.lib.scan()
    const r = await b.hist.undo('aplicar', tanda)
    expect([fs.existsSync(b.M('Descargas/De la persona.mp3')), r.done, r.failed[0]?.tuyo]).toEqual([true, 0, true])
  })
  it('un cover.jpg que la persona cambió no se pierde: vuelve el de antes y el suyo queda en la papelera de PAILA (como siempre)', async () => {
    b = await armar({ copias: [] })
    const uno = b.id('uno.mp3')
    b.changes.stage([uno], 'folderCover', JSON.stringify({ mime: 'image/jpeg', ref: b.changes.covers.put(jpg(b.dir, 'red')) }))
    const { tanda } = await b.aplicar(), suya = jpg(b.dir, 'blue')
    fs.writeFileSync(b.M('Descargas/cover.jpg'), suya)
    expect((await b.hist.undo('aplicar', tanda)).failed).toEqual([])
    const guardadas = (fs.readdirSync(b.M('_PAILA/papelera'), { recursive: true }) as string[]).map((f) => b!.M(`_PAILA/papelera/${f.split(path.sep).join('/')}`)).filter((f) => fs.statSync(f).isFile())
    expect([fs.existsSync(b.M('Descargas/cover.jpg')), guardadas.some((f) => fs.readFileSync(f).equals(suya))]).toEqual([false, true])
  })
  it('si la persona ya lo volvió a como estaba, no hay nada que pisar: queda deshecho', async () => {
    b = await armar({ copias: [] })
    b.changes.stage([b.id('uno.mp3')], 'title', 'De PAILA')
    const { tanda } = await b.aplicar()
    writeTags(b.M('Descargas/uno.mp3'), { title: 'Uno' })
    expect((await b.hist.undo('aplicar', tanda)).failed).toEqual([])
    expect(b.entrada(tanda).undone).toBe(true)
  })
})

describe('lo que movió la persona', () => {
  it('un tema que movió a otro lado queda ahí; lo demás vuelve, también sus datos', async () => {
    b = await armar({ copias: [] })
    const original = foto(b.M()), uno = b.id('uno.mp3')
    b.changes.stage([uno, b.id('dos.mp3')], 'genre', 'Rock nacional'); b.mover()
    const { tanda } = await b.aplicar(), donde = b.dato(uno, 'rel_path')!
    fs.mkdirSync(b.M('Mi lugar')); fs.renameSync(b.M(donde), b.M('Mi lugar/mío.mp3')); await b.lib.scan()
    const r = await b.hist.undo('aplicar', tanda), f = foto(b.M())
    expect(r.failed.map((x) => x.tuyo)).toEqual([true])
    expect(f.archivos).toEqual({ 'Mi lugar/mío.mp3': original.archivos['Descargas/uno.mp3'], 'Descargas/dos.mp3': original.archivos['Descargas/dos.mp3'], 'Otros/tres.mp3': original.archivos['Otros/tres.mp3'] })
  })
})
