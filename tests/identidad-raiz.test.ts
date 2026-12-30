// «¿Son el mismo?» de punta a punta, con bases armadas a mano (sin audio; la huella es inventada): lo único que prueba que dos
// archivos son el mismo es el audio idéntico, y lo que «suena igual» no se sabe si es la misma versión (core/identidad). Cada caso
// es una falla de la revisión del 26/12 (F1 a F5 y la cuenta entre pantallas) repetida antes de arreglarla. Nombres inventados.
import { Changes } from '@paila/core/changes'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { findDuplicates } from '@paila/core/duplicates'
import { fechaDeStat } from '@paila/core/fecha-archivo'
import { Library } from '@paila/core/library'
import { Playlists } from '@paila/core/playlists'
import { Trash } from '@paila/core/trash'
import { encodeFingerprint } from '@paila/core/analysis/chromaprint'
import { guardarRepetidos, repetidosAlDia } from '@paila/core/repetidos-guardados'
import { armarRepetidos, decidir, parPendiente, quietosPorPares } from '@paila/core/revision-armar'
import { avisoRetiradas, proponerPapelera, propuestas, retirarDeOtroCriterio } from '@paila/core/propuestas'
import { DatabaseSync } from 'node:sqlite'
import { sumadoAMano } from '@paila/core/revision-apagados'
import { repetidos } from '@paila/core/estado-grupos'
import { dejadosRepetidos } from '@paila/core/identidad/base'
import { CRITERIO, TILDA_SOLA } from '@paila/core/identidad/politica'
import { contestarDuda, recienAgregada } from '@paila/core/carpetas-recien'
import { Estado } from '@paila/core/estado'
import { Organizer } from '@paila/core/organizer'
import type { DupGroup, FolderDuda } from '@paila/shared/types'

const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-identidad-raiz-'))
let seed = 7, seq = 0
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
/** Una huella inventada (como la de un tema de `dur` segundos) y la misma con un poco de ruido (otra calidad: parecido ~0,96). */
const huella = (dur = 200) => { const fp = new Uint32Array(Math.round(Math.min(dur, 120) * 8.07)); let v = (rnd() * 2 ** 32) >>> 0; for (let i = 0; i < fp.length; i++) { for (let b = 0; b < 32; b++) if (rnd() < 0.12) v ^= 1 << b; fp[i] = v >>> 0 } return fp }
const ruido = (fp: Uint32Array, p = 0.04) => fp.map((x) => { let v = x; for (let b = 0; b < 32; b++) if (rnd() < p) v ^= 1 << b; return v >>> 0 })

