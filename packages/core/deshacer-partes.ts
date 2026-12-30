// Deshacer por partes (D242), lo que usa la app: qué tipos de cambio tiene una tanda y cuánto queda hecho de cada uno (`tipos`), qué
// pasa si se deshace uno, una sola cosa o todo (`plan`, antes de tocar nada) y hacerlo (`deshacer`). El plan se vuelve a armar justo antes de hacerlo:
// si lo que arrastra ya no es lo que la persona vio, no se toca nada y vuelve el plan nuevo. Lo que no se deshizo queda para después.
import crypto from 'node:crypto'
import type { Db } from './db'
import { Planificador, type Cuenta } from './deshacer-plan'
import { cosasHechas, lotesDe, nombre, porPartes, type Cosa } from './deshacer-renglones'
import { NO, PAPELERA, TAMBIEN, X, type MotivoNo, type MotivoTambien } from './deshacer.textos'
import { archivosDe, cuantos, hacer } from './deshacer-hacer'
import type { HistoryDeps } from './history'
import { tandasAplicar } from './history-cadena'
import { base } from './history-text'
import { repBlock, repGroups } from './history-replace'
import { camino, metas, respaldosDe } from './respaldos-camino'
import type { HistoryKind, HistoryRef, HistoryUndoResult, PedidoDeshacer, PlanDeshacer, ResultadoDeshacer, TambienVuelve, TipoDeCambio, TipoDeTanda } from '@paila/shared/types'

const ORDEN: TipoDeCambio[] = ['datos', 'nombres', 'tapas', 'movido', 'papelera', 'copias', 'carpetas']
/** Cuántos renglones de cada tanda se deshicieron, por registro (los que siguen hechos salen de core/deshacer-renglones.ts). */
const DESHECHOS = {
  j: `SELECT CASE WHEN field IN ('filename', 'extension') THEN 'nombres' WHEN field IN ('cover', 'folderCover') THEN 'tapas' ELSE 'datos' END AS tipo, COUNT(*) AS n FROM journal WHERE batch_id = ? AND undone_at IS NOT NULL GROUP BY 1`,
  t: `SELECT 'papelera' AS tipo, COUNT(*) AS n FROM trash_log WHERE batch_id = ? AND restored_at IS NOT NULL`,
  m: `SELECT CASE WHEN file_id IS NULL THEN 'papelera' ELSE 'movido' END AS tipo, COUNT(*) AS n FROM moves_log WHERE batch_id = ? AND undone_at IS NOT NULL AND (file_id IS NOT NULL OR to_rel LIKE '%_PAILA/papelera/%') GROUP BY 1`,
  z: `SELECT 'papelera' AS tipo, COUNT(DISTINCT archive_id) AS n FROM archive_trashed WHERE batch = ? AND restored_at IS NOT NULL`,
  d: `SELECT 'carpetas' AS tipo, COUNT(*) AS n FROM empty_dirs_log WHERE batch = ? AND restored_at IS NOT NULL`,
}

/** Todo lo que la persona vio, en una huella. Cada lista se ordena por su lado: qué vuelve y qué no se puede no se mezclan. */
const firmar = (listas: string[][]) => crypto.createHash('sha1').update(JSON.stringify(listas.map((l) => [...l].sort()))).digest('hex')

export class DeshacerPartes {
  constructor(private db: Db, private deps: HistoryDeps) {}

  /** De una tanda, cuánto queda hecho y cuánto se deshizo de cada tipo. Vacío: esa tanda no se puede deshacer por partes. */
  tipos(ref: HistoryRef, hechas = cosasHechas(this.db)): TipoDeTanda[] {
    const out = new Map<TipoDeCambio, TipoDeTanda>()
    const de = (tipo: TipoDeCambio) => { let x = out.get(tipo); if (!x) out.set(tipo, x = { tipo, hechos: 0, deshechos: 0, borrados: 0 }); return x }
    const lotes = lotesDe(this.db, ref), mias = this.deLotes(hechas, lotes)
    for (const t of ORDEN) {
      const l = mias.filter((c) => c.tipo === t), n = (xs: Cosa[]) => (t === 'carpetas' ? xs.length : cuantos(xs))
      if (!l.length) continue
      const x = de(t), vivas = l.filter((c) => !c.ido)
      x.hechos = n(vivas); x.borrados = n(l.filter((c) => c.ido))
      const con = t === 'movido' ? vivas.filter((c) => c.tema != null && nombre(c.de) !== nombre(c.a)).length : 0
      if (con) x.conNombre = con
    }
    for (const p of lotes) {
      if (p.reg === 'r') { const n = (repGroups(this.db).find((g) => g[0].id === p.lote) ?? []).filter((r) => r.undone).length; if (n) de('copias').deshechos += n; continue }
      for (const r of this.db.prepare(DESHECHOS[p.reg]).all(p.lote) as { tipo: TipoDeCambio; n: number }[]) if (r.n) de(r.tipo).deshechos += r.n
    }
    return ORDEN.flatMap((t) => out.get(t) ?? [])
  }

