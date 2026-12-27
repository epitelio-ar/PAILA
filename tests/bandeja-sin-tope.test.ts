// Lo que vigila la Bandeja no tiene un corte que esconda llegadas (core/inbox.ts, `expand`). Desde la primera Bandeja había un
// tope de 800 archivos que contaba también los temas que ya eran tuyos: con 900 temas escaneados en `NAPIA/aaa/` y una llegada en
// `NAPIA/zzz/`, no la veía la Bandeja ni la sumaba el escaneo, y nada lo decía (revisión del 25/12). Acá: esa cuenta, miles de
// llegadas de verdad sin fila (con el tiempo y sin dejar a PAILA sin contestar), el único tope que queda (lo arrastrado a la
// ventana), que se dice, y los ZIP uno adentro del otro: el que no se abre se dice y el de afuera no pasa a `usados` como
// terminado mientras adentro quede algo sin abrir o sin usar. Archivos de mentira y ZIP de verdad.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { Inbox, ListaIncompleta, TAR } from '@paila/core/inbox'
import { TOPE_ARRASTRADO, vistazo } from '@paila/core/inbox-vistazo'
import { InboxFlow } from '@paila/core/inboxflow'
import { InboxWatcher } from '@paila/core/inboxwatch'
import { Replacer } from '@paila/core/replace'
import { Wanted } from '@paila/core/wanted'
import { ZIPS_ANIDADOS, carpetasDe, ladoSinFila, ponerBandeja } from '@paila/core/llegada'
import { idioma, ponerIdioma } from '@paila/shared/idioma'

const ffprobe = findFfprobe()!
let dir = '', lib: Library, inbox: Inbox
const M = (rel = '') => path.join(dir, 'M', ...rel.split('/').filter(Boolean))
const poner = (rel: string, texto: string) => { fs.mkdirSync(path.dirname(M(rel)), { recursive: true }); fs.writeFileSync(M(rel), texto) }
const rootPath = (rid: number) => lib.roots().find((r) => r.id === rid && r.available)?.path ?? null
async function armar(temas: Record<string, string>) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-sintope-'))
  fs.mkdirSync(M('NAPIA'), { recursive: true })
  for (const [rel, texto] of Object.entries(temas)) poner(rel, texto)
  lib = new Library(path.join(dir, 'paila.db'), ffprobe)
  await lib.addRoot(M(), [{ rel: '', kind: 'musica' }])
  await lib.scan()
  inbox = new Inbox(lib.db, ffprobe, path.join(dir, 'work'), null, new Wanted(lib.db), rootPath)
  ponerBandeja(lib.db, M('NAPIA'), carpetasDe(lib.roots())); inbox.llegadas.olvidar()
}
afterEach(() => { lib?.close(); if (dir) fs.rmSync(dir, { recursive: true, force: true }); dir = '' })
const rels = (fs_: string[]) => fs_.map((f) => path.relative(M(), f).split(path.sep).join('/'))
const conFila = () => new Set((lib.db.prepare('SELECT rel_path AS rel FROM files').all() as { rel: string }[]).map((r) => r.rel))
/** Cuánto estuvo PAILA sin contestar, como mucho, mientras corría `fn` (un reloj que tendría que sonar cada 5 ms). */
async function sinTrabarse<T>(fn: () => Promise<T>): Promise<{ r: T; ms: number; trabada: number }> {
  let antes = performance.now(), trabada = 0
  const reloj = setInterval(() => { const ya = performance.now(); trabada = Math.max(trabada, ya - antes); antes = ya }, 5)
  const t0 = performance.now()
  try { const r = await fn(); trabada = Math.max(trabada, performance.now() - antes); return { r, ms: performance.now() - t0, trabada } } finally { clearInterval(reloj) }
}
/** Un ZIP de verdad con lo que hay en `carpeta`. */
const zip = (destino: string, carpeta: string) => execFileSync(TAR, ['-a', '-c', '-f', destino, '-C', carpeta, ...fs.readdirSync(carpeta)])
/** `niveles` ZIP uno adentro del otro, con un tema en el de más adentro; devuelve el de afuera. */
function anidados(niveles: number, nombre = 'z'): string {
  const arma = path.join(dir, `arma-${nombre}`)
  let adentro = path.join(arma, 'n0'); fs.mkdirSync(adentro, { recursive: true }); fs.writeFileSync(path.join(adentro, `${nombre} tema.mp3`), `un tema de ${nombre}`)
  let ultimo = ''
  for (let n = niveles; n >= 1; n--) {
    const sig = path.join(arma, `c${n}`); fs.mkdirSync(sig, { recursive: true })
    ultimo = path.join(sig, `${nombre}${n}.zip`); zip(ultimo, adentro); adentro = sig
  }
  return ultimo
}