interface T { rel: string; title?: string; album?: string | null; track?: string | null; dur?: number; md5?: string; fp?: Uint32Array | null; corr?: number | null; lufs?: number | null; lra?: number | null; grade?: string; channels?: number }
const libs: Library[] = []
async function armar(temas: T[]) {
  const dir = path.join(BASE, String(++seq)); fs.mkdirSync(path.join(dir, 'M'), { recursive: true })
  const lib = new Library(path.join(dir, 'paila.db'), null); libs.push(lib)
  const root = await lib.addRoot(path.join(dir, 'M'), [{ rel: '', kind: 'musica' }])
  const ins = lib.db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, duration, artist, title, album, track, channels, sample_rate, bits, probed_at) VALUES (?, ?, ?, 1, 'musica', ?, ?, 'Los Inventados', ?, ?, ?, ?, 44100, 16, '2026-12-26')")
  const an = lib.db.prepare("INSERT INTO analysis (file_id, version, src_size, src_mtime, audio_size, audio_mtime, analyzed_at, grade, audio_md5, stereo_corr, lufs, lra, chromaprint, prints_at) VALUES (?, 1, ?, 1, ?, 1, '2026-12-26', ?, ?, ?, ?, ?, ?, '2026-12-26')")
  const ids = new Map<string, number>(); let size = 1000
  const sumar = (t: T) => {
    const n = size++, ext = t.rel.split('.').pop()!
    const i = Number(ins.run(root.id, t.rel, n, ext, t.dur ?? 200, t.title ?? path.basename(t.rel, '.' + ext), t.album ?? null, t.track ?? null, t.channels ?? 2).lastInsertRowid)
    an.run(i, n, n, t.grade ?? 'A', t.md5 ?? `u${n}`, t.corr === undefined ? 0.5 : t.corr, t.lufs === undefined ? -10 : t.lufs, t.lra === undefined ? 6 : t.lra, t.fp ? encodeFingerprint(t.fp) : null)
    ids.set(t.rel, i)
    return i
  }
  for (const t of temas) sumar(t)
  const buscar = async () => { const g = await findDuplicates(lib.db, () => null); guardarRepetidos(lib.db, g); return g }
  return { lib, db: lib.db, dir, id: (rel: string) => ids.get(rel)!, sumar, buscar, g: await buscar() }
}
const tildados = (g: DupGroup[]) => g.filter((x) => x.level !== 'version' && !x.decidir && x.keep != null)
const sacan = (g: DupGroup[]) => tildados(g).flatMap((x) => x.items.filter((i) => i.id !== x.keep).map((i) => i.rel))
const mirar = (g: DupGroup[]) => g.filter((x) => x.decidir)
afterAll(() => { for (const l of libs) l.close(); fs.rmSync(BASE, { recursive: true, force: true }) })

describe('F1: idéntico y «suena igual» son dos cosas', () => {
  it('Ordenar suma sola solo lo idéntico; lo que suena igual es una carta y en el Inicio va «para decidir vos»', async () => {
    const a = huella(), b = huella()
    const r = await armar([
      { rel: 'A/Igual.flac', md5: 'x', fp: a }, { rel: 'B/Igual.flac', md5: 'x', fp: a },
      { rel: 'A/Parecido.flac', fp: b }, { rel: 'B/Parecido.mp3', fp: ruido(b), grade: 'B' }])
    expect(r.g.find((g) => g.items.some((i) => i.rel === 'A/Igual.flac'))).toMatchObject({ level: 'exact', keep: expect.any(Number) })
    const p = r.g.find((g) => g.items.some((i) => i.rel === 'A/Parecido.flac'))!
    // en Duplicados, lo que suena igual no sale tildado: elige la persona (D247)
    expect(TILDA_SOLA.igual.duplicados).toBe(false)
    expect(p).toMatchObject({ decidir: true, keep: null })
    expect(p.why).not.toMatch(/mismo audio/i) // no afirma lo que no se probó
    expect(TILDA_SOLA.igual.ordenar).toBe(false)
    armarRepetidos(r.db)
    expect(propuestas(r.db, 'papelera').map((x) => x.rel)).toEqual(['B/Igual.flac'])
    const al = repetidosAlDia(r.db)!.grupos
    expect(al.filter(parPendiente).map((g) => g.items.map((i) => i.rel).sort())).toEqual([['A/Parecido.flac', 'B/Parecido.mp3']])
    expect(repetidos(al, dejadosRepetidos(r.db))).toMatchObject({ n: 1, aparte: 1 })
  })
  it('lo que PAILA mide y lo contradice baja el caso a «no sé»: otro volumen, otro rango, otro estéreo', async () => {
    for (const otra of [{ lufs: -6 }, { lra: 11 }, { corr: 0.8 }]) {
      const fp = huella()
      const r = await armar([{ rel: 'A/Tema.flac', fp }, { rel: 'B/Tema.mp3', fp: ruido(fp), grade: 'B', ...otra }])
      expect(sacan(r.g)).toEqual([])
      expect(mirar(r.g)).toHaveLength(1)
      expect(mirar(r.g)[0].keep).toBeNull()
    }
  })
})

