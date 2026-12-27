// Deshacer al azar (D242): tandas de Aplicar, movidos y copias mejores, deshaceres enteros, de un tipo y de una sola cosa, cambios que hace
// la persona por afuera en el medio, y cortes a mitad de un deshacer. Después de cada paso: la base dice lo mismo que el disco, se deshizo
// lo que decía el plan y nada más, y cada dato vale lo último que queda hecho. Al volver todo, los archivos quedan idénticos byte a byte.
// Un corte se prueba con la foto del disco (música, base y respaldos) en ese instante, y PAILA abierta de nuevo sobre esa foto.
// Más vueltas: SEMILLAS=1-300 npx vitest run tests/deshacer-azar.test.ts
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChangeField } from '@paila/core/changes'
import { cosasHechas } from '@paila/core/deshacer-renglones'
import { proponerPapelera } from '@paila/core/propuestas'
import { sigueIgual } from '@paila/core/fecha-archivo'
import { recover } from '@paila/core/recovery'
import { readTags, writeTags } from '@paila/core/tagio'
import type { HistoryRef, PedidoDeshacer } from '@paila/shared/types'
import { armar, ffmpeg, foto, tono, type Bib, type Foto, type Tema } from './deshacer-borrado-base'

const TEMAS: Tema[] = [
  ['Descargas/uno.mp3', { artist: 'La Renga', title: 'Uno', album: 'Disco A', date: '1996', track: '1', genre: 'Rock' }, 300],
  ['Descargas/dos.flac', { artist: 'La Renga', title: 'Dos', album: 'Disco A', date: '1996', track: '2', genre: 'Rock' }, 500],
  ['Otros/tres.mp3', { artist: 'Soda', title: 'Tres', album: 'Disco B', date: '1990', track: '3', genre: 'Rock' }, 700],
  ['Otros/Sub/cuatro.wav', { artist: 'Soda', title: 'Cuatro', album: 'Disco B', date: '1990', track: '4', genre: 'Rock' }, 900],
  ['Otros/Sub/cinco.aiff', { artist: 'Soda', title: 'Cinco', album: 'Disco B', date: '1990', track: '5', genre: 'Rock' }, 1100],
]
/** Números al azar que se repiten con la misma semilla. */
const azarDe = (s: number) => { let a = s * 0x9e3779b9; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const huella = (f: string) => createHash('sha1').update(fs.readFileSync(f)).digest('hex')
const esAudio = (f: string) => /\.(mp3|flac|wav|aiff)$/.test(f)
const DATOS = ['genre', 'title'] as const
type Dato = (typeof DATOS)[number]

/** Lo que le pasó a cada dato, en orden: qué renglón lo puso (`clave`; null = la persona) y con qué valor. */
interface Suceso { clave: string | null; valor: string | null; /** Sobre qué copia mejor lo escribió la persona: si esa copia se deshace, su cambio se va con ella (a la papelera). */ sobre?: string }
class Vuelta {
  b!: Bib; original!: Foto; pasos: string[] = []
  private r: () => number
  private sucesos = new Map<string, Suceso[]>()
  private jpgs: Buffer[] = []
  /** Los temas que tocó la persona, y los archivos que puso (la huella de cada uno). */
  tocados = new Set<number>(); puestos = new Map<string, string>()
  /** Los que cambió, movió y renombró sin escanear en el medio: desde ahí son otro tema, y lo que PAILA les había hecho ya no se deshace. */
  private perdidos = new Set<number>()
  private n = 0
  /** El número de cada tema de TEMAS en la base. */
  private ids: number[] = []
  constructor(private semilla: number, private o: { persona: boolean; cortes: boolean }) { this.r = azarDe(semilla) }
  private uno = <T,>(l: readonly T[]): T => l[Math.floor(this.r() * l.length)]
  /** Los temas de TEMAS que están en tu Música, siempre en el mismo orden (el número que les da el escaneo cambia de una corrida a otra). */
  private temas = () => (this.b.lib.db.prepare('SELECT id, root_id AS raiz, rel_path AS rel FROM files WHERE trashed_at IS NULL AND missing_at IS NULL ORDER BY rel_path').all() as { id: number; raiz: number; rel: string }[])
    .filter((t) => this.ids.includes(t.id)).sort((x, y) => this.ids.indexOf(x.id) - this.ids.indexOf(y.id))
  private anotar(id: number, dato: Dato, s: Suceso) { const k = `${id}|${dato}`; (this.sucesos.get(k) ?? this.sucesos.set(k, []).get(k)!).push(s) }

  async empezar() {
    this.b = await armar({ temas: TEMAS, copias: [], sueltos: [['Descargas/tapa.txt', 'x']] }); this.original = foto(this.b.M())
    this.ids = TEMAS.map(([rel]) => this.b.id(rel))
    for (const t of this.temas()) { const g = readTags(this.b.M(t.rel), { exact: true }) as Record<string, string | null>; for (const d of DATOS) this.anotar(t.id, d, { clave: '-', valor: g[d] }) }
    for (const c of ['red', 'blue', 'green']) { const f = path.join(this.b.dir, `${c}.jpg`); execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${c}:s=16x16`, '-frames:v', '1', f]); this.jpgs.push(fs.readFileSync(f)) }
  }
  /** Los renglones que aparecieron: cada dato que puso PAILA. */
  private nuevos(antes: Set<string>) {
    for (const c of cosasHechas(this.b.lib.db)) if (!antes.has(c.clave) && c.reg === 'j' && (DATOS as readonly string[]).includes(c.campo!)) this.anotar(c.tema!, c.campo as Dato, { clave: c.clave, valor: c.despues ?? null })
  }
  private claves = () => new Set(cosasHechas(this.b.lib.db).map((c) => c.clave))

  private async tanda() {
    const { b } = this, antes = this.claves(), hizo: string[] = [], ts = this.temas(), poner = (id: number, c: ChangeField, v: string) => { b.changes.stage([id], c, v); hizo.push(`${c} de ${id}`) }
    for (const t of ts) {
      if (this.r() < 0.4) poner(t.id, 'genre', this.uno(['Cumbia', 'Tango', 'Jazz', 'Rock']))
      if (this.r() < 0.25) poner(t.id, 'title', `Título ${this.n++}`)
      if (this.r() < 0.3) poner(t.id, 'filename', this.uno([`Nombre ${this.n++}`, 'uno', 'dos']))
      if (this.r() < 0.15) poner(t.id, 'bpm', this.uno(['120', '128.5']))
      if (this.r() < 0.1) poner(t.id, 'key', this.uno(['Am', 'C']))
      if (this.r() < 0.1) poner(t.id, 'comment', this.uno(['Lindo', 'Feo']))
      if (this.r() < 0.15) poner(t.id, 'cover', JSON.stringify({ mime: 'image/jpeg', ref: b.changes.covers.put(this.uno(this.jpgs)) }))
    }
    if (this.r() < 0.35) b.mover()
    if (this.r() < 0.25) poner(this.uno(ts).id, 'folderCover', JSON.stringify({ mime: 'image/jpeg', ref: b.changes.covers.put(this.uno(this.jpgs)) }))
    if (this.r() < 0.15 && ts.length > 2) { const t = this.uno(ts); proponerPapelera(b.lib.db, [{ id: t.id, kept: null }], 'Azar'); hizo.push(`papelera ${t.id}`) }
    try { await b.aplicar() } catch (e) { if (!/falló: \[\]/.test((e as Error).message)) hizo.push(`(${(e as Error).message.slice(0, 160)})`) }
    this.nuevos(antes); this.pasos.push(`tanda: ${hizo.join(', ')}`)
  }
  private async mudar() {
    const t = this.uno(this.temas()), a = `${this.uno(['Lejos', 'Cerca', 'Otros'])}/${path.posix.basename(t.rel)}`
    if (a === t.rel || fs.existsSync(this.b.M(a))) return
    await this.b.organizer.apply({ moves: [{ fileId: t.id, rootId: t.raiz, from: t.rel, to: a }], alreadyOk: 0, skipped: [], extras: [], conflicts: 0, clashes: [] } as never)
    this.pasos.push(`mudar ${t.id}: ${t.rel} → ${a}`)
  }
  private async copia() {
    const t = this.uno(this.temas()), mejor = path.join(this.b.dir, 'mejor', `m${this.n++}.flac`), antes = readTags(this.b.M(t.rel), { exact: true }) as Record<string, string | null>
    tono(mejor, { artist: antes.artist ?? '', title: antes.title ?? '', genre: antes.genre ?? '' }, 400 + this.n)
    try { await this.b.replacer.replace(t.id, mejor, { tags: false, cover: false } as never); this.pasos.push(`copia mejor de ${t.id}`) } catch (e) { this.pasos.push(`copia no: ${(e as Error).message}`); return }
    if (this.o.persona && this.n % 2) this.cambiar(this.temas().find((x) => x.id === t.id)!, 'genre') // y la mitad de las veces la persona le cambia algo encima
  }
  /** La persona le cambia un dato, un rato después de lo último que le hizo PAILA. */
  private cambiar(t: { id: number; rel: string }, d: Dato) {
    const valor = `Suyo ${this.n++}`
    writeTags(this.b.M(t.rel), { [d]: valor }); const s = 1.8e9 + this.n * 60; fs.utimesSync(this.b.M(t.rel), s, s); this.anotar(t.id, d, { clave: null, valor, sobre: cosasHechas(this.b.lib.db).filter((c) => c.reg === 'r' && c.tema === t.id).at(-1)?.clave }); this.tocados.add(t.id); this.pasos.push(`la persona: ${d} de ${t.id} = ${valor}`)
  }
  private async persona() {
    const t = this.uno(this.temas()), que = this.r()
    if (que < 0.6) {
      this.cambiar(t, this.uno(DATOS))
    } else if (que < 0.8) {
      const rel = this.uno(['Descargas/uno.mp3', 'Otros/tres.mp3', 'Descargas/dos.flac', 'Otros/suyo.txt'])
      if (fs.existsSync(this.b.M(rel))) return
      fs.mkdirSync(path.dirname(this.b.M(rel)), { recursive: true }); fs.copyFileSync(this.suyo(rel), this.b.M(rel)); this.puestos.set(huella(this.b.M(rel)), rel); this.pasos.push(`la persona puso ${rel}`)
    } else {
      const a = `Mío/${this.n++}${path.posix.extname(t.rel)}`
      const visto = sigueIgual(fs.statSync(this.b.M(t.rel)), this.b.lib.db.prepare('SELECT size, mtime FROM files WHERE id = ?').get(t.id) as { size: number; mtime: number })
      fs.mkdirSync(this.b.M('Mío'), { recursive: true }); fs.renameSync(this.b.M(t.rel), this.b.M(a)); this.tocados.add(t.id); this.pasos.push(`la persona movió ${t.id} a ${a}${visto ? '' : ', cambiado y sin escanear'}`)
      await this.b.lib.scan()
      // si lo había cambiado y PAILA no lo vio, no hay forma de saber que es el mismo: entra como nuevo y el de antes queda «desaparecido» (a propósito, core/scan-reconectar.ts)
      expect(this.temas().some((x) => x.id === t.id), this.dice()).toBe(visto)
      if (!visto) { this.perdidos.add(t.id); this.puestos.set(huella(this.b.M(a)), a) }
    }
    if (this.r() < 0.5) await this.b.lib.scan()
  }

  /** Un archivo de la persona, distinto cada vez. */
  private suyo(rel: string) { const f = path.join(this.b.dir, 'suyos', `${this.n++}${path.extname(rel)}`); if (esAudio(rel)) tono(f, { title: `De la persona ${this.n}` }, 1000 + this.n); else { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, `de la persona ${this.n}`) } return f }

  private async deshacer() {
    const { b } = this, l = b.hist.list().filter((e) => e.canUndo && !e.undone)
    if (!l.length) return
    const e = this.uno(l), tanda: HistoryRef = { kind: e.kind, id: e.id }
    if (this.r() < 0.2) { this.pasos.push(`deshacer entera ${e.kind} ${e.id}`); await this.conCorte(() => b.hist.undo(e.kind, e.id, { cadena: true })); return }
    const p: PedidoDeshacer = { tanda }, hechas = cosasHechas(b.lib.db), tipos = b.hist.partes.tipos(tanda).filter((t) => t.hechos)
    if (!tipos.length) return
    const que = this.r()
    if (que < 0.5) p.tipo = this.uno(tipos).tipo
    else if (que < 0.9) { const c = b.hist.detail(e.kind, e.id).rows.filter((x) => x.clave && hechas.some((h) => h.clave === x.clave)); if (!c.length) return; p.cosas = [this.uno(c).clave!] }
    const plan = b.hist.partes.plan(p), antes = this.claves()
    // lo que la persona le cambió a una copia mejor que se deshace se va a la papelera: el plan lo dice, y no lo dice de más
    const vuelven = new Set([...hechas.filter((c) => !c.ido && (p.cosas ? p.cosas.includes(c.clave) : (!p.tipo || c.tipo === p.tipo) && this.esDe(c, tanda))).map((c) => c.clave).filter((k) => !plan.noSePuede.some((x) => x.cosas.includes(k))), ...plan.tambien.flatMap((x) => x.cosas)])
    const encima = [...new Set([...this.sucesos.values()].flat().flatMap((s) => (s.clave == null && s.sobre && vuelven.has(s.sobre) ? [s.sobre] : [])))]
    expect(plan.aLaPapelera.filter((x) => x.motivo === 'copia').flatMap((x) => x.cosas).sort(), this.dice()).toEqual(encima.sort())
    this.pasos.push(`deshacer ${e.kind} ${e.id} ${p.tipo ?? p.cosas ?? 'todo'}: ${plan.cambios}, también ${plan.tambien.map((x) => `${x.motivo} ${x.cosas}`)}, no ${plan.noSePuede.map((x) => `${x.motivo} ${x.cosas}`)}`)
    const { corte, r } = await this.conCorte(() => b.hist.partes.deshacer(p, plan.firma))
    if (corte) return
    expect(r!.cambio, this.dice()).toBeUndefined()
    expect(r!.failed, this.dice()).toEqual([]) // lo que no se podía ya lo había dicho el plan
    const ahora = this.claves(), fuera = [...antes].filter((k) => !ahora.has(k) && !k.startsWith('d:')).sort(), no = new Set(plan.noSePuede.flatMap((x) => x.cosas)), extra = new Set(plan.tambien.flatMap((x) => x.cosas))
    const pedido = hechas.filter((c) => !c.ido && (p.cosas ? p.cosas.includes(c.clave) : (!p.tipo || c.tipo === p.tipo) && this.esDe(c, tanda))).map((c) => c.clave)
    expect(fuera, this.dice()).toEqual([...new Set([...pedido.filter((k) => !no.has(k)), ...extra])].filter((k) => !k.startsWith('d:')).sort())
    const q = b.hist.list().find((x) => x.kind === e.kind && x.id === e.id)
    if (q?.cuenta) expect(q.cuenta.hechos, `${JSON.stringify([q, b.hist.partes.tipos(tanda)])} ${this.dice()}`).toBe(b.hist.partes.tipos(tanda).filter((t) => t.tipo !== 'carpetas').reduce((s, t) => s + t.hechos + t.borrados, 0))
  }
  private lotes = new Map<string, Set<string>>()
  private esDe(c: { clave: string }, tanda: HistoryRef) { return this.lotes.get(`${tanda.kind}:${tanda.id}`)?.has(c.clave) ?? false }
  private anotarLotes() {
    for (const e of this.b.hist.list()) { const k = `${e.kind}:${e.id}`; if (this.lotes.has(k)) continue; this.lotes.set(k, new Set(this.b.hist.detail(e.kind, e.id).rows.flatMap((r) => (r.clave ? [r.clave] : [])))) }
  }

  /** Corre `f`; a veces se corta en el medio: queda lo que había en el disco en ese instante, y se abre PAILA de nuevo encima. */
  private async conCorte<T>(f: () => Promise<T>): Promise<{ corte: boolean; r?: T }> {
    if (!this.o.cortes || this.r() < 0.4) return { corte: false, r: await f() }
    const { b } = this, en = Math.floor(this.r() * 14), despues = this.r() < 0.5, copia = `${b.temporal}-corte`
    let van = 0, saco = false, adentro = false
    const espias = (['renameSync', 'copyFileSync', 'writeFileSync', 'rmSync', 'unlinkSync', 'linkSync', 'mkdirSync', 'rmdirSync', 'writeSync'] as const).map((n) => {
      const de = fs[n] as (...a: unknown[]) => unknown
      return vi.spyOn(fs, n).mockImplementation(((...a: unknown[]) => {
        if (adentro || saco) return de.apply(fs, a)
        const sacar = () => { adentro = true; try { fs.cpSync(b.temporal, copia, { recursive: true, preserveTimestamps: true }); saco = true } finally { adentro = false } }
        const toca = van++ === en
        if (toca && !despues) sacar()
        const r = de.apply(fs, a)
        if (toca && despues) sacar()
        return r
      }) as never)
    })
    let r: T
    try { r = await f() } finally { for (const e of espias) e.mockRestore() }
    if (!saco) return { corte: false, r }
    b.lib.close(); fs.rmSync(b.temporal, { recursive: true, force: true }); fs.renameSync(copia, b.temporal)
    this.b = await armar({ sobre: b.temporal })
    const rep = await recover(this.b.lib.db, { rootPath: this.b.rootPath, ffmpeg, backupDir: path.join(this.b.dir, 'resguardo') })
    this.pasos.push(`  CORTE en ${en} (${despues ? 'después' : 'antes'}): ${rep.items.map((i) => i.result).join()}`)
    expect(rep.items.filter((i) => ['revisar', 'sin-terminar'].includes(i.result)), this.dice()).toEqual([])
    await this.b.lib.scan()
    return { corte: true }
  }

  dice = () => `semilla ${this.semilla}\n${this.pasos.join('\n')}`
  /** La base dice lo mismo que el disco, y cada dato vale lo último que sigue hecho. */
  revisar() {
    const vivas = this.claves(), ts = this.temas(), hay = Object.entries(foto(this.b.M()).archivos), suyos = new Set(hay.filter(([, h]) => this.puestos.has(h)).map(([f]) => f))
    expect(ts.map((t) => t.rel).sort(), this.dice()).toEqual(hay.map(([f]) => f).filter((f) => esAudio(f) && !suyos.has(f)).sort())
    for (const t of ts) {
      const st = fs.statSync(this.b.M(t.rel)), f = this.b.lib.db.prepare('SELECT size, mtime, genre, title FROM files WHERE id = ?').get(t.id) as Record<string, unknown>, g = readTags(this.b.M(t.rel), { exact: true }) as Record<string, string | null>
      for (const d of DATOS) {
        const l = this.sucesos.get(`${t.id}|${d}`)?.filter((s) => (s.clave == null || s.clave === '-' || vivas.has(s.clave)) && (!s.sobre || vivas.has(s.sobre)))
        if (l) expect(g[d], `${d} de ${t.id} (${t.rel})\n${this.dice()}`).toBe(l.at(-1)!.valor)
        if (sigueIgual(st, f as { size: number; mtime: number })) expect(f[d], `en la base, ${d} de ${t.id} (${t.rel})\n${this.dice()}`).toBe(g[d])
      }
    }
    // lo que puso la persona sigue en su música, sin cambios (PAILA lo pudo ordenar, no tocar)
    expect(suyos.size, this.dice()).toBe(this.puestos.size)
  }

  private ocupado = false
  async correr() {
    await this.empezar()
    for (let i = 0; i < 12; i++) {
      const q = this.r()
      if (q < 0.4) await this.tanda()
      else if (q < 0.5) await this.mudar()
      else if (q < 0.55) await this.copia()
      else if (q < 0.7 && this.o.persona) await this.persona()
      else await this.deshacer()
      this.anotarLotes(); this.revisar()
    }
    // y al final, todo lo que se pueda, de lo último a lo primero
    for (const e of this.b.hist.list()) {
      const x = this.b.hist.list().find((y) => y.kind === e.kind && y.id === e.id)
      if (!x || x.undone || !x.canUndo) continue
      const dicho = this.b.hist.partes.plan({ tanda: { kind: e.kind, id: e.id } }).noSePuede.map((n) => n.motivo)
      const r = await this.b.hist.undo(e.kind, e.id, { cadena: true })
      this.pasos.push(`al final, ${e.kind} ${e.id}: ${JSON.stringify(r.failed)}`)
      // deshacer algo suelto pudo devolver un archivo al lugar por el que otro tiene que pasar: entonces no se puede, pero se dijo antes
      if (dicho.includes('ocupado')) { this.ocupado = true; expect(r.failed.length, `dijo que no y pudo\n${this.dice()}`).toBeGreaterThan(0) }
      else if (!this.o.persona && !this.ocupado) expect(r.failed, this.dice()).toEqual([])
      this.revisar()
    }
    const fin = foto(this.b.M())
    if (!this.o.persona && !this.ocupado) { expect(fin, this.dice()).toEqual(this.original); return }
    // con cambios de la persona: no se pierde ningún tema, y los que no tocó tienen los mismos bytes que al principio (salvo que algo suyo les ocupe el lugar)
    const enPapelera = (this.b.lib.db.prepare('SELECT COUNT(*) AS n FROM files WHERE trashed_at IS NOT NULL').get() as { n: number }).n
    expect(Object.keys(fin.archivos).filter(esAudio).length + enPapelera, this.dice()).toBe(TEMAS.length - this.perdidos.size + [...this.puestos.values()].filter(esAudio).length)
    const bytes = new Set(Object.values(fin.archivos)), trabados = new Set(cosasHechas(this.b.lib.db).map((c) => c.tema))
    for (const [i, [rel]] of TEMAS.entries()) { const id = this.ids[i]; if (!this.tocados.has(id) && !trabados.has(id)) expect(bytes.has(this.original.archivos[rel]), `${rel} cambió\n${this.dice()}`).toBe(true) }
  }
}

const [desde, hasta] = (process.env.SEMILLAS ?? '1-6').split('-').map(Number)
const SEMILLAS = Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i)
let v: Vuelta | null = null
afterEach(() => { vi.restoreAllMocks(); v?.b?.cerrar(); v = null })
describe.each([['tandas y deshaceres parciales', { persona: false, cortes: false }], ['con cambios de la persona en el medio', { persona: true, cortes: false }], ['con cortes', { persona: false, cortes: true }], ['con cortes y cambios de la persona', { persona: true, cortes: true }]])('al azar: %s', (_n, o) => {
  it.each(SEMILLAS)('semilla %i', async (s) => { v = new Vuelta(s, o); await v.correr() }, 60_000)
})
