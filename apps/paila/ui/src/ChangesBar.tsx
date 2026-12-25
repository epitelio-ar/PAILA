// La barra de arriba (una sola, repaso del 27/10): los avisos del escaneo, lo que vas a aplicar y Deshacer lo último. Ver el antes y el después, aplicar con avance en vivo, descartar, y deshacer lo último que hizo PAILA
// (la última tanda del Historial, de cualquier tipo), diciendo qué es y cuándo fue. Desde la etapa 2 del MASTERPLAN-5 es la lista única:
// también lo que va a la papelera y lo que se mueve, con un solo Aplicar que lo hace en orden (core/aplicar.ts). En «Ordenar todo»
// muestra solo lo que no es de Ordenar, sin botón verde: el Aplicar de esa pantalla es el de la pantalla (ordenarAplicar.ts).
// Sus botones mandan siempre los números de lo que la barra cuenta y muestra, nunca «todo» (E200; tests/barra-aplica-lo-que-dice.test.tsx).
import { useEffect, useState } from 'react'
import type { ApplyOptions, ApplyResult, BackupPlan, HistoryEntry, HistoryUndoResult, PendingChange, Visto } from '@paila/shared/types'
import { JobPanel, useJob } from './jobs'
import { bytes, n } from './format'
import { toast } from './toast'
import { Boton, Rico } from '@paila/diseno'
import { formato, idioma } from '@paila/shared/idioma'
import { T } from './ChangesBar.textos'
import { comoDeshacer } from './History'
import { ConfirmarBoton, Resultado, type ResultadoTanda } from './Confirmar'
import { ChangesFila } from './ChangesFila'
import { avisosDeAplicar, comoQuedo, idsConRespaldo, loQueAplicaLaBarra, opcionesAplicar, vaALaPapelera, vistosDe } from './aplicarOpciones'
import { noVolvieron } from './noVuelven'
import { LO_ULTIMO_MS, loUltimoFresco } from './loUltimo'


const LABEL: Record<PendingChange['field'], string> = {
  papelera: T.papelera, limpieza: T.limpieza, comprimido: T.comprimido, mover: T.mover, reemplazo: T.reemplazo, trim: T.trim, cover: T.cover, folderCover: T.folderCover, replaygain: T.replaygain, comment: T.comment, serato: T.serato, bpm: T.bpm, key: T.key,
  filename: T.filename,
  extension: T.extension,
  title: T.title, artist: T.artist, albumArtist: T.albumArtist, album: T.album, track: T.track, year: T.year, genre: T.genre,
}

const OCULTO = 'paila.deshacer-oculto'

const VER = 'paila:ver-cambios'
/** Abre la lista de Cambios pendientes desde otra pantalla (el "Revisar" de Para hacer, en el Inicio). */
export const verCambios = () => window.dispatchEvent(new Event(VER))

/** Cuándo fue, corto: "hoy a las 10:42", "ayer a las 18:05" o "el 22/10 a las 09:30" (en inglés, "yesterday at 6:05 PM"). */
export function cuando(iso: string, ahora = new Date()): string {
  const d = new Date(iso), hoy = ahora, ayer = new Date(hoy); ayer.setDate(hoy.getDate() - 1)
  // en castellano, 18:05 (no "06:05 p. m.", que es lo que da es-AR por defecto); en inglés, 6:05 PM
  const h = d.toLocaleTimeString(formato(), { hour: 'numeric', minute: '2-digit', ...(idioma() === 'es' ? { hourCycle: 'h23' as const } : {}) })
  if (d.toDateString() === hoy.toDateString()) return T.hoy(h)
  if (d.toDateString() === ayer.toDateString()) return T.ayer(h)
  return T.otroDia(d.toLocaleDateString(formato(), { day: 'numeric', month: 'numeric' }), h)
}

/** Cómo se recuerda que la persona ocultó el cartel de esta tanda (vuelve con la próxima). */
export const claveDe = (e: HistoryEntry) => `${e.kind}:${e.id}`
/** Lo último se ofrece si se puede deshacer y no se ocultó. Si lo último no se puede (vaciar la papelera), no se ofrece nada más viejo acá.
 *  Con cambios pendientes, no: al lado de "Descartar", "Deshacer" parecía deshacer lo propuesto y deshizo otra cosa (la persona 1 deshizo
 *  su separación de voz queriendo sacar 5 nombres propuestos, 31/10). Sigue en el Historial. */