describe('lo que vigila la Bandeja no tiene un corte que esconda llegadas', () => {
  it('con 900 temas tuyos ya escaneados en la carpeta, la llegada del final se ve en la Bandeja y el escaneo no la suma', async () => {
    await armar(Object.fromEntries(Array.from({ length: 900 }, (_, i) => [`NAPIA/aaa/tema ${String(i).padStart(4, '0')}.mp3`, `tema ${i}`])))
    poner('NAPIA/zzz/llegada.mp3', 'lo nuevo')
    const lista = rels(await inbox.expand([M('NAPIA')]))
    expect(lista).toHaveLength(901)
    expect(lista).toContain('NAPIA/zzz/llegada.mp3')
    await lib.scan(); inbox.llegadas.olvidar()
    // la invariante: ni de los dos lados ni en ninguno. Sin fila, es una llegada, y la Bandeja la tiene en su lista
    expect(conFila().has('NAPIA/zzz/llegada.mp3')).toBe(false)
    expect(ladoSinFila(inbox.llegadas.foto(), M('NAPIA/zzz/llegada.mp3'))).toBe('llegada')
    expect(rels(await inbox.expand([M('NAPIA')]))).toContain('NAPIA/zzz/llegada.mp3')
  }, 120_000)

  it('3.000 llegadas sin fila en 60 carpetas: la Bandeja las lista todas, quien vigila las revisa todas, y PAILA sigue contestando', async () => {
    await armar({ 'Rock/uno.mp3': 'uno' })
    for (let c = 0; c < 60; c++) for (let i = 0; i < 50; i++) poner(`NAPIA/lista ${String(c).padStart(2, '0')}/tema ${i}.mp3`, `c${c} t${i}`)
    const viejo = new Date(Date.now() - 60_000)
    const m = await sinTrabarse(() => inbox.expand([M('NAPIA')]))
    expect(m.r).toHaveLength(3000)
    for (const f of m.r) fs.utimesSync(f, viejo, viejo) // ya terminaron de bajarse
    // ningún escaneo las suma, y todas siguen siendo llegadas
    await lib.scan(); inbox.llegadas.olvidar()
    expect(conFila().size).toBe(1)
    const vistos = new Set<string>()
    const w = new InboxWatcher({ handle: async (f) => { vistos.add(f); await new Promise((r) => setImmediate(r)) /* revisar un archivo lee el disco */ }, list: (p) => inbox.expand(p), canWork: () => true })
    const v = await sinTrabarse(async () => { w.start(M('NAPIA')); await new Promise((r) => setTimeout(r, 100)); await w.idle(100_000) })
    w.stop()
    expect(vistos.size).toBe(3000)
    console.log(`[medición] listar 3.000 llegadas: ${m.ms.toFixed(0)} ms (sin contestar, como mucho ${m.trabada.toFixed(0)} ms) · vigilar y poner en cola 3.000: ${v.ms.toFixed(0)} ms (sin contestar, como mucho ${v.trabada.toFixed(0)} ms)`)
    expect(m.trabada).toBeLessThan(1000)
    expect(v.trabada).toBeLessThan(1000)
  }, 180_000)

  it('el único tope que queda es el de lo arrastrado a la ventana, y se dice en la lista', async () => {
    await armar({ 'Rock/uno.mp3': 'uno' })
    for (let i = 0; i < 12; i++) poner(`suelto/tema ${i}.mp3`, `t${i}`)
    const e = await inbox.expand([M('suelto')], { tope: 5 }).catch((x: unknown) => x)
    expect(e).toBeInstanceOf(ListaIncompleta)
    expect((e as ListaIncompleta).archivos).toHaveLength(5)
    expect((e as ListaIncompleta).cortada).toMatch(/más de 5 archivos/)
    expect(await inbox.expand([M('suelto')])).toHaveLength(12) // sin pedirlo, no hay tope
    expect(await inbox.expand([M('suelto')], { tope: 12 })).toHaveLength(12) // justo los que hay: no se cortó nada y no dice que sí
    // el vistazo de lo arrastrado pide su tope y pone el aviso como un renglón más, en el idioma de la persona
    const pedido: unknown[] = []
    const falso = Object.assign(Object.create(inbox) as Inbox, { expand: async (p: string[], o?: { tope?: number }) => { pedido.push(o?.tope); return inbox.expand(p, { tope: 2 }) } })
    const antes = idioma()
    try {
      for (const [id, frase] of [['es', /Son más de 2 archivos: se muestran los primeros 2/], ['en', /There are more than 2 files: the first 2 are shown/]] as const) {
        ponerIdioma(id)
        const items = await vistazo(falso, [M('suelto')], { includeIgnored: true })
        expect(items).toHaveLength(3)
        expect(items.find((i) => i.path === M('suelto'))?.note).toMatch(frase)
      }
    } finally { ponerIdioma(antes) }
    expect(pedido).toEqual([TOPE_ARRASTRADO, TOPE_ARRASTRADO])
  }, 60_000)
})