  /** Qué pasaría: qué vuelve, qué más vuelve con eso y qué no se puede. No toca nada. */
  plan(p: PedidoDeshacer): PlanDeshacer { return this.armar(p).plan }

  /** Lo hace, si el plan sigue siendo el que se mostró (`firma`). Si no, no toca nada y devuelve el de ahora en `cambio`. */
  async deshacer(p: PedidoDeshacer, firma: string): Promise<ResultadoDeshacer> {
    const { plan, cuenta } = this.armar(p)
    if (plan.firma !== firma) return { done: 0, failed: [], cambio: plan }
    const { suma: _suma, ...r } = await hacer(this.db, this.deps, cuenta.cosas, cuenta.necesita, p.cosas && new Set(p.cosas))
    return { ...r, ...(plan.borrados ? { borrados: plan.borrados } : {}) }
  }

  /**
   * Tandas enteras: todos sus renglones, por el mismo camino. Qué más vuelve con ellas ya lo dijo su `cadena` (core/history-cadena.ts), así
   * que acá no se suma nada: lo que no se pueda falla con su motivo, lo que dependía de eso espera, y lo demás sigue. `done` suma lo de cada parte.
   */
  async enteras(refs: HistoryRef[]): Promise<HistoryUndoResult> {
    const pl = new Planificador({ db: this.db, rootPath: this.deps.rootPath, covers: () => this.deps.changes.covers })
    const trabadas = new Set(repGroups(this.db).flat().filter((r) => !r.undone && repBlock(this.db, r, (id) => !!this.deps.rootPath(id))).map((r) => r.id))
    const cosas = this.deLotes(pl.todas, refs.flatMap((r) => lotesDe(this.db, r))).filter((c) => !c.ido && !(c.reg === 'r' && trabadas.has(c.id))).reverse()
    const { suma, ...r } = await hacer(this.db, this.deps, cosas, pl.dependencias(cosas))
    return { ...r, done: suma }
  }

  private deLotes(todas: readonly Cosa[], lotes: { reg: string; lote: number }[]) {
    const k = new Set(lotes.map((l) => `${l.reg}:${l.lote}`))
    return todas.filter((c) => k.has(`${c.reg}:${c.lote}`))
  }

  private armar(p: PedidoDeshacer): { plan: PlanDeshacer; cuenta: Cuenta } {
    if (!porPartes(p.tanda.kind)) throw new Error(X.noEsta)
    const pl = new Planificador({ db: this.db, rootPath: this.deps.rootPath, covers: () => this.deps.changes.covers })
    const mias = this.deLotes(pl.todas, lotesDe(this.db, p.tanda)), cuales = p.cosas && new Set(p.cosas)
    const pedidas = mias.filter((c) => (!p.tipo || c.tipo === p.tipo) && (!cuales || cuales.has(c.clave)))
    if (!pedidas.length || (cuales && pedidas.length < cuales.size)) throw new Error(X.noEsta)
    const cuenta = pl.calcular(pedidas)
    this.conVacias(mias, cuenta)
    const pedida = new Set(pedidas.map((c) => c.clave)), refDe = this.refs()
    const tambien = new Map<string, TambienVuelve & { cs: Cosa[] }>()
    for (const c of cuenta.cosas) {
      const motivo = cuenta.porque.get(c.clave)
      if (!motivo) continue
      const tanda = refDe(c), k = `${motivo}|${c.tipo}|${tanda.kind}:${tanda.id}`
      const x = tambien.get(k) ?? { motivo, tipo: c.tipo, tanda, cambios: 0, texto: '', cosas: [], cs: [] }
      x.cs.push(c); x.cosas.push(c.clave); tambien.set(k, x)
    }
    const no = new Map<MotivoNo, Cosa[]>()
    for (const [k, m] of cuenta.no) no.set(m, [...(no.get(m) ?? []), pl.cosa(k)!])
    const tuyas = pl.tuyas(cuenta.cosas), sinRespaldo = this.sinRespaldo(cuenta.cosas)
    const grupo = (motivo: string, texto: string, cs: Cosa[]) => ({ motivo, cambios: cuantos(cs) || cs.length, texto, cosas: cs.map((c) => c.clave), ejemplos: [...new Set(cs.map((c) => base(c.de)))].slice(0, 5) })
    const plan: PlanDeshacer = {
      cambios: cuantos(cuenta.cosas.filter((c) => pedida.has(c.clave))), archivos: archivosDe(cuenta.cosas),
      tambien: [...tambien.values()].map(({ cs, ...x }) => { const n = cuantos(cs) || cs.length; return { ...x, cambios: n, texto: TAMBIEN[x.motivo as MotivoTambien](n) } }),
      noSePuede: [...no].map(([motivo, cs]) => grupo(motivo, NO[motivo], cs)),
      aLaPapelera: [...tuyas].map(([motivo, cs]) => grupo(motivo, PAPELERA[motivo](cs.length), cs)),
      borrados: cuantos(pedidas.filter((c) => c.ido)), sinRespaldo,
      firma: firmar([cuenta.cosas.map((c) => c.clave), [...cuenta.no].map(([k, m]) => `${k} ${m}`), [...tuyas].flatMap(([m, cs]) => cs.map((c) => `${c.clave} ${m}`)), [`${sinRespaldo}`]]),
    }
    return { plan, cuenta }
  }