export const puedeDeshacer = (e: HistoryEntry | null, oculto: string | null, pendientes = 0): e is HistoryEntry => !pendientes && !!e && !e.undone && e.canUndo && claveDe(e) !== oculto
/**
 * Cómo se ofrece deshacer lo último: suelto, dentro de «Deshacer…» (que pregunta qué y ofrece primero descartar lo que elegiste y no
 * aplicaste: MASTERPLAN-5, 4.6; M26) o nada (con temas que no se pudieron aplicar, cuyo «Sacarlos» se confundiría). Lo que Ordenar
 * armó sola no cuenta: no tiene un Descartar al lado, y antes tapaba «Deshacer lo último» en todas las pantallas.
 */
export const ofrecerDeshacer = (e: HistoryEntry | null, oculto: string | null, elegidos: number, fallados = 0): 'suelto' | 'menu' | null =>
  !puedeDeshacer(e, oculto) ? null : elegidos > 0 ? 'menu' : fallados > 0 ? null : 'suelto'

/** Barra de "Cambios pendientes": ver el antes y el después, aplicar con avance en vivo, descartar y deshacer la última tanda. */
export default function ChangesBar({ pending: all, ultimo, analyzing, enOrdenar = false, sinPropone = false, avisos = [], onApply, onDiscard, onUndo, onOrdenar }: {
  pending: PendingChange[]; ultimo: HistoryEntry | null; analyzing: boolean
  /** En Ordenar y en Sonido no va el renglón «Ordenar propone…»: en una notebook, con «Lo último», se comían 100 px arriba del título
   *  (pasada de diseño 13/12, P1). Lo que propone Ordenar se ve como número al lado de «Ordenar todo» en la barra. */
  sinPropone?: boolean
  /** En «Ordenar todo»: acá va solo lo que no es de Ordenar, y sin botón verde (lo de Ordenar lo cuenta y lo aplica la pantalla). */
  enOrdenar?: boolean
  /** Ir a «Ordenar todo», a revisar lo que PAILA armó sola. */
  onOrdenar?: () => void
  /** Los avisos del escaneo, ya cortados y con su "y N más": van en esta misma barra (una sola arriba, repaso del 27/10) */
  avisos?: string[]
  /** Siempre con los números de lo que se aplica o se descarta: esta barra nunca pide «todo» (sin números es todo lo que haya en la base). */
  onApply: (vistos: Visto[], opts?: ApplyOptions) => Promise<ApplyResult | string>; onDiscard: (vistos: Visto[]) => void; onUndo: (e: HistoryEntry) => Promise<HistoryUndoResult | string>
}) {
  // lo que falló al aplicar queda aparte, con su motivo: "Aplicar" cuenta solo lo que sí se puede (choques del 27/10, C4)
  const malos = all.filter((p) => p.error)
  const sinError = all.filter((p) => !p.error)
  // Fuera de Ordenar, «Para aplicar» es lo que elegiste vos. Lo que Ordenar armó sola al entrar ahí (`sola`) va en su renglón, con
  // «Revisar en Ordenar» y sin Aplicar: antes, con solo pasar por Ordenar, todas las pantallas decían «Para aplicar: 487 en 487 temas».
  const propone = enOrdenar || sinPropone ? [] : sinError.filter((p) => p.sola)
  // los restos de las carpetas viejas que no son seguro basura: se ven aparte, sin tildar, y Aplicar no los incluye (revisión del 13/12, M2)
  const sinTildar = sinError.filter((p) => p.sinTildar)
  const pending = loQueAplicaLaBarra(all, enOrdenar) // la misma cuenta que usan las pantallas (aplicarOpciones.ts)
  const [verSinTildar, setVerSinTildar] = useState(false)
  // también con lo que se mostró, cada renglón con su huella: el que ya no es ese no se tilda, y se dice (core/lista-vista.ts)
  const tildar = async (ps: PendingChange[]) => { const r = await window.paila.tildarRestos(vistosDe(ps)); window.dispatchEvent(new Event('paila:papelera')); if (r.cambiaron) toast(T.noSeTildaron(r.cambiaron), 'info') }
  const [verMalos, setVerMalos] = useState(false)
  const [open, setOpen] = useState(false)
  useEffect(() => { const f = () => setOpen(true); window.addEventListener(VER, f); return () => window.removeEventListener(VER, f) }, [])
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  // con algo para aplicar, «Deshacer…» pregunta qué: primero descartar lo no aplicado (MASTERPLAN-5, 4.6; M26)
  const [elegirDeshacer, setElegirDeshacer] = useState(false)
  const [res, setRes] = useState<ResultadoTanda | null>(null)
  // el respaldo de lo que se va a escribir (ops/backup.ts): cuánto ocupa y dónde va, para decirlo antes de aplicar. Solo de lo que
  // este Aplicar escribe: sin lista contaba también lo que Ordenar armó sola y lo que falló («de 3 archivos» y se escribía 1)
  const [bk, setBk] = useState<BackupPlan | null>(null)
  useEffect(() => {
    const conRespaldo = idsConRespaldo(pending)
    if (!conRespaldo.length) { setBk(null); return }
    let vivo = true
    window.paila.backupPlan(conRespaldo).then((p) => { if (vivo) setBk(p) }, () => { /* sin vista previa del respaldo: lo dice al aplicar */ })
    return () => { vivo = false }
  }, [all, enOrdenar])
  // "Deshacer lo último" se puede ocultar (decidido el 22/10): sigue en el Historial. Se recuerda por tanda: vuelve con la próxima.
  const [hidden, setHidden] = useState<string | null>(() => { try { return localStorage.getItem(OCULTO) } catch { return null } })
  const hide = (k: string) => { setHidden(k); try { localStorage.setItem(OCULTO, k) } catch { /* sin almacenamiento: se oculta hasta cerrar */ } }
  const job = useJob('apply')
  const [borrar, setBorrar] = useState(false) // «Borrar definitivo» lo que va a la papelera (el autor, 05/12)
  const working = !!job?.running

  // una sola cosa por vez en esta barra (el autor, 01/11: "hay que tocar 3-5 botoncitos para ir cerrando cosas"): sin fallas, no
  // queda ningún cartel para cerrar; la barra dice "Listo:" con lo hecho y su Deshacer, y a los segundos vuelve a "Lo último"
  const [recien, setRecien] = useState(false)
  useEffect(() => { if (!recien) return; const t = setTimeout(() => setRecien(false), 12_000); return () => clearTimeout(t) }, [recien])
  const report = (hechos: (k: number) => string, r: ApplyResult | string, deshacer?: ResultadoTanda['deshacer']) => {
    if (typeof r === 'string') return toast(r, 'error')
    // lo que no se pudo sigue pendiente, aparte y con su motivo (la fila "no se pudieron hacer", con "Sacarlos")
    if (r.failed.length) setRes({ hechos: hechos(r.applied), fallados: r.failed, deshacer })
    else { setRes(null); setRecien(true) }
  }
  // el avance de Aplicar se ve mientras corre; al terminar bien se va solo (antes quedaba "Terminó" con su propia cruz)
  useEffect(() => { if (job && !job.running && !job.failed && !job.problems.length) void window.paila.dismissJob('apply') }, [job])
  // `reintento`: «Probar de nuevo» lo que falló. Ese nunca borra; el botón Aplicar sí, con o sin lista de cambios elegidos (E190)
  const apply = async (ids: number[], reintento = false) => {
    const esos = new Set(ids)
    const van = all.filter((p) => esos.has(p.id))
    const trims = van.some((p) => p.field === 'trim')
    setRes(null)
    // cada renglón va como se mostró, con su huella: si la lista cambió por atrás, ese no se aplica y vuelve como falla (core/lista-vista.ts)
    const r = await onApply(vistosDe(van), opcionesAplicar(borrar, reintento))
    // lo que se borró para siempre se dice con su cuenta: en el resultado si algo falló; si no, en el cartelito. Y si se canceló con la
    // casilla tildada, que no se borró nada (aplicarOpciones.ts, avisosDeAplicar: lo mismo dice el botón de Ordenar)
    const { borrados, sinBorrar, cambiaron, cuenta } = avisosDeAplicar(r)
    // si lo aplicado y las fallas no suman lo que decía la barra, va la cuenta entera en vez de «Se aplicaron N» (E206)
    report((k) => [cuenta || (cambiaron && !k ? '' : T.seAplicaron(k)), borrados, sinBorrar, cambiaron].filter(Boolean).join(' '), r, typeof r === 'string' ? undefined : comoQuedo(r, van))
    if (typeof r !== 'string' && !r.failed.length) { if (borrados) toast(borrados, 'ok'); else if (sinBorrar) toast(sinBorrar, 'info'); if (cuenta) toast(cuenta, 'info') }
    setBorrar(false)
    // los recortes cambian el audio: el original queda en la papelera y se deshacen como cualquier tanda del Historial
    if (trims && typeof r !== 'string') toast(T.recortesHistorial)
  }
  // «Lo último» suelto se va solo a los 10 minutos (sigue en el Historial): antes quedaba horas arriba de cada pantalla (P1, 13/12)
  const [, setTic] = useState(0)
  const vence = ultimo ? new Date(ultimo.at).getTime() + LO_ULTIMO_MS : 0
  useEffect(() => {
    const falta = vence - Date.now()
    if (falta <= 0) return
    const t = setTimeout(() => setTic((x) => x + 1), falta + 500)
    return () => clearTimeout(t)
  }, [vence])
  const fresco = loUltimoFresco(ultimo)
  const como = ultimo ? comoDeshacer(ultimo) : null
  const undo = async () => {
    if (!ultimo || !como) return
    setRes(null)
    const r = await onUndo(ultimo)
    if (typeof r === 'string') return toast(r, 'error')
    const hechos = (como.restaura ? T.seRestauraron : T.seDeshizo)(r.done) + noVolvieron(r)
    if (r.failed.length) setRes({ hechos, fallados: r.failed })
    else toast(hechos, 'ok')
  }

  // lo que no es un tema (Espacio, ZIP/RAR) no tiene ficha (fileId 0): se cuenta aparte, como archivos
  const files = new Set(pending.filter((p) => p.fileId > 0).map((p) => p.fileId)).size
  const otros = pending.filter((p) => p.fileId <= 0).length
  const cuantos = (f: (p: PendingChange) => boolean) => pending.filter(f).length
  const aPapelera = cuantos(vaALaPapelera)
  const sinCopia = cuantos((p) => p.field === 'papelera' && !!p.sinOtraCopia) // con «Borrar definitivo» no vuelven más (E154)
  const partes = T.partes(cuantos((p) => p.field === 'papelera'), cuantos((p) => !['papelera', 'limpieza', 'comprimido', 'mover', 'cover', 'folderCover', 'reemplazo'].includes(p.field)), cuantos((p) => p.field === 'mover'), cuantos((p) => p.field === 'cover' || p.field === 'folderCover'), cuantos((p) => p.field === 'reemplazo'), cuantos((p) => p.field === 'limpieza'), cuantos((p) => p.field === 'comprimido'))
  // Aplicar, Descartar y «Borrar definitivo» de esta barra van siempre, en todas las pantallas, sobre lo que la barra cuenta y muestra
  // («Para aplicar: N»), con sus números: nunca sobre «todo». Antes, donde no va el renglón «Ordenar propone…» (Duplicados, Arreglar
  // nombres, Géneros, Tapas, Organizar, Espacio, Sonido) iban sin números: la barra decía «1 cambio» y aplicaba además lo que Ordenar
  // había armado sola, repetidos a la papelera incluidos, y con la casilla tildada los borraba para siempre (E200, 23/12).
  const soloEsos = pending.map((p) => p.id)
  // descartar también manda lo que se mostró, renglón por renglón (nunca «todo»)
  const descartar = (ps: PendingChange[]) => onDiscard(vistosDe(ps))
  const clave = ultimo ? claveDe(ultimo) : null
  const recienVale = recien && !pending.length && !malos.length && !!ultimo && !ultimo.undone && ultimo.canUndo
  // con lo elegido para aplicar, Deshacer no va suelto (la persona 1, 31/10): «Deshacer…» pregunta qué, y lo primero es descartar
  const ofrece = ofrecerDeshacer(ultimo, hidden, pending.length, malos.length)
  const canUndo = !!como && (recienVale || (ofrece === 'suelto' && fresco))
  const conMenu = ofrece === 'menu' && !!como && !working
  if (!pending.length && !propone.length && !sinTildar.length && !malos.length && !canUndo && !job && !res && !avisos.length) return null
  // los motivos, juntos: "3 · El archivo ya no está"
  const porQue = [...malos.reduce((m, p) => m.set(p.error!, (m.get(p.error!) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1])

  return (
    <div className="changes-bar">
      {avisos.map((w, i) => <div key={i} className="changes-aviso small">{w}</div>)}
      {(pending.length > 0 || canUndo) && <div className="changes-head">
        {pending.length > 0 && (
          <>
            <b title={enOrdenar ? T.aparteTip : T.nadaEscrito.replace(/^ · /, '')}>{enOrdenar ? T.aparte(n(pending.length), files + otros) : T.titulo(n(pending.length), files, otros)}</b>
            <span className="muted small changes-nada">{T.nadaEscrito}</span>
            <button className="link" onClick={() => setOpen(!open)}>{open ? T.ocultar : T.verAntes}</button>
            <span className="push-right" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              {elegirDeshacer && ultimo && como ? (
                <>
                  <span className="small">{T.queDeshacer}</span>
                  <Boton size="sm" onClick={() => { setElegirDeshacer(false); if (pending.length > 20) setConfirmDiscard(true); else descartar(pending) }} title={T.descartarTip}>{T.descartarNoAplicado(n(pending.length))}</Boton>
                  <span title={ultimo.summary}>
                    <ConfirmarBoton variant="ghost" size="sm" onSi={() => { setElegirDeshacer(false); void undo() }} deshacer={como.deshacer} noVuelven={como.noVuelven} si={como.si} pregunta={como.pregunta} aviso={<span className="small">{ultimo.summary}. {como.aviso}</span>}>{T.deshacerAplicado(cuando(ultimo.at))}</ConfirmarBoton>
                  </span>
                  <Boton variant="ghost" size="sm" onClick={() => setElegirDeshacer(false)}>{T.no}</Boton>
                </>
              ) : confirmDiscard ? (
                <>
                  <span className="small">{T.descartarPreg(n(pending.length))}</span>
                  <Boton size="sm" onClick={() => { setConfirmDiscard(false); descartar(pending) }}>{T.siDescartar}</Boton>
                  <Boton variant="ghost" size="sm" onClick={() => setConfirmDiscard(false)}>{T.no}</Boton>
                </>
              ) : (
                <>
                  {conMenu && <Boton variant="ghost" onClick={() => setElegirDeshacer(true)} title={T.deshacerMenuTip}>{T.deshacerMenu}</Boton>}
                  <Boton variant="ghost" disabled={working} onClick={() => (pending.length > 20 ? setConfirmDiscard(true) : descartar(pending))} title={working ? T.descartarTipOcupado : T.descartarTip}>{enOrdenar ? T.descartarEsos : T.descartar}</Boton>
                  <span title={borrar && aPapelera > 0 ? T.aplicarBorraTip : T.aplicarTip}>
                    <ConfirmarBoton variant={enOrdenar ? 'ghost' : 'aplicar'} disabled={working} onSi={() => apply(soloEsos)} deshacer={borrar && aPapelera > 0 ? 'borrado' : 'historial'} pregunta={T.aplicarPreg(pending.length, files, otros)}
                      aviso={<span className="small"><b>{partes}</b>. {T.orden}{aPapelera > 0 && <label className="borrar-def"><input type="checkbox" checked={borrar} onChange={(e) => setBorrar(e.target.checked)} /> {T.borrarDef(aPapelera)}{sinCopia > 0 && <b className="danger-text">{T.borrarSinCopia(sinCopia)}</b>}</label>}{!enOrdenar && bk && (bk.problem || bk.files) ? <span className={bk.problem || bk.warning ? 'warn-inline' : 'muted'}> {bk.problem ?? <>{T.respaldo(bk.files, bytes(bk.bytes), bk.dirs.join(', '))}{bk.warning && <> {bk.warning}</>}</>}</span> : null}</span>}>{enOrdenar ? T.aplicarEsos(pending.length) : T.aplicar}</ConfirmarBoton>
                  </span>
                </>
              )}
            </span>
          </>
        )}
        {canUndo && !working && ultimo && como && (
          <span className="ultimo-hecho" title={T.deshacerTip}>
            {/* el resumen se puede cortar si es largo; el cuándo no, que es lo que dice si es lo de hoy o algo viejo */}
            <span className="small ultimo-que" title={ultimo.summary}><Rico texto={recien ? T.listo(ultimo.summary) : T.ultimo(ultimo.summary)} /></span>
            <span className="small muted ultimo-cuando">{cuando(ultimo.at)}</span>
            <ConfirmarBoton variant="ghost" onSi={undo} deshacer={como.deshacer} noVuelven={como.noVuelven} si={como.si} pregunta={como.pregunta} aviso={<span className="small">{ultimo.summary}. {como.aviso}</span>}>{como.boton}</ConfirmarBoton>
          </span>
        )}
        {canUndo && !working && !pending.length && clave && (
          <button className="link small" onClick={() => hide(clave)} title={T.ocultarTip}>{T.ocultar}</button>
        )}
      </div>}
      {propone.length > 0 && !working && (
        <div className="changes-head changes-propone" style={pending.length || canUndo ? { marginTop: 4 } : undefined}>
          <span className="small"><Rico texto={pending.length ? T.proponeMas(propone.length) : T.propone(propone.length, new Set(propone.map((p) => p.fileId)).size)} /></span>
          {onOrdenar && <span className="push-right"><Boton variant="ghost" size="sm" onClick={onOrdenar}>{T.revisarEnOrdenar}</Boton></span>}
        </div>
      )}
      {sinTildar.length > 0 && !working && (
        <div className="changes-head changes-propone" style={{ marginTop: 4 }}>
          <span className="small" title={T.sinTildarTip}><Rico texto={T.sinTildar(sinTildar.length)} /></span>
          <button className="link small" onClick={() => setVerSinTildar(!verSinTildar)}>{verSinTildar ? T.ocultar : T.verCuales}</button>
          <span className="push-right" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <Boton variant="ghost" size="sm" onClick={() => void tildar(sinTildar)} title={T.tildarlosTip}>{T.tildarlos}</Boton>
            <Boton variant="ghost" size="sm" onClick={() => descartar(sinTildar)} title={T.dejarlosTip}>{T.dejarlos}</Boton>
          </span>
        </div>
      )}
      {verSinTildar && sinTildar.length > 0 && (
        <ul className="small" style={{ margin: '4px 0 0', paddingLeft: 18 }}>
          {sinTildar.slice(0, 50).map((p) => (
            <li key={p.id}>
              <label><input type="checkbox" checked={false} onChange={() => void tildar([p])} /> <span title={p.rel}>{p.rel}</span> <span className="muted">· {p.after}</span></label>
            </li>
          ))}
        </ul>
      )}
      {malos.length > 0 && !working && (
        <div className="changes-head" style={{ marginTop: 4 }}>
          <span className="warn-inline small" title={T.noSePuedenTip}>{T.noSePueden(n(malos.length))}</span>
          <button className="link small" onClick={() => setVerMalos(!verMalos)}>{verMalos ? T.ocultar : T.verPorQue}</button>
          <span className="push-right" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <Boton variant="ghost" size="sm" onClick={() => apply(malos.map((p) => p.id), true)} title={T.probarTip}>{T.probar}</Boton>
            <Boton variant="ghost" size="sm" onClick={() => descartar(malos)} title={T.sacarlosTip}>{T.sacarlos}</Boton>
          </span>
        </div>
      )}
      {verMalos && malos.length > 0 && (
        <ul className="small" style={{ margin: '4px 0 0', paddingLeft: 18 }}>
          {porQue.slice(0, 8).map(([por, k]) => <li key={por}>{T.motivo(n(k), por)}</li>)}
        </ul>
      )}
      {res && <Resultado r={res} onCerrar={() => setRes(null)} />}
      {analyzing && pending.length > 0 && !working && <div className="muted small" style={{ marginTop: 4 }}>{T.pausa}</div>}
      {job && (job.running || job.failed || job.problems.length > 0) && (
        <JobPanel job={job} unit={T.unidadCambios} onDismiss={() => window.paila.dismissJob('apply')}>
          {job.running && <Boton variant="ghost" size="sm" disabled={job.cancelling} onClick={() => window.paila.cancelJob('apply')}>{T.cancelar}</Boton>}
          {job.running && <span className="muted small">{T.avanceNota}</span>}
        </JobPanel>
      )}
      {open && pending.length > 0 && (
        <table className="changes-table">
          <thead><tr><th>{T.colArchivo}</th><th>{T.colCampo}</th><th>{T.colAntes}</th><th>{T.colDespues}</th><th /></tr></thead>
          {/* tema por tema: cada fila se puede dejar como está (una tapa: quedarse con la que tiene), sin tocar las demás */}
          <tbody>{pending.slice(0, 200).map((p) => <ChangesFila key={p.id} p={p} label={LABEL[p.field]} onDejar={() => descartar([p])} />)}</tbody>
        </table>
      )}
      {open && pending.length > 200 && <div className="muted small">{T.masCambios(n(pending.length - 200))}</div>}
    </div>
  )
}