describe('F5 y el caso de las tres personas: los canales', () => {
  it('un mono de un canal contra el estéreo, con la huella igual al 100 %: no se tilda ni se recomienda ninguno', async () => {
    const fp = huella()
    const r = await armar([{ rel: 'Musica/Tema.flac', fp, corr: 0.3 }, { rel: 'Musica/Tema (mono).flac', title: 'Tema', fp, channels: 1, corr: null }])
    expect(sacan(r.g)).toEqual([])
    expect(mirar(r.g)).toMatchObject([{ keep: null }])
    armarRepetidos(r.db)
    expect(propuestas(r.db, 'papelera')).toEqual([])
  })
  it('casi mono contra estéreo, y sin medir contra estéreo: no se tilda', async () => {
    for (const corr of [0.9994, 0.995, null]) {
      const fp = huella()
      const r = await armar([{ rel: 'A/Tema.flac', fp, corr: 0.5 }, { rel: 'B/Tema.mp3', fp: ruido(fp), grade: 'B', corr }])
      expect(sacan(r.g)).toEqual([])
      expect(mirar(r.g)).toHaveLength(1)
    }
  })
})

describe('F4: qué es un disco', () => {
  const disco = (carpeta: string, album: string | null, fps: Uint32Array[], mas: (k: number) => Partial<T> = () => ({})): T[] =>
    fps.map((fp, k) => ({ rel: `${carpeta}/${String(k + 1).padStart(2, '0')} - Tema ${k}.mp3`, title: `Tema ${k}`, album, track: album ? String(k + 1) : null, md5: `d${k}`, fp, grade: 'B', ...mas(k) }))
  it('un disco sin tag de álbum, o llamado «Singles»: no se le saca un tema por una copia suelta mejor ni por una idéntica', async () => {
    for (const album of [null, 'Singles', 'Untitled']) {
      const fps = Array.from({ length: 8 }, () => huella())
      const r = await armar([...disco('Los Inventados - Días (1999)', album, fps), { rel: 'Descargas/Tema 3.flac', title: 'Tema 3', fp: ruido(fps[3]) }, { rel: 'D/Tema 5.mp3', title: 'Tema 5', md5: 'd5', fp: fps[5], grade: 'B' }])
      expect(sacan(r.g).filter((x) => x.startsWith('Los Inventados'))).toEqual([])
      // la idéntica suelta sí sale: queda la del disco
      expect(sacan(r.g)).toEqual(['D/Tema 5.mp3'])
    }
  })
  it('un disco en vivo con temas de 17 y 45 minutos: tampoco', async () => {
    const fps = Array.from({ length: 6 }, () => huella())
    const largo = (k: number) => (k === 2 ? 17 * 60 : k === 4 ? 45 * 60 : 200)
    const r = await armar([...disco('Los Inventados/2001 - Live en Obras', 'Live en Obras', fps, (k) => ({ dur: largo(k) })),
      { rel: 'X/Tema 2.mp3', title: 'Tema 2', md5: 'd2', fp: fps[2], dur: largo(2), grade: 'B' }, { rel: 'X/Tema 4.mp3', title: 'Tema 4', md5: 'd4', fp: fps[4], dur: largo(4), grade: 'B' }])
    expect(sacan(r.g).filter((x) => x.startsWith('Los Inventados'))).toEqual([])
  })
  it('dos pistas idénticas en el mismo disco (dos silencios, un interludio y su «reprise») no son repetidos', async () => {
    const fps = Array.from({ length: 5 }, () => huella()), fi = huella(40)
    const r = await armar([...disco('Los Inventados/Días', 'Días', fps),
      { rel: 'Los Inventados/Días/07 - [silencio].mp3', title: '[silencio]', album: 'Días', track: '7', md5: 'sil', dur: 5, fp: null },
      { rel: 'Los Inventados/Días/08 - [silencio].mp3', title: '[silencio]', album: 'Días', track: '8', md5: 'sil', dur: 5, fp: null },
      { rel: 'Los Inventados/Días/09 - Interludio.mp3', title: 'Interludio', album: 'Días', track: '9', md5: 'int', dur: 40, fp: fi },
      { rel: 'Los Inventados/Días/11 - Interludio (reprise).mp3', title: 'Interludio (reprise)', album: 'Días', track: '11', md5: 'int', dur: 40, fp: fi },
      // la copia de verdad, en el mismo lugar del disco, sí sale
      { rel: 'Los Inventados/Días/01 - Tema 0 (1).mp3', title: 'Tema 0', album: 'Días', track: '1', md5: 'd0', fp: fps[0], grade: 'B' }])
    expect(sacan(r.g)).toEqual(['Los Inventados/Días/01 - Tema 0 (1).mp3'])
    armarRepetidos(r.db)
    expect(propuestas(r.db, 'papelera').map((p) => p.rel)).toEqual(['Los Inventados/Días/01 - Tema 0 (1).mp3'])
  })
})

