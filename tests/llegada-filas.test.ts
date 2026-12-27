// La fila de un tema (su historia: playlists, análisis, reemplazos) no salta a otro archivo. Con la Bandeja adentro de tu música
// hay copias del mismo nombre y tamaño que no son el tema: la usada de un reemplazo (`usados`), la que no sirvió, la que todavía
// espera. La revisión del 25/12 encontró que, al renombrar el tema a mano, el escaneo le daba la fila a la copia. Reglas
// (core/scan.ts y core/scan-llegadas.ts): un canasto no recibe nunca la fila de nadie; una llegada, solo si del lado de la
// biblioteca no hay candidato, y después de resolver toda la biblioteca; entre dos llegadas iguales, ninguna. Además: «con fila»
// se decide igual que en la Bandeja (mayúsculas y acentos), no hay tope de carpetas hacia adentro, y una ruta que ya es de una
// fila de la papelera no rompe el escaneo. Archivos de mentira; con audio, tests/llegada-reemplazo.test.ts.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { visible } from '@paila/core/db'
import { findFfprobe } from '@paila/core/probe'
import { Inbox, ListaIncompleta } from '@paila/core/inbox'
import { Wanted } from '@paila/core/wanted'
import { watchable } from '@paila/core/inboxwatch'
import { temaDeEsteArchivo } from '@paila/core/mismo-archivo'
import { alMudarBandeja, bandejaAlDia, carpetasDe, ladoSinFila, ponerBandeja } from '@paila/core/llegada'

const ffprobe = findFfprobe()!
let dir = '', raiz = 'M', lib: Library, inbox: Inbox
const M = (rel = '') => path.join(dir, raiz, ...rel.split('/').filter(Boolean))
const poner = (rel: string, texto: string) => { fs.mkdirSync(path.dirname(M(rel)), { recursive: true }); fs.writeFileSync(M(rel), texto) }
/** Una copia exacta, hasta en la fecha (como la deja el Explorador de Windows al copiar). */
const copiar = (de: string, a: string) => { fs.mkdirSync(path.dirname(M(a)), { recursive: true }); fs.copyFileSync(M(de), M(a)); const st = fs.statSync(M(de)); fs.utimesSync(M(a), st.atime, st.mtime) }
const mover = (de: string, a: string) => { fs.mkdirSync(path.dirname(M(a)), { recursive: true }); fs.renameSync(M(de), M(a)) }
const filas = () => Object.fromEntries((lib.db.prepare('SELECT id, rel_path AS rel, missing_at AS falta FROM files ORDER BY id').all() as { id: number; rel: string; falta: string | null }[]).map((r) => [r.id, r.falta ? `FALTA ${r.rel}` : r.rel]))
const visibles = () => (lib.db.prepare(`SELECT rel_path AS rel FROM files WHERE ${visible()} ORDER BY rel_path`).all() as { rel: string }[]).map((r) => r.rel)
const escanear = async () => { const s = await lib.scan(); inbox.llegadas.olvidar(); return s }
const bandeja = (d: string | null) => { const r = ponerBandeja(lib.db, d, carpetasDe(lib.roots())); inbox.llegadas.olvidar(); return r }
const enBandeja = async () => (await inbox.expand([M('NAPIA')]).catch((e: unknown) => { if (e instanceof ListaIncompleta) return e.archivos; throw e })).map((f) => path.relative(M(), f).split(path.sep).join('/')).sort()
/** Una biblioteca nueva con estos archivos ya escaneados (cada uno es un tema, con su fila). */
async function armar(temas: Record<string, string>) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-filas-')); raiz = 'M'
  fs.mkdirSync(M('NAPIA'), { recursive: true })
  for (const [rel, texto] of Object.entries(temas)) poner(rel, texto)
  lib = new Library(path.join(dir, 'paila.db'), ffprobe)
  await lib.addRoot(M(), [{ rel: '', kind: 'musica' }])
  await lib.scan()
  inbox = new Inbox(lib.db, ffprobe, path.join(dir, 'work'), null, new Wanted(lib.db), (rid) => lib.roots().find((r) => r.id === rid && r.available)?.path ?? null)
}
afterEach(() => { lib?.close(); if (dir) fs.rmSync(dir, { recursive: true, force: true }); dir = '' })
const TEMA = 'el tema, con sus bytes'