describe('ZIP uno adentro del otro', () => {
  const flujo = () => new InboxFlow(lib.db, inbox, new Wanted(lib.db), new Replacer(lib.db, rootPath, ffprobe, ''), { ffprobe, describe: async () => { throw new Error('no hace falta') }, inRekordbox: () => [] })
  const listar = async () => { try { return { archivos: await inbox.expand([M('NAPIA')]), e: null } } catch (e) { if (!(e instanceof ListaIncompleta)) throw e; return { archivos: e.archivos, e } } }

  it(`más de ${ZIPS_ANIDADOS}: el de más adentro no se abre, se dice, y el de afuera no pasa a usados como terminado`, async () => {
    await armar({ 'Rock/uno.mp3': 'uno' })
    fs.copyFileSync(anidados(ZIPS_ANIDADOS + 1), M('NAPIA/z1.zip'))
    const { archivos, e } = await listar()
    expect(archivos).toEqual([])
    expect(e?.zips.map((z) => path.basename(z.ruta))).toEqual([`z${ZIPS_ANIDADOS + 1}.zip`])
    expect(e?.message).toMatch(/adentro de otros 3: PAILA no abre tantos/)
    // quien vigila lo muestra en la Bandeja
    const w = new InboxWatcher({ handle: async () => {}, list: (p) => inbox.expand(p), canWork: () => true })
    w.start(M('NAPIA')); await new Promise((r) => setTimeout(r, 300)); await w.idle(); const dicho = w.error; w.stop()
    expect(dicho).toMatch(/z4\.zip: Es un ZIP adentro de otros 3/)
    await flujo().retireZips(M('NAPIA'))
    expect(fs.existsSync(M('NAPIA/z1.zip'))).toBe(true)
    expect(fs.existsSync(M('NAPIA/usados/z1.zip'))).toBe(false)
    expect(fs.existsSync(inbox.zipDir(M('NAPIA/z1.zip')))).toBe(true) // y lo abierto sigue ahí, con el ZIP que falta abrir
  }, 60_000)

  it('dos, con el tema de adentro todavía sin usar: el de afuera se queda; usado el tema, pasa a usados y no queda nada abierto', async () => {
    await armar({ 'Rock/uno.mp3': 'uno' })
    fs.copyFileSync(anidados(2, 'y'), M('NAPIA/y1.zip'))
    const { archivos, e } = await listar()
    expect(e).toBeNull()
    expect(archivos.map((f) => path.basename(f))).toEqual(['y tema.mp3'])
    const f = flujo()
    await f.retireZips(M('NAPIA'))
    expect(fs.existsSync(M('NAPIA/y1.zip'))).toBe(true) // antes se retiraba: su carpeta abierta no tiene audio, el audio está en la del ZIP de adentro
    expect(fs.existsSync(archivos[0])).toBe(true)
    fs.rmSync(archivos[0]) // el tema se usó (pasó a tu música)
    await f.retireZips(M('NAPIA'))
    expect(fs.existsSync(M('NAPIA/usados/y1.zip'))).toBe(true)
    expect(fs.readdirSync(path.join(dir, 'work'))).toEqual([])
  }, 60_000)
})
