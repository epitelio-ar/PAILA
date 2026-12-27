// La carpeta de NAPIA adentro de tu música, con la Bandeja vigilándola (el autor, 25/12: «que espere en la Bandeja»). Una sola
// regla (core/llegada.ts): un archivo con fila es biblioteca; sin fila y en la carpeta vigilada, es una llegada y el escaneo no
// lo suma; si nadie la vigila, se escanea. La invariante de todo el archivo: después de cada paso, cada audio está de un solo
// lado (biblioteca, Bandeja o canasto), nunca de dos ni de ninguno, y ningún tema que ya estaba queda desaparecido ni escondido.
// Archivos de mentira (no hace falta audio: lo que se prueba es de qué lado cae cada uno). Con audio: tests/llegada-reemplazo.test.ts.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { visible } from '@paila/core/db'
import { findFfprobe } from '@paila/core/probe'
import { Inbox, ListaIncompleta } from '@paila/core/inbox'
import { Wanted } from '@paila/core/wanted'
import { InboxFlow } from '@paila/core/inboxflow'
import { InboxAdd, RECEIVED_DIR } from '@paila/core/inboxadd'
import { Replacer } from '@paila/core/replace'
import { watchable } from '@paila/core/inboxwatch'
import { bandejaAlDia, carpetasDe, conocerCarpeta, fotoDe, ladoSinFila, ponerBandeja } from '@paila/core/llegada'
import { rutaReal } from '@paila/core/ruta-real'
import { bandejaCubre, bandejaTapaRaiz } from '@paila/core/sockseek/paila'
import { leerAjuste } from '@paila/core/datos/ajustes'
import type { InboxResult } from '@paila/shared/types'

const ffprobe = findFfprobe()!
let dir: string, raiz = 'M', lib: Library, inbox: Inbox, flow: InboxFlow, add: InboxAdd
const M = (rel = '') => path.join(dir, raiz, ...rel.split('/').filter(Boolean))
const N = (rel = '') => M(`NAPIA/${rel}`)
const NO_SIRVIO_MAC = 'no-sirvió'.normalize('NFD') // como lo guarda un disco de Mac
let n = 0
/** Un archivo de mentira, cada uno de otro tamaño: así nadie se confunde con otro por el tamaño y el nombre. */
const poner = (...rels: string[]) => { for (const rel of rels) { fs.mkdirSync(path.dirname(M(rel)), { recursive: true }); fs.writeFileSync(M(rel), 'x'.repeat(100 + ++n)) } }
const rootPath = (rid: number) => lib.roots().find((r) => r.id === rid && r.available)?.path ?? null
const musica = () => carpetasDe(lib.roots())
const bandeja = (d: string | null) => { ponerBandeja(lib.db, d, musica()); inbox.llegadas.olvidar() }
const filas = () => lib.db.prepare('SELECT id, rel_path AS rel, missing_at AS falta, trashed_at AS papelera, excluded_at AS excluido FROM files ORDER BY id').all()
const visibles = () => (lib.db.prepare(`SELECT rel_path AS rel FROM files WHERE ${visible()} ORDER BY rel_path`).all() as { rel: string }[]).map((r) => r.rel.normalize('NFC'))
const zips = () => (lib.db.prepare('SELECT rel_path AS rel FROM archives WHERE missing_at IS NULL ORDER BY rel_path').all() as { rel: string }[]).map((r) => r.rel)
const idDe = (rel: string) => (lib.db.prepare('SELECT id FROM files WHERE rel_path = ?').get(rel) as { id: number } | undefined)?.id
const escanear = async () => { const s = await lib.scan(); inbox.llegadas.olvidar(); return s }
const audios = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === '_PAILA' ? [] : audios(path.join(d, e.name))) : /\.mp3$/.test(e.name) ? [path.join(d, e.name)] : []))
const rel = (abs: string) => path.relative(M(), abs).split(path.sep).join('/').normalize('NFC')