describe('la fila de un tema no salta a una copia', () => {
  it('un canasto no recibe la fila de nadie: la copia usada de un reemplazo (`usados`) o la que no sirvió, aunque se llame y pese igual', async () => {
    await armar({ 'NAPIA/lista/tema.mp3': TEMA, 'Rock/otro.mp3': 'otro tema, distinto' })
    bandeja(M('NAPIA'))
    copiar('NAPIA/lista/tema.mp3', 'NAPIA/usados/tema.mp3'); copiar('Rock/otro.mp3', 'NAPIA/no-sirvió/otro.mp3')
    mover('NAPIA/lista/tema.mp3', 'NAPIA/lista/renombrado.mp3'); mover('Rock/otro.mp3', 'Rock/renombrado.mp3')
    for (let i = 0; i < 2; i++) await escanear()
    const f = filas()
    expect(Object.values(f).filter((r) => /usados|no-sirvió/.test(r))).toEqual([])
    // cada fila sigue a su archivo renombrado (mismo tamaño y fecha: core/mismo-tema.ts), y a la copia no se la lleva nadie
    expect(Object.values(f).sort()).toEqual(['NAPIA/lista/renombrado.mp3', 'Rock/renombrado.mp3'])
  })

  it('una copia exacta que espera en la Bandeja no se queda con la fila del original que renombraste en tu música', async () => {
    await armar({ 'Rock/tema.mp3': TEMA })
    bandeja(M('NAPIA'))
    poner('NAPIA/tema.mp3', TEMA); copiar('Rock/tema.mp3', 'NAPIA/con fecha/tema.mp3')
    mover('Rock/tema.mp3', 'Rock/con otro nombre.mp3')
    // el renombrado es el mismo archivo (mismo tamaño y fecha) y se queda con su fila: para las copias no hay nada que pedir
    for (let i = 0; i < 3; i++) { await escanear(); expect(Object.values(filas())).toEqual(['Rock/con otro nombre.mp3']) }
    expect(await enBandeja()).toEqual(['NAPIA/con fecha/tema.mp3', 'NAPIA/tema.mp3'])
  })

  it('dos llegadas iguales y un tema que falta: ninguna se queda con su fila (no depende de cuál se lee primero)', async () => {
    await armar({ 'Rock/tema.mp3': TEMA })
    bandeja(M('NAPIA'))
    copiar('Rock/tema.mp3', 'NAPIA/a/tema.mp3'); copiar('Rock/tema.mp3', 'NAPIA/b/tema.mp3')
    fs.rmSync(M('Rock/tema.mp3'))
    for (let i = 0; i < 2; i++) await escanear()
    expect(filas()).toEqual({ 1: 'FALTA Rock/tema.mp3' })
    expect(await enBandeja()).toEqual(['NAPIA/a/tema.mp3', 'NAPIA/b/tema.mp3'])
  })

  it('el tema movido a mano a la Bandeja (mismo nombre, tamaño y fecha) sigue siendo ese tema; bajado de nuevo (otra fecha), es una llegada', async () => {
    await armar({ 'Rock/tema.mp3': TEMA, 'Rock/otro.mp3': 'otro, que se va a borrar' })
    bandeja(M('NAPIA'))
    mover('Rock/tema.mp3', 'NAPIA/lista/tema.mp3')
    fs.rmSync(M('Rock/otro.mp3')); poner('NAPIA/lista/otro.mp3', 'otro, que se va a borrar')
    fs.utimesSync(M('NAPIA/lista/otro.mp3'), new Date(), new Date(Date.now() + 5000))
    const s = await escanear()
    expect([Object.values(filas()).sort(), s.removed, s.phase]).toEqual([['FALTA Rock/otro.mp3', 'NAPIA/lista/tema.mp3'], 1, expect.stringContaining('1 reconectado')])
    expect(await enBandeja()).toEqual(['NAPIA/lista/otro.mp3', 'NAPIA/lista/tema.mp3']) // la lista los nombra a los dos; al revisarlos, el tuyo se saltea
  })
})

describe('«con fila» se decide igual de los dos lados: sin mirar mayúsculas ni la forma de los acentos', () => {
  it('dos temas de igual nombre y tamaño en carpetas de la Bandeja renombradas solo en mayúsculas siguen siendo los dos temas', async () => {
    await armar({ 'NAPIA/lista/uno/tema.mp3': TEMA, 'NAPIA/lista/dos/tema.mp3': TEMA, 'Rock/Disco/tema.mp3': TEMA, 'Rock/Otro/tema.mp3': TEMA })
    if (!fs.existsSync(M('NAPIA/LISTA'))) return // un disco que distingue mayúsculas: «Lista» sería otra carpeta
    bandeja(M('NAPIA'))
    mover('NAPIA/lista', 'NAPIA/lista-'); mover('NAPIA/lista-', 'NAPIA/Lista'); mover('Rock', 'rock-'); mover('rock-', 'ROCK')
    const antes = Object.keys(filas()).length
    for (let i = 0; i < 2; i++) expect((await escanear()).removed).toBe(0)
    expect(visibles()).toEqual(['NAPIA/Lista/dos/tema.mp3', 'NAPIA/Lista/uno/tema.mp3', 'ROCK/Disco/tema.mp3', 'ROCK/Otro/tema.mp3'])
    expect(Object.keys(filas())).toHaveLength(antes)
    expect(await enBandeja()).toEqual(expect.arrayContaining(['NAPIA/Lista/dos/tema.mp3']))
    // la Bandeja contesta lo mismo: es ese tema tuyo, no una llegada
    const fila = (lib.db.prepare("SELECT id FROM files WHERE rel_path = 'NAPIA/Lista/dos/tema.mp3'").get() as { id: number }).id
    expect(temaDeEsteArchivo(lib.db, M('NAPIA/Lista/dos/tema.mp3'), { raiz: (rid) => lib.roots().find((r) => r.id === rid)?.path ?? null })?.id).toBe(fila)
  })
})

