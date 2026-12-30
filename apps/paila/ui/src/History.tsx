// Pantalla Historial: todo lo que PAILA hizo en los archivos, tanda por tanda, con opción de deshacer.
import { Icon } from './icons'
import { useEffect, useMemo, useState } from 'react'
import type { HistoryDetail, HistoryEntry, HistoryKind, HistoryPunto } from '@paila/shared/types'
import { bytes, n } from './format'
import { conTeclado } from './conTeclado'
import { toast } from './toast'
import { Aviso, Pildora, Cabecera, Rico, Cargando, Pestanas } from '@paila/diseno'
import { fecha, fechaHora } from '@paila/shared/idioma'
import { ConfirmarBoton, Resultado, type ComoDeshacer, type ResultadoTanda } from './Confirmar'
import { papeleraCambio } from './papelera'
import { useAlCambiarCambios } from './hooks/useChanges'
import HistoryVolver from './HistoryVolver'
import { AvisoCadena, X, botonCadena, deshacerVarias, extraResultado, preguntaCadena, quedanDespues } from './historialCadena'
import { borradosAlDeshacer, soloBorrados } from './noVuelven'
import { TemaFicha } from './ficha'
import { T } from './History.textos'

const clean = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')

const KIND: Record<HistoryKind, { label: string; pill: string; help: string }> = {
  aplicar: { get label() { return X.aplicar }, pill: 'pill-green', get help() { return X.aplicarAyuda } },
  tags: { get label() { return T.k_tags }, pill: 'pill-blue', get help() { return T.k_tagsAyuda } },
  organizar: { get label() { return T.k_organizar }, pill: 'pill-green', get help() { return T.k_organizarAyuda } },
  papelera: { get label() { return T.k_papelera }, pill: 'pill-amber', get help() { return T.k_papeleraAyuda } },
  limpieza: { get label() { return T.k_limpieza }, pill: 'pill-amber', get help() { return T.k_limpiezaAyuda } },
  reemplazo: { get label() { return T.k_reemplazo }, pill: 'pill-blue', get help() { return T.k_reemplazoAyuda } },
  recorte: { get label() { return T.k_recorte }, pill: 'pill-blue', get help() { return T.k_recorteAyuda } },
  conversion: { get label() { return T.k_conversion }, pill: 'pill-blue', get help() { return T.k_conversionAyuda } },
  playlist: { get label() { return T.k_playlist }, pill: 'pill-green', get help() { return T.k_playlistAyuda } },
  pedido: { get label() { return T.k_pedido }, pill: 'pill-green', get help() { return T.k_pedidoAyuda } },
  traidas: { get label() { return T.k_traidas }, pill: 'pill-green', get help() { return T.k_traidasAyuda } },
  listas: { get label() { return T.k_listas }, pill: 'pill-green', get help() { return T.k_listasAyuda } },
  juntadas: { get label() { return T.k_juntadas }, pill: 'pill-green', get help() { return T.k_juntadasAyuda } },
  vaciado: { get label() { return T.k_vaciado }, pill: 'pill-red', get help() { return T.k_vaciadoAyuda } },
  bandeja: { get label() { return T.k_bandeja }, pill: 'pill-green', get help() { return T.k_bandejaAyuda } },
  comprimido: { get label() { return T.k_comprimido }, pill: 'pill-green', get help() { return T.k_comprimidoAyuda } },
  'comprimido-papelera': { get label() { return T.k_comprimidoPapelera }, pill: 'pill-amber', get help() { return T.k_comprimidoPapeleraAyuda } },
  separar: { get label() { return T.k_separar }, pill: 'pill-green', get help() { return T.k_separarAyuda } },
  carpetas: { get label() { return T.k_carpetas }, pill: 'pill-accent', get help() { return T.k_carpetasAyuda } },
  copia: { get label() { return T.k_copia }, pill: 'pill-accent', get help() { return T.k_copiaAyuda } },
}