/** De qué lado está cada audio de tu música: con fila a la vista, tomado por la Bandeja, o en un canasto. `dos` y `nadie` tienen que estar vacíos. */
async function lados() {
  inbox.llegadas.olvidar()
  const vigilada = inbox.llegadas.foto().vigilada
  const lista = vigilada ? await inbox.expand([vigilada]).catch((e: unknown) => { if (e instanceof ListaIncompleta) return e.archivos; throw e }) : []
  const out = { biblioteca: [] as string[], bandeja: [] as string[], canasto: [] as string[], dos: [] as string[], nadie: [] as string[] }
  const conFila = new Set(visibles())
  for (const abs of audios(M())) {
    const fila = conFila.has(rel(abs))
    const llega = lista.some((f) => rutaReal(f) === rutaReal(abs)) && (await flow.revisar(abs)) !== null // por la ruta de verdad: en Mac la carpeta temporal es un enlace
    const canasto = !fila && !llega && inbox.llegadas.apartado(abs)
    const cuantos = Number(fila) + Number(llega) + Number(canasto)
    out[cuantos > 1 ? 'dos' : fila ? 'biblioteca' : llega ? 'bandeja' : canasto ? 'canasto' : 'nadie'].push(rel(abs))
  }
  for (const k of Object.keys(out) as (keyof typeof out)[]) out[k].sort()
  return out
}