describe('cuál se queda entre idénticos, y qué número es una pista', () => {
  it('un disco sin álbum ni números contra una copia suelta idéntica: queda el que está con los suyos, aunque la suelta tenga la ruta más corta', async () => {
    const fps = Array.from({ length: 5 }, () => huella())
    const r = await armar([...fps.map((fp, k) => ({ rel: `Los Inventados - Días/Tema ${k}.mp3`, title: `Tema ${k}`, md5: `d${k}`, fp, grade: 'B' })), { rel: 'D/Tema 3.mp3', title: 'Tema 3', md5: 'd3', fp: fps[3], grade: 'B' }])
    expect(sacan(r.g)).toEqual(['D/Tema 3.mp3'])
  })
  it('«50 Cent - …» y «2Pac - …» sueltos no son pistas de un disco: la copia idéntica se propone como siempre', async () => {
    const fps = Array.from({ length: 6 }, () => huella()), n = ['50 Cent - Uno', '50 Cent - Dos', '2Pac - Tres', '100 gecs - Cuatro', 'Otros - Cinco', 'Otros - Seis']
    const r = await armar([...fps.map((fp, k) => ({ rel: `Descargas/${n[k]}.mp3`, title: n[k], md5: `d${k}`, fp, grade: 'B' })), { rel: 'Pendrive/Musica/Varios/50 Cent - Uno.mp3', title: n[0], md5: 'd0', fp: fps[0], grade: 'B' }])
    expect(tildados(r.g)).toHaveLength(1)
    expect(mirar(r.g)).toEqual([])
  })
})

