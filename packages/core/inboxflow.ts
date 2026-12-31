// Bandeja vigilada: revisa cada archivo nuevo (emparejar + verificar la calidad), guarda el resultado, arma la simulación
// de "Reemplazar todos" y la aplica con el Reemplazo de siempre. Lo usado va a <Bandeja>/usados/ y lo que no sirvió a <Bandeja>/no-sirvió/ con el
// motivo: nunca se borra nada. Si el nuevo es mejor de verdad lo dice inbox-verificar.ts (`verify`). Un archivo que ya es un tema de tu música (la
// carpeta de NAPIA adentro de tu música) no es una llegada: no se revisa, lo ya revisado no vale y nada de acá lo mueve (core/mismo-archivo.ts).
import fs from 'node:fs'
import path from 'node:path'
import { visible, type Db } from './db'
import { probe } from './probe'
import { SinAvance } from './sinavance'
import { fraseDe } from './causas'
import { seRinde } from './reintento'
import { INBOX_DONE_DIRS, type Identified, type Inbox } from './inbox'
import { zipTerminado, zipsDe } from './inbox-carpeta'
import { breather, runMovesAsync } from './ops/run'
import type { CandidateInfo, Replacer } from './replace'
import type { InboxAdd } from './inboxadd'
import type { Wanted } from './wanted'
import type { InboxAddPlan, InboxAddResult, InboxApplyResult, InboxCheck, InboxMotivo, InboxPlan, InboxResult } from '@paila/shared/types'
import { pickKeeper } from './dupkeeper'
import { mejorNota } from './better'
import { candidateItem, hechoDelTuyo, type OldSide } from './inbox-verificar'
import { sinMirarMezcla, verificar, type Comparado } from './inbox-mezcla'
import { canalesDeTema } from './identidad/mezcla'
import { fraseMezcla } from '@paila/shared/canales'
import { enCadaIdioma, enEsteIdioma, idioma } from '@paila/shared/idioma'
import { fechaDeStat, sigueIgual } from './fecha-archivo'
export { verify, type OldSide } from './inbox-verificar'
import { T } from './inboxflow.textos'
import { destinoDe, otraCopia, sinMirarOtras } from './reemplazo-destino'
import { enDiscoAusente, faltaLaQueQueda } from './la-que-queda'
import { motivoTuyo, yaEsTuyo } from './inbox.textos'
import { Tuyos, YaEsTuyo, carpetasDeMusica, type Carpeta } from './mismo-archivo'