/** Filtros de arriba: cada uno junta uno o más tipos. Un Aplicar va en los de sus partes (lo que de verdad tuvo), no en todos. */
const FILTERS: { key: string; label: string; kinds: HistoryKind[] | null; tip?: string }[] = [
  { key: 'all', get label() { return T.fTodo }, kinds: null },
  { key: 'tags', get label() { return T.fTags }, kinds: ['tags'] },
  { key: 'moves', get label() { return T.fCarpetas }, kinds: ['organizar', 'bandeja', 'comprimido', 'separar', 'carpetas'] },
  { key: 'trash', get label() { return T.fPapelera }, get tip() { return T.fPapeleraTip }, kinds: ['papelera', 'limpieza', 'comprimido-papelera', 'vaciado'] },
  { key: 'rep', get label() { return T.fReemp }, get tip() { return T.fReempTip }, kinds: ['reemplazo', 'conversion', 'recorte'] },
  // «Copias afuera» era la séptima pestaña y en una notebook partía la fila en dos: va con las playlists, que es lo que se copia (D193)
  { key: 'pl', get label() { return T.fPlaylists }, get tip() { return T.fPlaylistsTip }, kinds: ['playlist', 'pedido', 'traidas', 'listas', 'juntadas', 'copia'] },
]

/** ¿Esta tanda va en ese filtro? Exportada para los tests. */
export const vaEn = (e: Pick<HistoryEntry, 'kind' | 'partes'>, filtro: string): boolean => {
  const kinds = FILTERS.find((f) => f.key === filtro)?.kinds
  return !kinds || kinds.includes(e.kind) || (e.kind === 'aplicar' && (e.partes ?? []).some((p) => kinds.includes(p.kind)))
}

const undoLabel = (k: HistoryKind) => (k === 'papelera' || k === 'limpieza' || k === 'comprimido-papelera' ? T.restaurar : T.deshacer)
/** Adónde va lo que se saca al deshacer: lo que el deshacer deja en la papelera de PAILA (el archivo nuevo, lo sacado de un comprimido). */
const alDeshacer = (k: HistoryKind): ComoDeshacer => (k === 'reemplazo' || k === 'conversion' || k === 'recorte' || k === 'comprimido' || k === 'separar' ? 'papelera' : 'atras')
/** Qué hace deshacer cada tipo de tanda (lo que se lee antes de decir que sí). */
const queHace = (e: HistoryEntry) => e.kind === 'aplicar' ? X.cAplicar : e.kind === 'tags' ? T.cTags(T.temas(e.files)) : e.kind === 'playlist' ? T.cPlaylist : e.kind === 'pedido' ? T.cPedido : e.kind === 'juntadas' ? T.cJuntadas : e.kind === 'traidas' ? T.cTraidas : e.kind === 'papelera' || e.kind === 'limpieza' ? T.cPapelera : e.kind === 'organizar' ? T.cOrganizar : e.kind === 'bandeja' ? T.cBandeja : e.kind === 'comprimido' ? T.cComprimido : e.kind === 'separar' ? T.cSeparar : e.kind === 'carpetas' ? T.cCarpetas : T.cOtro

/** Cómo se deshace una tanda: lo mismo acá y en el "Deshacer lo último" de arriba (ChangesBar), para que pregunten igual. */
export function comoDeshacer(e: HistoryEntry): { boton: string; si: string; pregunta: string; aviso: string; deshacer: ComoDeshacer; restaura: boolean; noVuelven: number } {
  const boton = undoLabel(e.kind)
  return { boton, si: T.siHacer(boton), pregunta: T.pregunta(boton), aviso: queHace(e), deshacer: alDeshacer(e.kind), restaura: boton === T.restaurar, noVuelven: e.borrados ?? 0 }
}