  /** Con lo último que quedaba de la tanda vuelven también sus carpetas vacías, para que no quede a medias por eso. */
  private conVacias(mias: Cosa[], c: Cuenta) {
    const vuelve = new Set(c.cosas.map((x) => x.clave)), vacias = mias.filter((x) => x.reg === 'd' && !vuelve.has(x.clave))
    if (!vacias.length || !c.cosas.some((x) => x.reg !== 'd') || mias.some((x) => x.reg !== 'd' && !x.ido && !vuelve.has(x.clave))) return
    for (const x of vacias) if (this.deps.rootPath(x.raiz!)) { c.cosas.push(x); c.porque.set(x.clave, 'vacias'); c.necesita.set(x.clave, []) }
  }

  /** De qué entrada del Historial es cada cosa. */
  private refs(): (c: Cosa) => HistoryRef {
    const de = new Map<string, HistoryRef>(), reg = (k: HistoryKind) => ({ tags: 'j', papelera: 't', organizar: 'm', limpieza: 'm', reemplazo: 'r', 'comprimido-papelera': 'z', carpetas: 'd' } as Partial<Record<HistoryKind, string>>)[k]
    for (const t of tandasAplicar(this.db)) for (const p of t.partes) de.set(`${reg(p.kind)}:${p.id}`, { kind: 'aplicar', id: t.id })
    const copias = new Map(repGroups(this.db).map((g) => [g[0].id, g[0].cls === 'recorte' ? 'recorte' : g[0].cls === 'reemplazo' ? 'reemplazo' : 'conversion'] as const))
    const suelta = (c: Cosa): HistoryKind => (c.reg === 'r' ? copias.get(c.lote)! : c.reg === 'm' ? (c.tipo === 'papelera' ? 'limpieza' : 'organizar') : ({ j: 'tags', t: 'papelera', z: 'comprimido-papelera', d: 'carpetas' } as const)[c.reg])
    return (c) => de.get(`${c.reg}:${c.lote}`) ?? { kind: suelta(c), id: c.lote }
  }

  /** Cuántos archivos podrían volver byte a byte si sus respaldos siguieran, y no están (se borraron a mano). */
  private sinRespaldo(cosas: readonly Cosa[]): number {
    const por = new Map<number, Set<number>>()
    for (const c of cosas) if (c.reg === 'j' && (c.tipo === 'datos' || c.campo === 'cover')) por.set(c.tema!, (por.get(c.tema!) ?? new Set()).add(c.id))
    if (!por.size) return 0
    let n = 0
    for (const [f, d] of respaldosDe(this.db, new Set(por.keys()))) {
      const hoy = d.pasos.at(-1)?.nueva, a = metas(d, por.get(f)!)
      if (hoy && a.length && !camino(d.pasos, hoy, a) && camino(d.pasos, hoy, a, () => true)) n++
    }
    return n
  }
}