describe('F2: deshacer una tanda no es «este lo quiero»', () => {
  const log = (db: Library['db'], tanda: number, file: number, kept: number, restored: string | null) =>
    db.prepare("INSERT INTO trash_log (batch_id, file_id, orig_rel, trash_rel, reason, kept_id, created_at, restored_at) VALUES (?, ?, 'x', 'y', 'Duplicados', ?, '2026-12-01T10:00:00.000Z', ?)").run(tanda, file, kept, restored)
  it('una tanda entera devuelta de una vez (Deshacer) se vuelve a proponer; lo devuelto de a uno, no, ni con una tercera copia mejor', async () => {
    const pares = Array.from({ length: 4 }, (_, k) => ({ fp: huella(), k }))
    const r = await armar(pares.flatMap(({ fp, k }) => [{ rel: `A/Tema ${k}.flac`, md5: `m${k}`, fp }, { rel: `B/Tema ${k}.flac`, md5: `m${k}`, fp }]))
    // tanda 1: los temas 0 y 1, deshecha entera en el mismo momento. Tanda 2: los temas 2 y 3, y la persona devolvió solo el 2
    for (const k of [0, 1]) log(r.db, 1, r.id(`B/Tema ${k}.flac`), r.id(`A/Tema ${k}.flac`), '2026-12-01T10:05:00.000Z')
    log(r.db, 2, r.id('B/Tema 2.flac'), r.id('A/Tema 2.flac'), '2026-12-02T09:00:00.000Z')
    log(r.db, 2, r.id('B/Tema 3.flac'), r.id('A/Tema 3.flac'), null)
    r.db.prepare("UPDATE files SET trashed_at = 'x' WHERE id = ?").run(r.id('B/Tema 3.flac'))
    let g = await r.buscar()
    expect(sacan(g).sort()).toEqual(['B/Tema 0.flac', 'B/Tema 1.flac'])
    expect(g.filter((x) => x.level === 'version')).toEqual([]) // lo deshecho no pasa a «versiones»
    expect([...dejadosRepetidos(r.db)].sort()).toEqual([r.id('A/Tema 2.flac'), r.id('B/Tema 2.flac')].sort())
    expect(repetidosAlDia(r.db)!.grupos.some((x) => x.items.some((i) => i.rel === 'B/Tema 2.flac'))).toBe(false) // no se vuelve a preguntar
    // llega una tercera copia del tema 2, idéntica: ninguno de los dos que la persona quiso vuelve tildado (la nueva sí puede sobrar)
    r.sumar({ rel: 'Nueva/Tema 2.flac', title: 'Tema 2', md5: 'm2', fp: pares[2].fp })
    g = await r.buscar()
    const queridos = (x: string) => x === 'A/Tema 2.flac' || x === 'B/Tema 2.flac'
    expect(sacan(g).filter(queridos)).toEqual([])
    armarRepetidos(r.db)
    expect(propuestas(r.db, 'papelera').map((p) => p.rel).filter(queridos)).toEqual([])
  })
  it('restaurar con la papelera de verdad: la tanda entera no anota nada; un archivo a mano queda como «se queda»', async () => {
    const fp = huella(), fq = huella()
    const r = await armar([{ rel: 'A/Uno.flac', md5: 'u', fp }, { rel: 'B/Uno.flac', md5: 'u', fp }, { rel: 'A/Dos.flac', md5: 'd', fp: fq }, { rel: 'B/Dos.flac', md5: 'd', fp: fq }])
    for (const rel of ['A/Uno.flac', 'B/Uno.flac', 'A/Dos.flac', 'B/Dos.flac']) {
      const f = path.join(r.dir, 'M', rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, rel)
      const v = [fs.statSync(f).size, fechaDeStat(fs.statSync(f)), r.id(rel)] // la base conoce el archivo que está en el disco, como después de escanear
      r.db.prepare('UPDATE files SET size = ?, mtime = ? WHERE id = ?').run(...v); r.db.prepare('UPDATE analysis SET src_size = ?, src_mtime = ? WHERE file_id = ?').run(...v)
      r.db.prepare('UPDATE analysis SET audio_size = ?, audio_mtime = ? WHERE file_id = ?').run(...v) // y su huella del sonido es la de ese archivo
    }
    const trash = new Trash(r.db, (rid) => r.lib.roots().find((x) => x.id === rid)?.path ?? null, new Playlists(r.db, (i) => r.lib.trackPath(i)))
    const mandar = () => trash.trash([r.id('B/Uno.flac'), r.id('B/Dos.flac')], 'Duplicados', new Map([[r.id('B/Uno.flac'), r.id('A/Uno.flac')], [r.id('B/Dos.flac'), r.id('A/Dos.flac')]]))
    const t1 = await mandar()
    expect(t1.moved).toBe(2)
    await trash.restore(t1.batchId!) // Deshacer
    expect(dejadosRepetidos(r.db).size).toBe(0)
    expect(sacan(await r.buscar()).sort()).toEqual(['B/Dos.flac', 'B/Uno.flac'])
    const t2 = await mandar()
    // «este lo quiero», de a uno, hasta devolver los dos: por las fechas se parece a un Deshacer, pero lo pidió archivo por archivo
    await trash.restore(t2.batchId!, [r.id('B/Uno.flac')])
    expect([...dejadosRepetidos(r.db)].sort()).toEqual([r.id('A/Uno.flac'), r.id('B/Uno.flac')].sort())
    await trash.restore(t2.batchId!, [r.id('B/Dos.flac')])
    expect(dejadosRepetidos(r.db).size).toBe(4)
    expect(sacan(await r.buscar())).toEqual([])
  })
})