function dayOf(iso: string): string {
  const d = new Date(iso), today = new Date()
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString()
  if (same(d, today)) return T.hoy
  const y = new Date(today); y.setDate(today.getDate() - 1)
  if (same(d, y)) return T.ayer
  return fecha(d, { weekday: 'long', day: 'numeric', month: 'long', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' })
}

/** Historial único: todo lo que PAILA hizo en los archivos, del más nuevo al más viejo, con Deshacer por tanda. */
export default function History({ onChanged }: { onChanged: () => void }) {
  const [list, setList] = useState<HistoryEntry[] | null>(null)
  const [filter, setFilter] = useState('all')
  const [open, setOpen] = useState<string | null>(null)
  const [detail, setDetail] = useState<HistoryDetail | null>(null)
  const [working, setWorking] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [res, setRes] = useState<ResultadoTanda | null>(null)
  const [elegidas, setElegidas] = useState<Set<string>>(new Set())

  const load = async () => setList(await window.paila.history())
  useEffect(() => { load() }, [])
  // «Deshacer lo último» o un Aplicar desde la barra de arriba, con el Historial abierto: la lista se pone al día sola
  useAlCambiarCambios(() => { void load() })
  // "Todo bien: borrar el respaldo" de una tanda (lo mismo que borrarlo en Configuración → Tu música)
  const dropBackup = async (id: number) => {
    setMsg(null); setRes(null)
    try {
      const r = await window.paila.backupsDelete([id])
      setRes({ hechos: T.respaldoBorradoOk(bytes(r.bytes)), fallados: r.failed })
      await load(); papeleraCambio()
    } catch (err) { setMsg(clean(err)) }
  }

  const keyOf = (e: HistoryEntry) => `${e.kind}:${e.id}`
  const shown = useMemo(() => (list ?? []).filter((e) => vaEn(e, filter)), [list, filter])
  const days = useMemo(() => {
    const m = new Map<string, HistoryEntry[]>()
    for (const e of shown) { const d = dayOf(e.at); m.set(d, [...(m.get(d) ?? []), e]) }
    return [...m.entries()]
  }, [shown])

  const toggle = async (e: HistoryEntry) => {
    const k = keyOf(e)
    if (open === k) { setOpen(null); return }
    setOpen(k); setDetail(null)
    setDetail(await window.paila.historyDetail(e.kind, e.id))
  }

  // con cadena: lo que vino después y la toca se deshace antes, de una (core/history-cadena.ts)
  const undo = async (e: HistoryEntry) => {
    setBusy(true); setWorking(keyOf(e)); setMsg(null); setRes(null)
    try {
      const r = e.cadena?.length ? await window.paila.historyUndoCadena(e.kind, e.id) : await window.paila.historyUndo(e.kind, e.id)
      const cuantos = e.kind === 'limpieza' ? T.archivos(r.done) : T.temas(r.done)
      const what = r.cambios != null ? T.seDeshicieron(r.cambios) : (e.kind === 'papelera' || e.kind === 'limpieza') && !e.cadena?.length ? T.seRestauraron(cuantos) : T.seDeshizoEn(cuantos)
      setRes({ hechos: what + extraResultado(r), fallados: r.failed })
      toast(r.failed.length ? T.deshizoParte : T.deshizoListo, r.failed.length ? 'info' : 'ok')
      onChanged()
      await load()
      if (open === keyOf(e)) setDetail(await window.paila.historyDetail(e.kind, e.id))
    } catch (err) { setMsg(clean(err)) } finally { setBusy(false); setWorking(null) }
  }

  const restaura = (e: HistoryEntry) => comoDeshacer(e).restaura
  const aDeshacer = (list ?? []).filter((e) => elegidas.has(keyOf(e)) && e.canUndo && !e.undone)
  const todasRestauran = aDeshacer.length > 0 && aDeshacer.every(restaura)
  const arrastra = new Set(aDeshacer.flatMap((e) => (e.cadena ?? []).map((c) => `${c.kind}:${c.id}`)).filter((k) => !elegidas.has(k))).size
  const volver = async (p: HistoryPunto) => {
    setBusy(true); setMsg(null); setRes(null)
    try {
      const r = await window.paila.historyVolver(p.tanda)
      setRes({ hechos: (r.cambios != null ? T.seDeshicieron(r.cambios) : T.seDeshizoEn(T.temas(r.done))) + extraResultado(r), fallados: r.failed })
      toast(r.failed.length ? T.deshizoParte : T.deshizoListo, r.failed.length ? 'info' : 'ok'); onChanged()
    } catch (err) { setMsg(clean(err)) } finally { setBusy(false); await load() }
  }
  const undoElegidas = async () => {
    setBusy(true); setMsg(null); setRes(null)
    try {
      const { hechos, fallados, ...resto } = await deshacerVarias(aDeshacer, (e) => window.paila.historyUndoCadena(e.kind, e.id))
      setRes({ hechos: T.seDeshicieron(hechos) + extraResultado(resto), fallados })
      toast(fallados.length ? T.deshizoParte : T.deshizoListo, fallados.length ? 'info' : 'ok')
      setElegidas(new Set()); onChanged()
    } catch (err) { setMsg(clean(err)) } finally { setBusy(false); await load() }
  }
  const elegir = (e: HistoryEntry, on: boolean) => setElegidas((x) => { const t = new Set(x); on ? t.add(keyOf(e)) : t.delete(keyOf(e)); return t })

  return (
    <div className="page">
      <Cabecera nivel={2} titulo={T.titulo} sub={T.sub} ayuda={<Rico texto={T.ayuda} />} />
      <Pestanas items={FILTERS.map((f) => ({ key: f.key, label: f.label, title: f.tip, count: list ? n(list.filter((e) => vaEn(e, f.key)).length) : undefined }))} value={filter} onChange={setFilter} />
      {shown.length > 0 && <p className="muted small hist-cuenta">{T.cuentan(shown.length, shown.filter((e) => e.undone).length)}</p>}
      {msg && <Aviso>{msg}</Aviso>}
      {res && <Resultado r={res} />}
      {elegidas.size > 0 && (
        <div className="actionbar">
          <ConfirmarBoton disabled={busy || !aDeshacer.length} onSi={undoElegidas} deshacer="atras" noVuelven={borradosAlDeshacer(aDeshacer, list ?? [])} si={T.siHacer(todasRestauran ? T.restaurar : T.deshacer)}
            pregunta={T.preguntaElegidos(todasRestauran ? T.restaurar : T.deshacer)} aviso={arrastra ? <span className="small">{X.tambien(arrastra)}</span> : undefined}>{busy ? T.deshaciendo : (todasRestauran ? T.restaurarElegidos : T.deshacerElegidos)(n(aDeshacer.length))}</ConfirmarBoton>
          <button className="link small" onClick={() => setElegidas(new Set())}>{T.quitarEleccion}</button>
        </div>
      )}
      <HistoryVolver version={list} busy={busy} onVolver={volver} />
      {list && !shown.length && <p className="muted">{list.length ? T.nadaTipo : T.nadaTodavia}</p>}
      {!list && <Cargando />}

      {days.map(([day, es]) => (
        <div key={day}>
          <h4 className="hist-day">{day}</h4>
          <div className="lista-filas">{es.map((e) => {
            const k = keyOf(e)
            return (
              <div key={k} className={`box ${e.undone ? 'skipped' : ''}`}>
                <div className="box-head clicable" title={open === k ? T.ocultar : T.ver} {...conTeclado(() => toggle(e))} onClick={(ev) => { if (!(ev.target as HTMLElement).closest('button, a, input, .confirmar')) toggle(e) }}>
                  {!e.undone && e.canUndo && <input type="checkbox" checked={elegidas.has(k)} disabled={busy} title={T.elegirTip} aria-label={T.elegirTip} onChange={(ev) => elegir(e, ev.target.checked)} />}
                  {/* deshecha, el sello es ese: «Aplicado» en verde decía lo contrario de lo que pasó */}
                  {e.undone ? <Pildora title={e.borrados ? T.deshechoMenosTip : T.deshechoTip}>{T.deshechoSello}</Pildora>
                    : <span className={`pill ${KIND[e.kind].pill}`} style={{ marginLeft: 0 }} title={KIND[e.kind].help}>{KIND[e.kind].label}</span>}
                  <b className="hist-sum">{e.summary}</b>
                  <span className="muted small">{/* fechaHora: en castellano, 16:39 y no «04:39 p. m.» (como en la barra de arriba; pasada de diseño, 13/12) */}{fechaHora(e.at, { hour: '2-digit', minute: '2-digit' })}</span>
                  <span className="push-right" />
                  <button className="link" aria-label={open === k ? T.ocultar : T.ver} title={open === k ? T.ocultar : T.ver} onClick={() => toggle(e)}><Icon name="chevron" size={13} className={open === k ? 'abierto' : ''} /></button>
                  {!e.undone && !e.canUndo && <span className="muted small" title={e.whyNot ?? ''}>{T.noSePuede} <span className="info">ⓘ</span></span>}
                </div>
                {!e.undone && e.whyNot && <div className="hist-note muted small">{e.whyNot}</div>}
                {/* «N archivos no vuelven», solo, es un dato: sin el triángulo de aviso (D229) */}
                {e.note && soloBorrados(e) ? <div className="hist-note small"><Icon name="trash" size={13} className="ic-inline" /> {e.note}</div> : e.note && <div className="hist-note"><span className="warn-inline small"><Icon name="alert" size={13} className="ic-inline" /> {e.note}</span></div>}
                {e.backups?.map((b) => (
                  <div key={b.dir} className="hist-note muted small">
                    {(b.op === 'deshacer-tags' ? T.respaldoDeshacer : b.light ? T.respaldo : T.respaldoCompleto)(bytes(b.bytes))} <span title={b.dir}>{b.dir}</span>{' '}
                    {b.exists ? <button className="link" onClick={() => window.paila.openFolder(b.dir)}>{T.abrirCarpeta}</button> : <span>· {T.respaldoBorrado}</span>}
                    {/* la oferta de limpieza: nunca se borran solos, la persona confirma que está todo bien */}
                    {b.exists && <> <ConfirmarBoton variant="ghost" size="sm" deshacer="respaldos" disabled={busy} si={T.siBorrar} pregunta={T.todoBienPreg(bytes(b.bytes))}
                      aviso={b.op === 'tags' ? <span className="small">{T.todoBienAviso}</span> : undefined} onSi={() => dropBackup(b.id)}>{T.todoBien}</ConfirmarBoton></>}
                  </div>
                ))}
                {open === k && (
                  <div className="hist-detail">
                    {!e.undone && e.canUndo && (
                      <div className="row">
                        {e.cadena?.length ? <ConfirmarBoton variant="ghost" size="sm" disabled={busy} onSi={() => undo(e)} deshacer="atras" noVuelven={borradosAlDeshacer([e], list ?? [])} si={T.siHacer(T.deshacer)}
                          pregunta={preguntaCadena(e)} aviso={<AvisoCadena e={e} queHace={queHace(e)} quedan={quedanDespues(e, list ?? [])} />}>{working === k ? T.deshaciendo : botonCadena(e)}</ConfirmarBoton>
                          : <ConfirmarBoton variant="ghost" size="sm" disabled={busy} onSi={() => undo(e)} deshacer={alDeshacer(e.kind)} noVuelven={e.borrados} si={T.siHacer(undoLabel(e.kind))}
                          pregunta={T.pregunta(undoLabel(e.kind))} aviso={<span className="small">{queHace(e)}</span>}>{working === k ? T.deshaciendo : undoLabel(e.kind)}</ConfirmarBoton>}
                      </div>
                    )}
                    {!detail ? <div className="muted small hist-row">{T.cargando}</div> : detail.rows.map((r, i) => (
                      <div key={i} className={`hist-row ${r.undone ? 'is-undone' : ''}`}>
                        <span className="ellipsis" title={r.folder ? `${r.folder}/${r.name}` : r.name}><TemaFicha id={r.fileId}><b>{r.name}</b></TemaFicha> {r.folder && <span className="muted small">{r.folder}</span>}</span>
                        <span className="muted small">{r.what}</span>
                        <span className="ellipsis small" title={r.before != null || r.after != null ? `${r.before ?? T.vacio} → ${r.after ?? T.vacio}` : ''}>
                          {(r.before != null || r.after != null) && <><span className="muted">{r.before ?? T.vacio}</span> → {r.after ?? T.vacio}</>}
                          {r.undone && <Pildora>{T.deshechoPil}</Pildora>}
                        </span>
                      </div>
                    ))}
                    {detail && detail.total > detail.rows.length && <div className="muted small hist-row">{T.yMas(n(detail.total - detail.rows.length))}</div>}
                  </div>
                )}
              </div>
            )
          })}</div>
        </div>
      ))}
    </div>
  )
}