export const USED_DIR = INBOX_DONE_DIRS[0]
export const REJECT_DIR = INBOX_DONE_DIRS[1]
export const REASONS_FILE = 'motivos.txt'
/** La tanda del Historial de lo que el modo automático reemplazó ese día (se deshace junta). */
export const autoBatch = (d = new Date()) => `${AUTO_BATCH}${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const AUTO_BATCH = 'bandeja-auto-'
/** Cada cuánto se vuelve a probar solo un archivo que no se pudo leer a tiempo: si sigue colgado, no frena la cola a cada rato. Hasta cuándo: core/reintento.ts. */
const REINTENTO_MS = 30 * 60_000

export interface FlowDeps {
  ffprobe: string
  /** Analiza la calidad de un archivo de afuera (describeCandidate con un worker). */
  describe: (file: string) => Promise<CandidateInfo>
  /** Cuáles de estos temas ya se exportaron a Rekordbox (para avisar en la simulación). */
  inRekordbox: (ids: number[]) => number[]
}

export class InboxFlow {
  constructor(private db: Db, private inbox: Inbox, private wanted: Wanted, private replacer: Replacer, private deps: FlowDeps) {}

  /** Cuántas veces seguidas no se pudo leer a tiempo cada archivo, desde que se abrió PAILA. */
  private aDestiempo = new Map<string, number>()
  /** ¿Ya no se prueba solo? Se dice al mostrarlo y no se guarda: al abrir PAILA se empieza otra vez, y lo guardado diría lo que no es. */
  private yaNo = (file: string) => seRinde('sin-respuesta', this.aDestiempo.get(file) ?? 0)
  /** Lo que se dice al mostrarlo y no se guarda, porque puede cambiar: si ya no se prueba solo, y si ya tenés otra copia igual o mejor. */
  private paraVer = (r: InboxResult) => { if (r.aDestiempo && this.yaNo(r.path)) r.why += T.dejado; return Object.assign(r, { otra: otraCopia(this.db, r) }) }
  private tocaDeNuevo = (c: InboxResult) => !!c.aDestiempo && Date.now() - Date.parse(c.checkedAt) > REINTENTO_MS && !this.yaNo(c.path)

  /** Barrera 1: el tema de tu música que es este archivo, y por qué no se mueve (core/mismo-archivo.ts, `Tuyos`). */
  private suyos: Tuyos | null = null
  private get tuyos() { return this.suyos ??= new Tuyos(this.db, () => this.inbox?.raiz) }
  tuyo(file: string, aFondo = false, carpetas?: Carpeta[]) { return this.tuyos.tema(file, aFondo, carpetas) }
  noSeToca(file: string) { return this.tuyos.noSeToca(file) }

  private libStamp(fileId: number): string | null {
    const r = this.db.prepare(`SELECT size, mtime FROM files WHERE id = ? AND ${visible()}`).get(fileId) as { size: number; mtime: number } | undefined
    return r ? `${r.size}|${r.mtime}` : null
  }

  /** El resultado guardado si el archivo y el tema emparejado no cambiaron; si no, null. Lo revisado de un tema de tu música ya no vale. */
  cached(file: string, carpetas?: Carpeta[]): InboxResult | null {
    let st: fs.Stats
    try { st = fs.statSync(file) } catch { return null }
    const mio = this.tuyo(file, false, carpetas)
    if (mio?.seguro || this.inbox?.llegadas?.apartado(file)) return null // un tema tuyo, o un canasto (`usados`, `descartados`…): no es una llegada
    const r = this.db.prepare('SELECT size, mtime, result FROM inbox_items WHERE path = ?').get(file) as { size: number; mtime: number; result: string } | undefined
    if (!r || !sigueIgual(st, r)) return null
    const res = JSON.parse(r.result) as InboxResult
    if (mio && !res.copiaExacta) return null // revisado antes de saber que parece una copia exacta de un tema tuyo: se revisa de nuevo
    if ((res.match && this.libStamp(res.match.fileId) !== res.libStamp) || sinMirarMezcla(res) || sinMirarOtras(res)) return null
    // el motivo en el idioma de hoy (P3: si se cambió el idioma, sin volver a revisar). Solo las palabras: si lo guardado no
    // tiene la misma cantidad de problemas y avisos que la traducción, manda lo guardado (decide si se reemplaza solo)
    const t = res.idiomas?.[idioma()], c = res.check
    if (t) {
      res.why = t.why
      if (c && c.problems.length === t.problems.length && c.warnings.length === t.warnings.length) { c.problems = t.problems; c.warnings = t.warnings }
    }
    // la etiqueta de la nota del archivo nuevo («Calidad CD real») también quedó guardada en el idioma de cuando se revisó
    if (c?.newLabel) c.newLabel = enEsteIdioma(c.newLabel)
    if (c) hechoDelTuyo(c) // lo revisado antes del 15/12 guardó la «A» del análisis
    return this.paraVer(res)
  }

  /**
   * Revisa un archivo: emparejar, verificar y decidir. Lo guarda (mientras no cambie, no se vuelve a analizar). Si el archivo dejó de
   * responder, se guarda para mostrarlo pero vale un rato: después se vuelve a probar solo, hasta que se deja (`force`: lo pidió la persona).
   */
  async evaluate(file: string, opts: { force?: boolean } = {}): Promise<InboxResult> {
    if (!opts.force) { const c = this.cached(file); if (c && !this.tocaDeNuevo(c)) return c; if (!c) this.aDestiempo.delete(file) } else this.aDestiempo.delete(file)
    const tuyo = this.tuyo(file, true)
    if (tuyo?.seguro) { // no es una llegada: lo que se haya guardado de antes se saca, y quien llama lo saltea (`revisar`)
      this.db.prepare('DELETE FROM inbox_items WHERE path = ?').run(file)
      throw new YaEsTuyo(yaEsTuyo())
    }
    const st = fs.statSync(file)
    const base = { path: file, name: path.basename(file), ext: path.extname(file).slice(1).toLowerCase(), size: st.size, checkedAt: new Date().toISOString() }
    let res: InboxResult
    // lo que hace falta para volver a armar el motivo en el otro idioma
    let comparado: Comparado | null = null, nota: string | null = null, error: unknown = null
    try {
      const m = await probe(this.deps.ffprobe, file)
      // parece una copia exacta de un tema tuyo y no se pudo comprobar que sea otro archivo: no se compara; queda a la vista, para mirar
      const id: Identified = tuyo ? { artist: m.artist ?? null, title: m.title ?? null, match: null, missing: null, note: motivoTuyo(tuyo) } : await this.inbox.identify(file, m)
      nota = id.note
      res = { ...base, kbps: m.kbps ?? null, duration: m.duration ?? null, codec: m.codec ?? null, artist: id.artist, title: id.title, match: null, missing: id.missing, check: null, decision: 'sin-pareja', why: id.note ?? T.sinPareja, libStamp: null }
      if (tuyo) { res.decision = 'mirar'; res.copiaExacta = true } else if (id.missing) {
        res.decision = 'falta'
        res.why = T.faltaba(id.missing.artist, id.missing.title, id.missing.refRel ? path.posix.basename(id.missing.refRel) : null)
        this.wanted.arrived({ wantedId: id.missing.wantedId }, file)
      } else if (id.match) {
        const wantedRow = this.db.prepare('SELECT id FROM wanted WHERE file_id = ?').get(id.match.fileId) as { id: number } | undefined
        res.match = { ...id.match, wantedId: wantedRow?.id ?? null }
        res.libStamp = this.libStamp(id.match.fileId)
        if (id.match.kind === 'mismo' || id.match.kind === 'probable') {
          const o = this.db.prepare('SELECT f.duration, a.grade, a.clip_events AS clipEvents, a.lufs, a.cutoff, a.spectrum, a.flags, a.eff_kbps AS effKbps FROM files f LEFT JOIN analysis a ON a.file_id = f.id WHERE f.id = ?').get(id.match.fileId) as unknown as OldSide & { spectrum: string | null }
          const old: OldSide = { ...o, spectrum: o.spectrum ? JSON.parse(o.spectrum) as number[] : null }
          const cand = await this.deps.describe(file)
          comparado = { old, cand, mia: canalesDeTema(this.db, id.match.fileId), mismoAudio: id.match.kind === 'mismo' && id.match.by === 'sonido' } // por la huella (verify)
          res.check = verificar(comparado)
          Object.assign(res, { iguales: id.iguales ?? [], nueva: { grade: cand.grade, effKbps: cand.effKbps ?? null, flags: cand.flags } })
          res.sound = { clipEvents: cand.clipEvents, lufs: cand.lufs, cutoff: cand.cutoff, encoder: cand.encoder ?? null, sampleRate: cand.sampleRate, gaps: cand.flags.includes('gaps') }
        }
        res.decision = id.match.kind !== 'mismo' || res.check?.mezcla ? 'mirar' : res.check?.ok ? 'reemplazar' : onlyNotAnalyzed(res.check) ? 'mirar' : 'no-sirve'
        res.why = this.why(res, id.note)
        if (res.decision === 'reemplazar') this.wanted.arrived({ fileId: id.match.fileId }, file)
      }
    } catch (e) {
      error = e
      const veces = e instanceof SinAvance ? (this.aDestiempo.get(file) ?? 0) + 1 : 0
      if (veces) this.aDestiempo.set(file, veces)
      res = { ...base, kbps: null, duration: null, codec: null, artist: null, title: null, match: null, missing: null, check: null, decision: 'error', why: T.noLeer(fraseDe(e)), libStamp: null, ...(veces ? { aDestiempo: true } : {}) }
    }
    if (!res.aDestiempo) this.aDestiempo.delete(file)
    const r = res
    r.idiomas = enCadaIdioma(() => this.motivo(r, comparado, nota, error))
    this.db.prepare('INSERT INTO inbox_items (path, size, mtime, result, checked_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (path) DO UPDATE SET size = excluded.size, mtime = excluded.mtime, result = excluded.result, checked_at = excluded.checked_at')
      .run(file, st.size, fechaDeStat(st), JSON.stringify(res), res.checkedAt)
    return this.paraVer(res)
  }

  /** `evaluate` para quien revisa una carpeta entera: un tema de tu música no es una falla, se saltea (null). Lo de un canasto de una Bandeja anterior, también. */
  revisar(file: string, opts: { force?: boolean } = {}): Promise<InboxResult | null> {
    if (this.inbox?.llegadas?.apartado(file)) return Promise.resolve(null)
    return this.evaluate(file, opts).catch((e: unknown) => { if (e instanceof YaEsTuyo) return null; throw e })
  }

  /** El motivo de `r` en el idioma de ahora (enCadaIdioma lo arma en los dos): lo mismo que se calculó al revisar. */
  private motivo(r: InboxResult, v: Comparado | null, note: string | null, error: unknown): InboxMotivo {
    const check = v ? verificar(v) : null
    const n = note && enEsteIdioma(note)
    const m = r.missing
    const why = error != null ? T.noLeer(fraseDe(error))
      : m ? T.faltaba(m.artist, m.title, m.refRel ? path.posix.basename(m.refRel) : null)
        : r.match ? this.why({ ...r, check }, n)
          : n ?? T.sinPareja
    return { why, problems: check?.problems ?? [], warnings: check?.warnings ?? [] }
  }

  private why(r: InboxResult, note: string | null): string {
    const name = path.posix.basename(r.match!.rel)
    const c = r.check, mezcla = c?.mezcla ? fraseMezcla(c.mezcla) : ''
    switch (r.decision) {
      case 'reemplazar': return T.reemplazar(name, c!.oldGrade, c!.newGrade, c!.warnings.join(' '))
      case 'no-sirve': return T.noSirve(name, c!.problems.join(' '), mejorNota(c!.newGrade, c!.oldGrade))
      default:
        if (r.match!.kind === 'probable') return T.probable(r.match!.by === 'tags', name, [mezcla && `${mezcla}.`, ...(c?.problems ?? [])].filter(Boolean).join(' '))
        if (r.match!.kind === 'mismo') return mezcla ? T.otraMezcla(name, mezcla, c!.problems.join(' ')) : T.mismo(name, c!.problems.join(' '))
        return note ?? T.seParece(name)
    }
  }

  /** Lo revisado de una carpeta (lo que sigue ahí y no cambió). */
  results(folder: string): InboxResult[] {
    // los temas de un ZIP de la Bandeja se abren en la carpeta de trabajo
    const prefixes = [path.resolve(folder) + path.sep, path.resolve(this.inbox.workDir) + path.sep]
    const rows = (this.db.prepare('SELECT path FROM inbox_items').all() as { path: string }[]).filter((r) => prefixes.some((p) => r.path.startsWith(p)))
    const out: InboxResult[] = [], carpetas = carpetasDeMusica(this.db, this.inbox?.raiz)
    for (const r of rows) { const c = this.cached(r.path, carpetas); if (c) out.push(c) }
    const order: Record<InboxResult['decision'], number> = { reemplazar: 0, falta: 1, mirar: 2, 'no-sirve': 3, 'sin-pareja': 4, error: 5 }
    return out.sort((a, b) => order[a.decision] - order[b.decision] || a.name.localeCompare(b.name))
  }

  /** La simulación de "Reemplazar todos": nada se toca hasta confirmar. */
  plan(folder: string): InboxPlan {
    // lo que la persona marcó «Ignorar» no entra: ni se reemplaza ni se aparta (la lista de la Bandeja ya no lo mostraba, pero
    // «Apartar el que no sirve» se lo llevaba igual; auditoría del 09/12)
    const all = this.results(folder).filter((r) => { try { return !this.inbox.ignored(r.path) } catch { return true } })
    const ok = all.filter((r) => r.decision === 'reemplazar' && r.match)
    const replace = ok.map((r) => {
      const m = r.match!
      return { path: r.path, name: r.name, fileId: m.fileId, rel: m.rel, newRel: destinoDe(m.rel, r.path, true), oldGrade: r.check?.oldGrade ?? null, newGrade: r.check?.newGrade ?? '', inRekordbox: false, warnings: r.check?.warnings ?? [] }
    })
    // dos archivos para el mismo tema: va el mejor con la regla de Duplicados (la nota, el formato, el que satura menos, el bitrate,
    // LAME antes que ffmpeg…; repaso de criterios del 24/10: antes, a igual nota, el primero por nombre); el otro queda para mirar
    const byTrack = new Map<number, number[]>()
    replace.forEach((p, i) => byTrack.set(p.fileId, [...(byTrack.get(p.fileId) ?? []), i]))
    const chosen = [...byTrack.values()].map((idx) => replace[idx.length === 1 ? idx[0] : pickKeeper(idx.map((i) => candidateItem(i, ok[i])))])
    const rb = new Set(this.deps.inRekordbox(chosen.map((p) => p.fileId)))
    for (const p of chosen) p.inRekordbox = rb.has(p.fileId)
    const lejos = enDiscoAusente(this.db) // la tuya, que es mejor, en un disco que no está: no se aparta la que llegó
    const reject = all.filter((r) => r.decision === 'no-sirve' && !(r.match && lejos(r.match.fileId))).map((r) => ({ path: r.path, name: r.name, reason: r.check?.problems.join(' ') || r.why, ...(r.match ? { fileId: r.match.fileId } : {}) }))
    return { replace: chosen, reject, rekordbox: rb.size }
  }

  /**
   * "Modo automático" (apagado de fábrica): lo que se puede reemplazar solo, sin preguntar, apenas llega. Solo con confianza:
   * el mismo audio según la huella acústica (no por el nombre ni los tags), mejor de verdad según la verificación y sin
   * avisos (otro master, con otro volumen, queda para que lo mires vos); nunca un tema que ya está en Rekordbox, y si llegaron
   * dos para el mismo tema, solo el mejor. null: queda para "Reemplazar todos" (o para mirar).
   */
  autoItem(folder: string, file: string): InboxPlan['replace'][number] | null {
    const r = this.cached(file)
    if (!r || r.decision !== 'reemplazar' || !r.match || r.match.kind !== 'mismo' || r.match.by !== 'sonido' || !r.check?.ok || r.check.warnings.length) return null
    const item = this.plan(folder).replace.find((p) => p.path === file)
    return item && !item.inRekordbox ? item : null
  }

  /**
   * Aplica la simulación (llamar con el candado tomado y el análisis en pausa). Cada reemplazo usa el Reemplazo de siempre
   * (papelera, tags, tapa, nombre, playlists, Historial y deshacer), todos en una misma tanda del Historial. `batch`: otra
   * tanda (el modo automático junta lo del día: `bandeja-auto-<día>`).
   */
  async apply(folder: string, plan: InboxPlan, on: { progress?: (done: number, total: number, current: string) => void; cancelled?: () => boolean } = {}, batchName?: string): Promise<InboxApplyResult> {
    const out: InboxApplyResult = { replaced: 0, rejected: 0, failed: [] }
    const batch = batchName ?? `bandeja-${Date.now()}`
    const total = plan.replace.length + plan.reject.length
    const breathe = breather() // de a un archivo por vuelta: cada ~30 ms la app respira (si no, cientos congelan la ventana)
    let done = 0
    for (const p of plan.replace) {
      await breathe()
      if (on.cancelled?.()) break
      on.progress?.(done++, total, p.name)
      const noVa = this.noSeToca(p.path)
      if (noVa) { out.failed.push({ name: p.name, error: noVa }); continue }
      const fresh = this.cached(p.path)
      if (!fresh || fresh.decision !== 'reemplazar' || fresh.match?.fileId !== p.fileId) { out.failed.push({ name: p.name, error: T.cambio }); continue }
      try {
        const r = await this.replacer.replace(p.fileId, p.path, { keepTags: true, keepCover: true, sameName: true, batch })
        out.replaced++
        const u = await this.aUsados(folder, p.path)
        if (u.falla) out.failed.push({ name: p.name, error: u.falla })
        this.wanted.replaced(p.fileId, r.replacementId, u.quedo, p.path)
      } catch (e) { out.failed.push({ name: p.name, error: (e as Error).message }) }
    }
    for (const r of plan.reject) {
      await breathe()
      if (on.cancelled?.()) break
      on.progress?.(done++, total, r.name)
      if (!fs.existsSync(r.path)) continue
      // primero, que no sea un tema de tu música (barrera 1); después, se aparta porque la tuya es mejor: solo si la tuya está en el disco y se lee (core/la-que-queda.ts)
      const noVa = this.noSeToca(r.path) ?? (r.fileId != null ? faltaLaQueQueda(this.db, r.fileId, this.inbox.raiz, r.path) : null)
      if (noVa) { out.failed.push({ name: r.name, error: noVa }); continue }
      const es = this.cached(r.path)?.check?.problemsEs // motivos.txt va en castellano (lo que PAILA escribe en tus carpetas no cambia de idioma)
      try { await this.moveDone(folder, r.path, REJECT_DIR, es?.length ? es.join(' ') : r.reason); out.rejected++; if (r.fileId != null) this.wanted?.esTuyo(r.path, r.fileId) } catch (e) { out.failed.push({ name: r.name, error: (e as Error).message }) }
    }
    out.failed.push(...await this.zipsUsados(folder))
    return out
  }

  /**
   * "Pasar a tu Música" (core/inboxadd.ts; llamar con el candado tomado) y después, como en apply, los ZIP de la Bandeja que
   * quedaron sin temas pasan a `usados/`: antes quedaban ahí aunque ya no tuvieran nada (22/10).
   */
  async addToMusic(folder: string, add: InboxAdd, plan: InboxAddPlan, chosen: string[], on?: Parameters<InboxAdd['apply']>[2]): Promise<InboxAddResult> {
    const r = await add.apply(plan, chosen, on)
    if (r.added) r.failed.push(...await this.zipsUsados(folder))
    return r
  }

  /** El que ya reemplazó a uno tuyo pasa a `usados/`. Si no se puede (abierto en otro programa) `falla` lo dice y no se vuelve a ofrecer: al deshacer, el modo automático lo aplicaba otra vez. */
  async aUsados(folder: string, file: string): Promise<{ quedo: string; falla: string | null }> {
    const quedo = await this.moveDone(folder, file, USED_DIR, undefined, true).catch(() => null)
    if (!quedo && fs.existsSync(file)) this.inbox.ignore(file)
    return { quedo: quedo ?? file, falla: quedo ? null : T.quedoAca }
  }

  /** `retireZips` al final de algo ya hecho: si falla, no lo tapa (salía «no se cambió nada» después de cambiar). Devuelve lo que no se pudo, para decirlo. */
  async zipsUsados(folder: string): Promise<{ name: string; error: string }[]> {
    try { await this.retireZips(folder); return [] } catch (e) { return [{ name: 'ZIP', error: T.zipQuedo((e as Error).message) }] }
  }

  /**
   * Un ZIP de la Bandeja cuyos temas ya se usaron todos (o no sirvieron) pasa a `usados/`, así no queda en la Bandeja
   * como si faltara algo. Su copia abierta en la carpeta de trabajo de PAILA (lo que quedó: tapas, textos) se saca.
   */
  async retireZips(folder: string) {
    for (const zip of zipsDe(folder)) {
      const dir = this.inbox.zipDir(zip)
      if (!fs.existsSync(dir)) continue // nunca se abrió: no se sabe qué tiene
      const abiertas = zipTerminado(dir, (z) => this.inbox.zipDir(z))
      if (!abiertas) continue // quedan temas por mirar, o un ZIP de adentro sin abrir
      await this.moveDone(folder, zip, USED_DIR)
      for (const d of abiertas) fs.rmSync(d, { recursive: true, force: true })
    }
  }

  /**
   * Mueve un archivo de la Bandeja a `usados/` o `no-sirvió/` sin pisar nada (si ya hay uno con ese nombre, le agrega un
   * número). Lo que no sirvió deja el motivo en `no-sirvió/motivos.txt`. Devuelve dónde quedó. Un tema de tu música no sale de su
   * lugar por acá. `yaMirado`: quien llama lo miró a fondo antes de reemplazar con él (después, su copia en tu música se le parece).
   */
  async moveDone(folder: string, file: string, sub: string, reason?: string, yaMirado = false): Promise<string> {
    const noVa = yaMirado ? null : this.noSeToca(file)
    if (noVa) throw new Error(noVa)
    const dir = path.join(folder, sub)
    fs.mkdirSync(dir, { recursive: true })
    const ext = path.extname(file), stem = path.basename(file, ext)
    let dest = path.join(dir, stem + ext)
    for (let i = 2; fs.existsSync(dest); i++) dest = path.join(dir, `${stem} (${i})${ext}`)
    // con el motor de operaciones: diario antes de mover (un corte en el medio lo resuelve la recuperación al abrir) y,
    // entre discos (un ZIP abierto en la carpeta de trabajo), copia verificada antes de sacar el original
    const r = await runMovesAsync(this.db, [{ kind: 'sacar', op: 'bandeja', rootId: null, fileId: null, src: file, dst: dest, data: { file, dest } }], {
      rootPath: () => null,
      annotate: () => { this.db.prepare('DELETE FROM inbox_items WHERE path = ?').run(file) },
    })
    if (r.failed.length) throw new Error(r.failed[0].error)
    if (reason) fs.appendFileSync(path.join(dir, REASONS_FILE), `${new Date().toLocaleString('es-AR')} · ${path.basename(dest)} · ${reason}\r\n`)
    return dest
  }
}

/** El único problema es que el tema de la biblioteca no estaba analizado: no se puede decidir, se mira a mano (no va a `no-sirvió/`). */
const onlyNotAnalyzed = (c: InboxCheck | null) => !!c && c.problems.length === 1 && !!c.notAnalyzed