describe('sin tope de carpetas hacia adentro: lo nuevo espera, esté donde esté', () => {
  const HONDO = 'NAPIA/a/b/c/d/e/f/hondo.mp3'
  it('adentro de tu música no entra solo, la Bandeja lo lista y un aviso del sistema lo toma', async () => {
    await armar({})
    bandeja(M('NAPIA'))
    poner(HONDO, 'un tema muy adentro'); fs.writeFileSync(M('NAPIA/a/b/c/d/e/hondo.zip'), 'no es un zip')
    await escanear()
    expect(visibles()).toEqual([])
    expect(lib.db.prepare('SELECT COUNT(*) AS n FROM archives').get()).toEqual({ n: 0 }) // el ZIP lo abre la Bandeja: no se cuenta dos veces
    expect(await enBandeja()).toEqual([HONDO])
    expect([watchable(M('NAPIA'), M(HONDO)), watchable(M('NAPIA'), M('NAPIA/a/b/c/d/e/hondo.zip'))]).toEqual([true, true])
    expect(ladoSinFila({ vigilada: M('NAPIA'), conocidas: [M('NAPIA')] }, M('NAPIA/a/b/c/d/e/f/descartados/x.mp3'))).toBe('apartado')
  })
  it('una carpeta que se contiene a sí misma (un enlace) no deja a la Bandeja dando vueltas', async () => {
    await armar({})
    poner('NAPIA/a/tema.mp3', 'x')
    try { fs.symlinkSync(M('NAPIA'), M('NAPIA/a/vuelta'), 'junction') } catch { return } // sin permiso para enlaces
    expect(await enBandeja()).toEqual(['NAPIA/a/tema.mp3'])
  })
})

describe('el disco de tu música aparece con otra letra', () => {
  it('lo guardado con la ruta vieja se pasa bien aunque la carpeta tenga una «İ» (en minúsculas ocupa más lugar), y quien vigila se entera', async () => {
    await armar({})
    const B = 'İstanbul'
    fs.mkdirSync(M(B)); bandeja(M(B))
    const r = lib.db.prepare('SELECT id, rel_path AS rel FROM roots').get() as { id: number; rel: string }
    lib.db.prepare('INSERT INTO inbox_added (batch, root_id, rel, src, at) VALUES (1, ?, ?, ?, ?)').run(r.id, 'Recibidos/x.mp3', M(`${B}/lista/x.mp3`), 'hoy')
    const avisos: string[] = []
    alMudarBandeja(lib.db, (d) => avisos.push(d))
    fs.renameSync(M(), path.join(dir, 'M2')); raiz = 'M2'
    lib.db.prepare('UPDATE roots SET rel_path = ? WHERE id = ?').run(`${r.rel}2`, r.id)
    await escanear() // a mitad de la sesión: el escaneo es quien lo nota
    const nueva = fs.realpathSync.native(M(B))
    expect((lib.db.prepare('SELECT src FROM inbox_added').get() as { src: string }).src).toBe(path.join(nueva, 'lista', 'x.mp3'))
    expect(avisos).toEqual([nueva])
    expect(bandejaAlDia(lib.db, carpetasDe(lib.roots()))).toBe(nueva)
    expect(avisos).toHaveLength(1) // ya está al día: no avisa de nuevo
  })
})

describe('cambiar o sacar la Bandeja', () => {
  it('avisa si la anterior estaba adentro de tu música y la nueva no la cubre: lo que esperaba ahí hay que escanearlo', async () => {
    await armar({})
    fs.mkdirSync(M('NAPIA/lista'), { recursive: true }); fs.mkdirSync(path.join(dir, 'Afuera')); fs.mkdirSync(M('Otra'))
    expect(bandeja(M('NAPIA/lista'))).toBe(false) // no había
    expect(bandeja(M('NAPIA'))).toBe(false) // la nueva la contiene: sigue esperando
    expect(bandeja(M('NAPIA'))).toBe(false) // la misma
    expect(bandeja(M('Otra'))).toBe(true)
    expect(bandeja(path.join(dir, 'Afuera'))).toBe(true)
    expect(bandeja(M('NAPIA'))).toBe(false) // la anterior estaba afuera: ahí el escaneo no llega
    expect(bandeja(null)).toBe(true)
  })
})