describe('contestar «Es música» en una carpeta dudosa', () => {
  it('los repetidos se cuentan de nuevo solos, sin esperar ni tocar «Buscar de nuevo»', async () => {
    const r = await armar([{ rel: 'A/Uno.mp3', title: 'Uno', md5: 'x' }, { rel: 'Dudosa/Uno.mp3', title: 'Uno', md5: 'x' }]), raiz = r.lib.roots()[0].id
    r.db.prepare("INSERT INTO rules (root_id, rel_prefix, kind) VALUES (?, 'Dudosa', 'produccion')").run(raiz); r.lib.reclassify(raiz)
    recienAgregada(r.lib, raiz, [{ rel: 'Dudosa', kind: 'produccion', porque: 'cortos', adentro: [] } as unknown as FolderDuda])
    // como en la app: con PAILA trabajando, lo que cambia solo espera su respiro; lo que contesta la persona, no
    const e = new Estado(r.db, { pathOf: () => null, organizer: new Organizer(r.db, () => null), respiro: 30_000, trabajando: () => true })
    expect((await e.listo()).grupos.repetidos.n).toBe(0)
    contestarDuda(r.lib, raiz, 'Dudosa', 'musica')
    expect((await e.listo()).grupos.repetidos.n).toBe(1)
    expect(repetidosAlDia(r.db)!.grupos).toHaveLength(1)
  })
})

describe('mono y estéreo se distinguen antes de elegir', () => {
  it('cada copia de un grupo y de su carta dice lo que se midió; sin medir, no dice nada', async () => {
    const fp = huella()
    const r = await armar([{ rel: 'A/Noche (Mono).mp3', title: 'Noche', fp, corr: 1 }, { rel: 'A/Noche (Stereo).mp3', title: 'Noche', fp: ruido(fp), corr: 0.6 }, { rel: 'B/Noche.mp3', title: 'Noche', fp: ruido(fp), corr: null }])
    const dice = () => Object.fromEntries(repetidosAlDia(r.db)!.grupos.flatMap((g) => g.items.map((i) => [i.rel, i.canales])))
    expect(dice()).toMatchObject({ 'A/Noche (Mono).mp3': 'mono', 'A/Noche (Stereo).mp3': 'estereo' })
    // lo guardado por una versión anterior no lo traía: sale de la base, no de la búsqueda
    r.db.prepare("UPDATE analysis SET stereo_corr = NULL WHERE file_id = ?").run(r.id('A/Noche (Mono).mp3'))
    expect(dice()).toMatchObject({ 'A/Noche (Mono).mp3': null })
    r.db.prepare("UPDATE files SET channels = 1 WHERE id = ?").run(r.id('A/Noche (Mono).mp3'))
    expect(dice()).toMatchObject({ 'A/Noche (Mono).mp3': 'mono' })
  })
})