const YA = ['NAPIA/lista/descartados/malo.mp3', 'NAPIA/lista/dos.mp3', 'NAPIA/usados/usada.mp3', 'Otro/NAPIA/otra.mp3', 'Rock/Descartados/disco.mp3', 'Rock/tres.mp3']

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-llegada-'))
  // quien ya tenía la carpeta de NAPIA escaneada: lo bueno, una copia descartada y una usada ya son temas (no se sacan ni se esconden)
  poner(...YA)
  fs.writeFileSync(N('viejo.zip'), 'no es un zip')
  lib = new Library(path.join(dir, 'paila.db'), ffprobe)
  await lib.addRoot(M(), [{ rel: '', kind: 'musica' }])
  await lib.scan()
  const wanted = new Wanted(lib.db)
  inbox = new Inbox(lib.db, ffprobe, path.join(dir, 'work'), null, wanted, rootPath)
  flow = new InboxFlow(lib.db, inbox, wanted, new Replacer(lib.db, rootPath, ffprobe, ''), { ffprobe, describe: () => Promise.reject(new Error('sin análisis')), inRekordbox: () => [] })
  add = new InboxAdd(lib.db, { rootPath })
}, 120_000)
afterAll(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('la regla, sola', () => {
  const foto = () => ({ vigilada: path.join('X:', 'M', 'NAPIA'), conocidas: [path.join('X:', 'M', 'NAPIA'), path.join('X:', 'M', 'Vieja')] })
  const lado = (r: string) => ladoSinFila(foto(), path.join('X:', 'M', ...r.split('/')))
  it('adentro de la carpeta vigilada es una llegada; afuera, biblioteca; los canastos, ni una cosa ni la otra', () => {
    expect(['NAPIA/tema.mp3', 'NAPIA/lista/tema.flac', 'NAPIA/lista/disco/cd1/tema.mp3', 'NAPIA/disco.zip'].map(lado)).toEqual(Array(4).fill('llegada'))
    expect(['Rock/tema.mp3', 'Otro/NAPIA/tema.mp3', 'NAPIA2/tema.mp3'].map(lado)).toEqual(Array(3).fill('biblioteca'))
    expect(['NAPIA/usados/a.mp3', `NAPIA/${NO_SIRVIO_MAC}/a.mp3`, 'NAPIA/NO-SIRVIÓ/a.mp3', 'NAPIA/lista/descartados/a.mp3', 'NAPIA/lista/disco/Descartados/a.mp3'].map(lado)).toEqual(Array(5).fill('apartado'))
    // una Bandeja anterior: sus canastos siguen sin entrar, y lo demás se escanea
    expect(['Vieja/usados/a.mp3', 'Vieja/x/descartados/a.mp3', 'Vieja/a.mp3', 'Vieja/x/usados/a.mp3'].map(lado)).toEqual(['apartado', 'apartado', 'biblioteca', 'biblioteca'])
  })
  it('una carpeta tuya que se llama igual en otro lado se escanea: «Rock/Descartados», «Rock/usados», «Otro/NAPIA/descartados»', () => {
    expect(['Rock/Descartados/a.mp3', 'Rock/usados/a.mp3', 'usados/a.mp3', 'Otro/NAPIA/descartados/a.mp3', 'Otro/NAPIA/usados/a.mp3'].map(lado)).toEqual(Array(5).fill('biblioteca'))
    expect(lado('NAPIA/lista/usados/a.mp3')).toBe('llegada') // `usados` solo es un canasto arriba de todo: más adentro es una carpeta cualquiera
  })
  it('lo que la Bandeja no toma no espera en ningún lado: lo ve el escaneo, como siempre', () => {
    // archivos ocultos, descargas a medias y lo que no es audio (lo hondo sí espera: no hay tope de carpetas, tests/llegada-filas.test.ts)
    expect(['NAPIA/.oculto.mp3', 'NAPIA/~$x.mp3', 'NAPIA/tema.mp3.part', 'NAPIA/tapa.jpg', 'NAPIA/.git/x.mp3'].map(lado)).toEqual(Array(5).fill('biblioteca'))
    expect(lado('NAPIA/a/b/c/d/hondo.mp3')).toBe('llegada')
    // y lo mismo dice la vigilancia de la Bandeja: es la misma regla
    const mira = (r: string) => watchable(foto().vigilada, path.join(foto().vigilada, ...r.split('/')))
    expect(['tema.mp3', 'lista/disco/cd1/tema.mp3', 'disco.zip', 'a/b/c/d/hondo.mp3'].map(mira)).toEqual([true, true, true, true])
    expect(['.oculto.mp3', 'tema.mp3.part', 'usados/a.mp3', `${NO_SIRVIO_MAC}/a.mp3`, 'lista/descartados/a.mp3', '_PAILA/a.mp3', '../afuera.mp3'].map(mira)).toEqual(Array(7).fill(false))
  })
  it('sin Bandeja no hay llegadas: todo es biblioteca, menos los canastos de las carpetas de llegada conocidas', () => {
    const sin = { ...foto(), vigilada: null }
    expect(['NAPIA/tema.mp3', 'NAPIA/usados/a.mp3', 'NAPIA/lista/descartados/a.mp3'].map((r) => ladoSinFila(sin, path.join('X:', 'M', ...r.split('/'))))).toEqual(['biblioteca', 'apartado', 'apartado'])
  })
  it('acentos guardados de otra forma (un disco de Mac): «Música» es la misma carpeta', () => {
    const nfc = path.join('X:', 'Música'), nfd = path.join('X:', 'Música'.normalize('NFD'))
    expect(nfc).not.toBe(nfd)
    expect([bandejaCubre(nfc, path.join(nfd, 'NAPIA')), bandejaCubre(nfd, nfc), bandejaTapaRaiz(nfd, [nfc])]).toEqual([true, true, true])
    expect(ladoSinFila({ vigilada: path.join(nfc, 'NAPIA'), conocidas: [path.join(nfc, 'NAPIA')] }, path.join(nfd, 'NAPIA', 'tema.mp3'))).toBe('llegada')
  })
})

describe('la Bandeja vigila la carpeta de NAPIA, adentro de tu música', () => {
  let antes: unknown[], batch: number
  it('prender la Bandeja y escanear dos veces no pierde ni esconde ningún tema que ya estaba, ni un ZIP', async () => {
    antes = filas()
    expect(visibles()).toEqual(YA)
    bandeja(N())
    expect(inbox.llegadas.foto().vigilada).toBe(fs.realpathSync.native(N()))
    for (let i = 0; i < 2; i++) expect((await escanear()).removed).toBe(0)
    expect(filas()).toEqual(antes)
    expect(zips()).toEqual(['NAPIA/viejo.zip'])
    expect(await lados()).toEqual({ biblioteca: YA, bandeja: [], canasto: [], dos: [], nadie: [] })
  })

  it('llegan temas: el escaneo no los suma, la Bandeja los toma; los canastos no entran; lo de afuera se escanea', async () => {
    poner('NAPIA/lista/nuevo.mp3', 'NAPIA/lista/disco/a.mp3', 'NAPIA/lista/descartados/trucho.mp3', 'NAPIA/usados/ya.mp3', `NAPIA/${NO_SIRVIO_MAC}/no.mp3`,
      'NAPIA/a/b/c/d/hondo.mp3', 'Rock/Descartados/otro.mp3', 'Otro/NAPIA/mas.mp3')
    fs.writeFileSync(N('nuevo.zip'), 'tampoco es un zip')
    const s = await escanear()
    const entraron = ['Otro/NAPIA/mas.mp3', 'Rock/Descartados/otro.mp3']
    expect(visibles()).toEqual([...YA, ...entraron].sort())
    expect([s.removed, s.phase]).toEqual([0, 'Último escaneo: 2 archivos nuevos o modificados'])
    expect(zips()).toEqual(['NAPIA/viejo.zip']) // el ZIP que llegó lo abre la Bandeja: no se cuenta dos veces
    expect(await lados()).toEqual({
      biblioteca: [...YA, ...entraron].sort(), bandeja: ['NAPIA/a/b/c/d/hondo.mp3', 'NAPIA/lista/disco/a.mp3', 'NAPIA/lista/nuevo.mp3'],
      canasto: ['NAPIA/lista/descartados/trucho.mp3', 'NAPIA/no-sirvió/no.mp3', 'NAPIA/usados/ya.mp3'], dos: [], nadie: [],
    })
    antes = filas()
    await escanear()
    expect(filas()).toEqual(antes) // y otra vez: nada cambia
  })

  it('«Pasar a tu Música» los ofrece y los pasa de verdad; al escanear ya son temas', async () => {
    const llegadas: InboxResult[] = []
    for (const r of ['NAPIA/lista/nuevo.mp3', 'NAPIA/lista/disco/a.mp3', 'NAPIA/lista/dos.mp3']) { const x = await flow.revisar(M(r)); if (x) llegadas.push({ ...x, decision: 'sin-pareja' }) }
    expect(llegadas.map((r) => r.name)).toEqual(['nuevo.mp3', 'a.mp3']) // el que ya era un tema tuyo no es una llegada
    const plan = add.plan(llegadas, N())
    expect(plan.items.map((x) => x.rel)).toEqual([`${RECEIVED_DIR}/nuevo.mp3`, `${RECEIVED_DIR}/a.mp3`])
    const r = await add.apply(plan, plan.items.map((x) => x.path))
    expect(r).toMatchObject({ added: 2, failed: [] })
    batch = r.batch
    expect([fs.existsSync(N('lista/nuevo.mp3')), fs.existsSync(M(`${RECEIVED_DIR}/nuevo.mp3`))]).toEqual([false, true])
    await escanear()
    expect(add.temasDeTanda(batch)).toHaveLength(2)
    expect((await lados()).bandeja).toEqual(['NAPIA/a/b/c/d/hondo.mp3'])
  })

  it('deshacer los devuelve a la Bandeja y son llegadas otra vez: el escaneo no los reconecta con la fila que quedó', async () => {
    expect(await add.undo(batch)).toEqual({ done: 2, failed: [] })
    await escanear()
    expect(idDe('NAPIA/lista/nuevo.mp3')).toBeUndefined()
    expect(lib.db.prepare('SELECT COUNT(*) AS n FROM files WHERE rel_path LIKE ? AND missing_at IS NOT NULL').get(`${RECEIVED_DIR}/%`)).toEqual({ n: 2 })
    const l = await lados()
    expect([l.bandeja, l.dos, l.nadie]).toEqual([['NAPIA/a/b/c/d/hondo.mp3', 'NAPIA/lista/disco/a.mp3', 'NAPIA/lista/nuevo.mp3'], [], []])
    const otra = await flow.revisar(N('lista/nuevo.mp3'))
    expect(add.plan([{ ...otra!, decision: 'sin-pareja' }], N()).items.map((x) => x.name)).toEqual(['nuevo.mp3'])
  })

  it('un tema tuyo movido a mano adentro de la carpeta vigilada sigue siendo ese tema, con su fila', async () => {
    const dos = idDe('NAPIA/lista/dos.mp3'), tres = idDe('Rock/tres.mp3')
    fs.mkdirSync(N('otra')); fs.renameSync(N('lista/dos.mp3'), N('otra/dos.mp3')); fs.renameSync(M('Rock/tres.mp3'), N('lista/tres.mp3'))
    const s = await escanear()
    expect([idDe('NAPIA/otra/dos.mp3'), idDe('NAPIA/lista/tres.mp3'), s.removed]).toEqual([dos, tres, 0])
    expect((await lados()).bandeja).toEqual(['NAPIA/a/b/c/d/hondo.mp3', 'NAPIA/lista/disco/a.mp3', 'NAPIA/lista/nuevo.mp3'])
    fs.renameSync(N('otra/dos.mp3'), N('lista/dos.mp3')); fs.renameSync(N('lista/tres.mp3'), M('Rock/tres.mp3'))
    await escanear()
    expect([idDe('NAPIA/lista/dos.mp3'), idDe('Rock/tres.mp3')]).toEqual([dos, tres])
  })
})

describe('la vuelta atrás: cambiar y sacar la Bandeja', () => {
  it('cambiarla a otra carpeta: lo que esperaba en la anterior se escanea (nadie lo vigila) y sus canastos siguen sin entrar', async () => {
    bandeja(M('Otro/NAPIA'))
    poner('Otro/NAPIA/llega.mp3', 'Otro/NAPIA/usados/x.mp3')
    await escanear()
    const l = await lados()
    expect([l.bandeja, l.dos, l.nadie]).toEqual([['Otro/NAPIA/llega.mp3'], [], []])
    expect(l.canasto).toEqual(['NAPIA/lista/descartados/trucho.mp3', 'NAPIA/no-sirvió/no.mp3', 'NAPIA/usados/ya.mp3', 'Otro/NAPIA/usados/x.mp3'])
    expect(l.biblioteca).toEqual(expect.arrayContaining(['NAPIA/lista/nuevo.mp3', 'NAPIA/lista/disco/a.mp3', 'Otro/NAPIA/otra.mp3', 'Otro/NAPIA/mas.mp3', ...YA]))
    expect(zips()).toEqual(['NAPIA/nuevo.zip', 'NAPIA/viejo.zip'])
  })

  it('sacarla: lo que esperaba aparece solo; los canastos de las dos anteriores, no', async () => {
    bandeja(null)
    expect(inbox.llegadas.foto().vigilada).toBeNull()
    await escanear()
    const l = await lados()
    expect([l.bandeja, l.dos, l.nadie]).toEqual([[], [], []])
    expect(l.biblioteca).toContain('Otro/NAPIA/llega.mp3')
    expect(l.canasto).toEqual(['NAPIA/lista/descartados/trucho.mp3', 'NAPIA/no-sirvió/no.mp3', 'NAPIA/usados/ya.mp3', 'Otro/NAPIA/usados/x.mp3'])
  })

  it('la carpeta donde baja NAPIA, sin Bandeja: todo aparece solo menos `descartados` (PAILA la conoce como carpeta de llegada)', async () => {
    poner('Bajadas/lista/tema.mp3', 'Bajadas/lista/descartados/trucho.mp3')
    conocerCarpeta(lib.db, M('Bajadas'), musica())
    await escanear()
    const l = await lados()
    expect(l.biblioteca).toContain('Bajadas/lista/tema.mp3')
    expect([l.canasto.includes('Bajadas/lista/descartados/trucho.mp3'), l.nadie]).toEqual([true, []])
  })

  it('la Bandeja pasa de una lista a la carpeta entera de NAPIA: los canastos de la lista siguen siéndolo, también para la Bandeja', async () => {
    bandeja(N('lista'))
    poner('NAPIA/lista/usados/z.mp3')
    bandeja(N())
    const z = N('lista/usados/z.mp3')
    const lista = await inbox.expand([N()]).catch((e: unknown) => (e as ListaIncompleta).archivos)
    expect(lista.filter((f) => f.endsWith('z.mp3'))).toEqual([])
    expect(await flow.revisar(z)).toBeNull()
    await flow.evaluate(z) // revisado de antes, cuando nadie sabía que era un canasto: ya no vale
    expect([flow.cached(z), flow.results(N()).filter((r) => r.path === z)]).toEqual([null, []])
    await escanear()
    const l = await lados()
    expect([l.canasto.includes('NAPIA/lista/usados/z.mp3'), l.dos, l.nadie]).toEqual([true, [], []])
    bandeja(null)
  })

  it('la carpeta de tu música, o una que la contiene, no puede ser Bandeja: no se vigila y todo se escanea', async () => {
    for (const d of [M(), dir]) {
      bandeja(d)
      expect(fotoDe(lib.db, musica())).toMatchObject({ vigilada: null })
      expect(inbox.llegadas.foto().conocidas).not.toContain(fs.realpathSync.native(d))
    }
    poner('Rock/uno mas.mp3', 'descartados/de la raiz.mp3')
    await escanear()
    expect(visibles()).toEqual(expect.arrayContaining(['Rock/uno mas.mp3', 'descartados/de la raiz.mp3']))
  })
})

describe('el disco de tu música aparece con otra letra', () => {
  it('la Bandeja de adentro lo sigue: lo que esperaba sigue esperando, y lo revisado, lo ignorado y lo pasado apuntan al lugar nuevo', async () => {
    bandeja(N())
    poner('NAPIA/lista/espera.mp3')
    await escanear()
    expect(await flow.revisar(N('lista/espera.mp3'))).not.toBeNull()
    inbox.ignore(N('lista/nuevo.mp3'))
    const r = lib.db.prepare('SELECT id, rel_path AS rel FROM roots').get() as { id: number; rel: string }
    lib.db.prepare('INSERT INTO inbox_added (batch, root_id, rel, src, at) VALUES (1, ?, ?, ?, ?)').run(r.id, 'Recibidos/x.mp3', N('lista/x.mp3'), 'hoy')
    const vieja = N(), antes = visibles()
    // la misma carpeta de música, vista en otro lugar (lo que le pasa a un disco que cambia de F: a G:)
    fs.renameSync(M(), path.join(dir, 'M2')); raiz = 'M2'
    lib.db.prepare('UPDATE roots SET rel_path = ? WHERE id = ?').run(`${r.rel}2`, r.id)
    expect(fs.realpathSync.native(lib.roots()[0].path)).toBe(fs.realpathSync.native(M()))
    // sin el lugar adentro de tu música, la Bandeja quedaba en la ruta vieja: nadie vigilaba y todo entraba solo
    expect(ladoSinFila({ vigilada: fs.existsSync(vieja) ? vieja : null, conocidas: [] }, N('lista/espera.mp3'))).toBe('biblioteca')
    await escanear()
    expect(visibles()).toEqual(antes)
    expect(leerAjuste(lib.db, 'inbox_dir')).toBe(fs.realpathSync.native(N()))
    expect(bandejaAlDia(lib.db, musica())).toBe(leerAjuste(lib.db, 'inbox_dir'))
    const guardado = (t: string, c: string) => (lib.db.prepare(`SELECT ${c} AS p FROM ${t}`).all() as { p: string }[]).map((x) => x.p)
    expect([...guardado('inbox_items', 'path'), ...guardado('inbox_ignored', 'path'), ...guardado('inbox_added', 'src')].filter((p) => p.toLowerCase().startsWith(vieja.toLowerCase()))).toEqual([])
    expect(guardado('inbox_added', 'src')).toContain(path.join(fs.realpathSync.native(N()), 'lista', 'x.mp3'))
    const l = await lados()
    expect([l.bandeja.includes('NAPIA/lista/espera.mp3'), l.dos, l.nadie]).toEqual([true, [], []])
    expect(inbox.ignored(path.join(fs.realpathSync.native(N()), 'lista', 'nuevo.mp3'))).toBe(true)
  })
})