describe('F3: lo sumado con otro criterio se retira', () => {
  it('cambiar qué se tilda solo sube el número del criterio: si no, al actualizar seguía valiendo la lista de la 1.2.0 (criterio 3)', async () => {
    expect({ CRITERIO, TILDA_SOLA }).toEqual({ CRITERIO: 4, TILDA_SOLA: { identico: { duplicados: true, ordenar: true }, igual: { duplicados: false, ordenar: false } } })
    const b = huella(), r = await armar([{ rel: 'A/Parecido.flac', fp: b }, { rel: 'B/Parecido.mp3', fp: ruido(b), grade: 'B' }])
    guardarRepetidos(r.db, r.g)
    expect(repetidosAlDia(r.db)).not.toBeNull()
    r.db.prepare("UPDATE resultados SET datos = json_set(datos, '$.criterio', 3) WHERE clave = 'repetidos'").run() // como la dejó la 1.2.0
    expect(repetidosAlDia(r.db)).toBeNull()
  })
  it('aunque el Inicio haya recalculado antes, aunque esté marcado «a mano» y sin depender de un aviso de «ya lo hice»', async () => {
    const fps = Array.from({ length: 4 }, () => huella())
    const r = await armar([...fps.map((fp, k) => ({ rel: `Días (Mono)/Tema ${k}.flac`, title: `Tema ${k}`, album: 'Días (Mono)', md5: `m${k}`, fp, corr: 1 })),
      ...fps.map((fp, k) => ({ rel: `Días (Mono y Estéreo)/Tema ${k}.flac`, title: `Tema ${k}`, album: 'Días (Mono y Estéreo)', md5: `m${k}`, fp, corr: 1 }))])
    const viejas = () => {
      for (let k = 0; k < 4; k++) proponerPapelera(r.db, [{ id: r.id(`Días (Mono)/Tema ${k}.flac`), kept: r.id(`Días (Mono y Estéreo)/Tema ${k}.flac`) }], 'Duplicados')
      r.db.prepare("UPDATE propuestas SET dato = json_remove(dato, '$.criterio') WHERE tipo = 'papelera'").run() // como las guardaba la versión anterior
      sumadoAMano(r.db, { papelera: [0, 1].map((k) => r.id(`Días (Mono)/Tema ${k}.flac`)) }) // «a mano» ahí era aceptar lo tildado
    }
    const enBase = () => (r.db.prepare("SELECT COUNT(*) AS n FROM propuestas WHERE tipo = 'papelera'").get() as { n: number }).n
    viejas()
    expect(enBase()).toBe(4)
    guardarRepetidos(r.db, r.g) // lo que hace el Inicio solo al abrir
    expect(enBase()).toBe(0)
    expect(repetidosAlDia(r.db)!.grupos.every((g) => g.propuesto == null)).toBe(true)
    expect(avisoRetiradas(r.db)).toBe(4) // se dice una vez…
    expect(avisoRetiradas(r.db)).toBe(0) // …y no de nuevo
    // ida y vuelta por la versión anterior: vuelven a aparecer. LEER NO BORRA: quien lee las saltea, también con la base abierta
    // solo para leer (el hilo del Inicio); las retira de la base quien escribe (al abrir PAILA, al guardar los grupos)
    viejas()
    const ro = new DatabaseSync(path.join(r.dir, 'paila.db'), { readOnly: true })
    expect(repetidosAlDia(ro as never)!.grupos.every((g) => g.propuesto == null)).toBe(true)
    expect(quietosPorPares(ro as never).size).toBeGreaterThan(0)
    expect(propuestas(ro as never, 'papelera')).toEqual([])
    ro.close()
    expect(enBase()).toBe(4)
    expect(retirarDeOtroCriterio(r.db)).toBe(4)
    expect(enBase()).toBe(0)
    expect(avisoRetiradas(r.db)).toBe(4)
    // lo que se elige con este criterio queda
    decidir({ db: r.db, changes: new Changes(r.db, () => null, 'ffmpeg-que-no-se-usa') } as never, `par|${r.id('Días (Mono)/Tema 0.flac')},${r.id('Días (Mono y Estéreo)/Tema 0.flac')}`, { quedaId: r.id('Días (Mono y Estéreo)/Tema 0.flac') }, false)
    expect(propuestas(r.db, 'papelera').map((p) => p.dato.criterio)).toEqual([CRITERIO])
    expect(repetidosAlDia(r.db)!.grupos.filter((g) => g.propuesto != null)).toHaveLength(1)
  })
})

describe('la misma cuenta en el Inicio y en Ordenar', () => {
  it('después de contestar una carta: sus copias cuentan como «a la papelera» en los dos y queda una carta menos', async () => {
    const fps = Array.from({ length: 3 }, () => huella())
    const r = await armar(fps.flatMap((fp, k) => [{ rel: `A/Tema ${k}.flac`, fp }, { rel: `B/Tema ${k}.mp3`, fp: ruido(fp), grade: 'B', lufs: -5 }]))
    const cuenta = () => { const al = repetidosAlDia(r.db)!.grupos, c = repetidos(al, dejadosRepetidos(r.db)); return { inicio: [c.n, c.aparte], ordenar: [propuestas(r.db, 'papelera').length, al.filter(parPendiente).length] } }
    expect(cuenta()).toEqual({ inicio: [0, 3], ordenar: [0, 3] })
    expect(repetidosAlDia(r.db)!.grupos.some((g) => g.sola)).toBe(false) // lo que suena igual lo decide la persona
    decidir({ db: r.db, changes: new Changes(r.db, () => null, 'ffmpeg-que-no-se-usa') } as never, `par|${r.id('A/Tema 0.flac')},${r.id('B/Tema 0.mp3')}`, { quedaId: r.id('A/Tema 0.flac') }, false)
    expect(cuenta()).toEqual({ inicio: [1, 2], ordenar: [1, 2] })
  })
  it('si después llega otra copia de algo que ya estaba en la lista, los dos la cuentan (el Inicio decía 12 y Ordenar 10, 26/12)', async () => {
    const a = huella(), b = huella()
    const r = await armar([{ rel: 'A/Uno.flac', md5: 'x', fp: a }, { rel: 'B/Uno.flac', md5: 'x', fp: a }, { rel: 'A/Dos.flac', fp: b }, { rel: 'B/Dos.mp3', fp: ruido(b), grade: 'B' }])
    const cuenta = () => { const al = repetidosAlDia(r.db)!.grupos, c = repetidos(al, dejadosRepetidos(r.db)); return { inicio: [c.n, c.aparte ?? 0], ordenar: [propuestas(r.db, 'papelera').length, al.filter(parPendiente).length] } }
    expect(repetidosAlDia(r.db)!.grupos.map((g) => [g.level, g.sola])).toEqual(expect.arrayContaining([['exact', true]])) // la pantalla Duplicados lo lee de ahí
    armarRepetidos(r.db)
    decidir({ db: r.db, changes: new Changes(r.db, () => null, 'ffmpeg-que-no-se-usa') } as never, `par|${r.id('A/Dos.flac')},${r.id('B/Dos.mp3')}`, { quedaId: r.id('A/Dos.flac') }, false)
    expect(cuenta()).toEqual({ inicio: [2, 0], ordenar: [2, 0] })
    const antes = propuestas(r.db, 'papelera').map((p) => [p.id, p.rel, p.dato.kept])
    // llega otra idéntica de Uno (la suma Ordenar sola) y otra que suena igual que Dos (se pregunta)
    r.sumar({ rel: 'C/Uno.flac', md5: 'x', fp: a }); r.sumar({ rel: 'C/Dos.mp3', fp: ruido(b), grade: 'B' })
    await r.buscar(); armarRepetidos(r.db)
    expect(cuenta()).toEqual({ inicio: [3, 1], ordenar: [3, 1] })
    const ahora = propuestas(r.db, 'papelera')
    expect(ahora.map((p) => [p.id, p.rel, p.dato.kept])).toEqual(expect.arrayContaining(antes)) // lo que ya estaba no se tocó
    expect(ahora.filter((p) => p.dato.kept === p.fileId || ahora.some((q) => q.fileId === p.dato.kept))).toEqual([]) // nunca se van todas
    // contestar la carta de la que llegó: se va ella, y si es distinta, se queda solo ella
    const carta = repetidosAlDia(r.db)!.grupos.find(parPendiente)!
    decidir({ db: r.db, changes: new Changes(r.db, () => null, 'ffmpeg-que-no-se-usa') } as never, `par|${carta.items.map((i) => i.id).join(',')}`, 'distintos', false)
    expect(cuenta()).toEqual({ inicio: [3, 0], ordenar: [3, 0] })
  })
})
