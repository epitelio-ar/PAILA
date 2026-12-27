// «Aplicar» (E208, D240): en la tira de arriba, cuántos cambios hay o cómo va lo que se aplica (TiraCambios.tsx),
// y una sola ventana (AplicarVentana.tsx) que sirve de vista previa, de avance y de comprobante. Este archivo guarda lo que está abierto
// y manda a aplicar, descartar y deshacer. El número sale de un solo lugar (shared/aplicar-cuenta.ts) y el avance lo cuenta el motor.
// Es la lista única: también lo que va a la papelera y lo que se mueve, con un solo Aplicar que lo hace en orden (core/aplicar.ts). En
// «Ordenar todo» muestra solo lo que no es de Ordenar: el Aplicar de esa pantalla es el de la pantalla (ordenarAplicar.ts).
// Sus botones mandan siempre los números de lo que se cuenta y se muestra, nunca «todo» (E200; tests/barra-aplica-lo-que-dice.test.tsx).
import { useEffect, useRef, useState } from 'react'
import { avanceEnCero, contarCambios, type AvanceTipo } from '@paila/shared/aplicar-cuenta'
import type { ApplyOptions, ApplyResult, BackupPlan, HistoryEntry, HistoryUndoResult, PendingChange, Visto } from '@paila/shared/types'
import { cuanto, JobPanel, useJob } from './jobs'
import { toast } from './toast'
import { formato, idioma } from '@paila/shared/idioma'
import { T as B } from './ChangesBar.textos'
import { T } from './Aplicar.textos'
import { comoDeshacer } from './History'
import { soloLoTuyo } from './historialCadena'
import { ConfirmarBoton, Resultado, type ResultadoTanda } from './Confirmar'
import { TiraCambios } from './TiraCambios'
import { AplicarVentana, resumenDe, type Momento } from './AplicarVentana'
import { AplicarAntes, VISTA_CERRADA, type Vista } from './AplicarAntes'
import { AplicarDurante, AplicarListo } from './AplicarRecibo'
import { idsConRespaldo, loQueAplicaLaBarra, opcionesAplicar, vaALaPapelera, vistosDe } from './aplicarOpciones'
import { noVolvieron } from './noVuelven'
import { LO_ULTIMO_MS, loUltimoFresco } from './loUltimo'
import { useFalta } from './hooks/useFalta'

const OCULTO = 'paila.deshacer-oculto'

const VER = 'paila:ver-cambios'
/** Abre la ventana de Aplicar desde otra pantalla (el "Revisar" de Para hacer, en el Inicio). */
export const verCambios = () => window.dispatchEvent(new Event(VER))

/** Cuándo fue, corto: "hoy a las 10:42", "ayer a las 18:05" o "el 22/10 a las 09:30" (en inglés, "yesterday at 6:05 PM"). */
export function cuando(iso: string, ahora = new Date()): string {
  const d = new Date(iso), hoy = ahora, ayer = new Date(hoy); ayer.setDate(hoy.getDate() - 1)
  // en castellano, 18:05 (no "06:05 p. m.", que es lo que da es-AR por defecto); en inglés, 6:05 PM
  const h = d.toLocaleTimeString(formato(), { hour: 'numeric', minute: '2-digit', ...(idioma() === 'es' ? { hourCycle: 'h23' as const } : {}) })
  if (d.toDateString() === hoy.toDateString()) return B.hoy(h)
  if (d.toDateString() === ayer.toDateString()) return B.ayer(h)
  return B.otroDia(d.toLocaleDateString(formato(), { day: 'numeric', month: 'numeric' }), h)
}

/** Cómo se recuerda que la persona ocultó el cartel de esta tanda (vuelve con la próxima). */
export const claveDe = (e: HistoryEntry) => `${e.kind}:${e.id}`
/** Lo último se ofrece si se puede deshacer y no se ocultó. Si lo último no se puede (vaciar la papelera), no se ofrece nada más viejo acá.
 *  Con cambios pendientes, no: al lado de "Descartar", "Deshacer" parecía deshacer lo propuesto y deshizo otra cosa (la persona 1 deshizo
 *  su separación de voz queriendo sacar 5 nombres propuestos, 31/10). Sigue en el Historial. */
export const puedeDeshacer = (e: HistoryEntry | null, oculto: string | null, pendientes = 0): e is HistoryEntry => !pendientes && !!e && !e.undone && e.canUndo && claveDe(e) !== oculto
/**
 * Cómo se ofrece deshacer lo último: suelto en la línea; adentro de la ventana, detrás de «Orden, respaldo y más» («menu»), cuando hay
 * algo elegido para aplicar (MASTERPLAN-5, 4.6; M26); o nada (con cambios que no se pudieron, cuyo «Sacarlos» se confundiría). Lo que
 * Ordenar armó sola no cuenta: antes tapaba «Deshacer lo último» en todas las pantallas.
 */
export const ofrecerDeshacer = (e: HistoryEntry | null, oculto: string | null, elegidos: number, fallados = 0): 'suelto' | 'menu' | null =>
  !puedeDeshacer(e, oculto) ? null : elegidos > 0 ? 'menu' : fallados > 0 ? null : 'suelto'
/**
 * De los cambios que no se pudieron, cuántos pueden ser de lo último que se hizo: los de antes no tapan su Deshacer (con una falla vieja
 * salía 3 de 3 bien y no se ofrecía, 26/12). `limpio`: el último Aplicar que salió entero; de uno que no se vio terminar, no se sabe.
 */
export const fallasDeLoUltimo = (e: HistoryEntry | null, limpio: number | null, malos: number): number => (e?.kind === 'aplicar' && e.id !== limpio ? malos : 0)

export default function ChangesBar({ pending: all, ultimo, analyzing, enOrdenar = false, sinPropone = false, hayBoton = false, onApply, onDiscard, onUndo, onOrdenar }: {
  pending: PendingChange[]; ultimo: HistoryEntry | null; analyzing: boolean
  /** En Arreglar no se nombra lo que Ordenar propone: ya está a la vista ahí. */
  sinPropone?: boolean
  /** En «Ordenar todo»: acá va solo lo que no es de Ordenar, y sin botón verde (lo de Ordenar lo cuenta y lo aplica la pantalla). */
  enOrdenar?: boolean
  /** Ir a «Ordenar todo», a revisar lo que PAILA armó sola. */
  onOrdenar?: () => void
  /** La pantalla ya tiene su botón «Revisar y aplicar N» (el pie de Arreglar): la tira no lo repite. */
  hayBoton?: boolean
  /** Siempre con los números de lo que se aplica o se descarta: nunca se pide «todo» (sin números es todo lo que haya en la base). */
  onApply: (vistos: Visto[], opts?: ApplyOptions) => Promise<ApplyResult | string>; onDiscard: (vistos: Visto[]) => void; onUndo: (e: HistoryEntry) => Promise<HistoryUndoResult | string>
}) {
  // lo que falló al aplicar queda aparte, con su motivo: "Aplicar" cuenta solo lo que sí se puede (choques del 27/10, C4)
  const malos = all.filter((p) => p.error), sinError = all.filter((p) => !p.error)
  // Fuera de Ordenar se aplica lo que elegiste vos. Lo que Ordenar armó sola al entrar ahí (`sola`) solo se nombra, con «Revisar en
  // Ordenar»: antes, con solo pasar por Ordenar, todas las pantallas decían «Para aplicar: 487 en 487 temas».
  const propone = enOrdenar || sinPropone ? [] : sinError.filter((p) => p.sola)
  const sinTildar = sinError.filter((p) => p.sinTildar)
  const pending = loQueAplicaLaBarra(all, enOrdenar) // la misma cuenta que usan las pantallas (aplicarOpciones.ts)
  const cuenta = contarCambios(pending)

  /** La ventana: cerrada, en lo que hay para aplicar, o en cómo va y cómo terminó. */
  const [abierta, setAbierta] = useState<'cambios' | 'recibo' | null>(null)
  const [vista, setVista] = useState<Vista>(VISTA_CERRADA)
  // «Borrar para siempre»: sin tildar siempre. La tilde se guarda con la lista de lo que iba a la papelera cuando se tildó: si esa lista
  // cambia, no vale más. Y se pierde al abrir, al cerrar y al aplicar.
  const [marca, setMarca] = useState<string | null>(null)
  const deBorrar = pending.filter(vaALaPapelera).map((p) => `${p.id}:${p.huella ?? ''}`).join('|')
  const borrar = !!deBorrar && marca === deBorrar
  /** Lo que se acaba de mandar: hasta que el motor avisa, y hasta que la lista se releyó. */
  const [mandado, setMandado] = useState<{ antes: number | null; tipos: AvanceTipo[]; total: number; borrar: boolean } | null>(null)
  /** El pedido entero falló: por qué. Lo dice la ventana, adentro (en la barra quedaba tapado por el fondo). */
  const [error, setError] = useState<string | null>(null)
  const [res, setRes] = useState<ResultadoTanda | null>(null) // cómo terminó un Deshacer que dejó algo sin volver
  const [bk, setBk] = useState<BackupPlan | null>(null)
  // "Deshacer lo último" se puede ocultar (decidido el 22/10): sigue en el Historial. Se recuerda por tanda: vuelve con la próxima.
  const [hidden, setHidden] = useState<string | null>(() => { try { return localStorage.getItem(OCULTO) } catch { return null } })
  const hide = (k: string) => { setHidden(k); try { localStorage.setItem(OCULTO, k) } catch { /* sin almacenamiento: se oculta hasta cerrar */ } }
  const job = useJob('apply'), falta = useFalta(job)

  // el trabajo de antes no cuenta si ya se mandó otro. Se reconoce por cuál era, no por la hora: el reloj de la ventana y el del motor
  // no coinciden al milisegundo, y con la hora la ventana quedaba en «Preparando» hasta el final (visto en la app, 26/12)
  const mio = job && (!mandado || job.startedAt !== mandado.antes) ? job : null
  const recibo = mio && !mio.running ? mio.aplicar?.recibo ?? null : null
  const [limpio, setLimpio] = useState<number | null>(null)
  useEffect(() => { if (recibo) setLimpio(recibo.aplicados === recibo.pedidos ? recibo.tanda : null) }, [recibo])
  const corre = !!mio?.running || (!!mandado && !recibo && !mio?.failed)
  const tipos = mio?.aplicar?.tipos ?? mandado?.tipos ?? [], total = mio?.total || mandado?.total || 0
  const hechos = tipos.reduce((k, t) => k + t.hechos, 0), pct = total ? Math.floor((tipos.reduce((k, t) => k + t.hechos + t.no, 0) * 100) / total) : 0
  const momento: Momento = corre ? 'durante' : abierta === 'recibo' && recibo ? 'listo' : 'antes'

  const abrir = (que: 'cambios' | 'recibo', grupo: string | null = null) => { setMarca(null); setError(null); setVista({ ...VISTA_CERRADA, grupo }); setAbierta(que) }
  const olvidar = () => { if (recibo || job?.failed) void window.paila.dismissJob('apply') }
  // al cerrar, el foco vuelve a la tira (o al pie de Arreglar): el botón que abrió la ventana puede ya no estar
  const alCerrar = useRef(false)
  const cerrar = () => { if (momento === 'listo') olvidar(); alCerrar.current = true; setMarca(null); setAbierta(null) }
  useEffect(() => {
    if (abierta || !alCerrar.current) return
    alCerrar.current = false
    if (!document.activeElement || document.activeElement === document.body) document.querySelector<HTMLElement>('.tira-cambios .tira-boton, .columna-pie .btn')?.focus()
  }, [abierta])
  useEffect(() => { const f = () => abrir(job?.running ? 'recibo' : 'cambios'); window.addEventListener(VER, f); return () => window.removeEventListener(VER, f) }, [job?.running])
  // se sacó todo de la lista: no queda nada para mirar
  const vacia = !pending.length && !malos.length && !sinTildar.length && !corre
  useEffect(() => { if (vacia) setAbierta((a) => (a === 'cambios' ? null : a)) }, [vacia])
  // tocar un tema de la lista abre su ficha: la ventana se corre para que se vea
  useEffect(() => { if (!abierta) return; const f = () => setAbierta(null); window.addEventListener('paila:ficha', f); return () => window.removeEventListener('paila:ficha', f) }, [abierta])
  // con la ventana cerrada y todo hecho, «Listo» se va solo (queda «Lo último», con su Deshacer). Si algo no se hizo, espera a que lo mires
  const todoBien = !!recibo && recibo.aplicados === recibo.pedidos && !recibo.sinPoderBorrar?.length
  useEffect(() => { if (!todoBien || abierta) return; const t = setTimeout(olvidar, 12_000); return () => clearTimeout(t) }, [todoBien, abierta, job?.startedAt])
  // el respaldo de lo que se va a escribir (ops/backup.ts): cuánto ocupa y dónde va, para decirlo antes de aplicar. Solo de lo que
  // este Aplicar escribe, y solo con la ventana abierta
  useEffect(() => {
    const conRespaldo = abierta === 'cambios' ? idsConRespaldo(pending) : []
    if (!conRespaldo.length) { setBk(null); return }
    let vivo = true
    window.paila.backupPlan(conRespaldo).then((p) => { if (vivo) setBk(p) }, () => { /* sin vista previa del respaldo: lo dice al aplicar */ })
    return () => { vivo = false }
  }, [all, enOrdenar, abierta])

  // con la ventana abierta, el lugar de lo que se mueve sigue a lo demás de la lista (se fue una copia, cambió un nombre): se ve antes de
  // aplicar, y no falla después por «va a otro lugar» (core/mover-al-dia.ts)
  const deLugar = abierta === 'cambios' && pending.some((p) => p.field === 'mover') ? pending.filter((p) => p.field !== 'mover').map((p) => p.huella).join() : null
  useEffect(() => { if (deLugar != null) void window.paila.moverAlDia().then((k) => { if (k) window.dispatchEvent(new Event('paila:papelera')) }, () => { /* si no se pudo, lo mira el Aplicar */ }) }, [deLugar])

  // `reintento`: «Probar de nuevo» lo que falló. Ese nunca borra para siempre (E190)
  const aplicar = async (ps: PendingChange[], reintento = false) => {
    if (!ps.length || corre) return
    const opts = opcionesAplicar(borrar, reintento)
    setMandado({ antes: job?.startedAt ?? null, tipos: avanceEnCero(ps), total: ps.length, borrar: !!opts?.borrar }); setMarca(null); setError(null); setRes(null); setAbierta('recibo')
    // cada renglón va como se mostró, con su huella: si la lista cambió por atrás, ese no se aplica y vuelve como falla (core/lista-vista.ts)
    const r = await onApply(vistosDe(ps), opts)
    setMandado(null)
    if (typeof r === 'string') { setError(r); toast(r, 'error') }
  }
  // descartar y tildar también mandan lo que se mostró, renglón por renglón (nunca «todo»); el que ya no es ese no se toca, y se dice
  const descartar = (ps: PendingChange[]) => onDiscard(vistosDe(ps))
  const tildar = async (ps: PendingChange[]) => { const r = await window.paila.tildarRestos(vistosDe(ps)); window.dispatchEvent(new Event('paila:papelera')); if (r.cambiaron) toast(B.noSeTildaron(r.cambiaron), 'info') }

  // «Lo último» suelto se va solo a los 10 minutos (sigue en el Historial): antes quedaba horas arriba de cada pantalla (P1, 13/12)
  const [, setTic] = useState(0)
  const vence = ultimo ? new Date(ultimo.at).getTime() + LO_ULTIMO_MS : 0
  useEffect(() => {
    const queda = vence - Date.now()
    if (queda <= 0) return
    const t = setTimeout(() => setTic((x) => x + 1), queda + 500)
    return () => clearTimeout(t)
  }, [vence])
  const como = ultimo ? comoDeshacer(ultimo) : null
  const undo = async () => {
    if (!ultimo || !como) return
    setRes(null); setAbierta(null); olvidar()
    const r = await onUndo(ultimo)
    if (typeof r === 'string') return toast(r, 'error')
    const hechos = (r.cambios != null ? B.seDeshicieron(r.cambios) : (como.restaura ? B.seRestauraron : B.seDeshizo)(r.done)) + noVolvieron(r)
    if (r.failed.length) setRes({ hechos, fallados: r.failed })
    if (soloLoTuyo(r.failed)) hide(claveDe(ultimo)) // lo que cambiaste vos no se pisa: volver a ofrecer Deshacer no haría nada
    else toast(hechos, 'ok')
  }
  const ofrece = ofrecerDeshacer(ultimo, hidden, pending.length, fallasDeLoUltimo(ultimo, limpio, malos.length))
  const suelto = ofrece === 'suelto' && loUltimoFresco(ultimo) && !!como && !corre
  // el Deshacer del comprobante es el de ESE Aplicar: si lo último ya es otra cosa, se deshace desde el Historial
  const delRecibo = !!recibo && recibo.tanda != null && ultimo?.kind === 'aplicar' && ultimo.id === recibo.tanda && ultimo.canUndo && !ultimo.undone && como && !mandado ? { ultimo, como, hacer: () => void undo() } : null
  const botonDeshacer = como && ultimo && suelto ? (
    <ConfirmarBoton variant="ghost" onSi={() => void undo()} deshacer={como.deshacer} noVuelven={como.noVuelven} si={como.si} pregunta={como.pregunta} aviso={<span className="small">{ultimo.summary}. {como.aviso}</span>}>{como.boton}</ConfirmarBoton>
  ) : null

  const fallo = !corre && !!job?.failed && !recibo // el Aplicar entero no pudo ni empezar o se cortó: lo dice el motor
  const titulo = momento === 'durante' ? T.aplicando(hechos, total) : momento === 'listo' ? (recibo!.cancelado ? T.cancelado : T.listo)(recibo!.aplicados, recibo!.pedidos)
    : pending.length ? <>{T.vas} <b>{T.cambios(cuenta.cambios)}</b></> : T.nada
  const espera = !mio || mio.waiting || mio.aplicar?.etapa === 'preparando'
  const debajo = momento === 'listo' ? resumenDe(recibo!) : momento === 'antes' ? pending.length > 0 && T.enTemas(cuenta.temas, cuenta.otros)
    : mio?.cancelling ? T.cancelando : espera ? T.preparando
      : <>{pct >= 100 ? T.terminando : falta == null ? T.calculando : T.falta(cuanto(falta))}{mio.current && pct < 100 && <span className="ap-ahora" title={mio.current}> {T.ahora} {mio.current.split(/[\\/]/).pop()}</span>}</>
  const problema = res || fallo ? <>{res && <Resultado r={res} onCerrar={() => setRes(null)} />}{fallo && <JobPanel job={job!} unit={B.unidadCambios} onDismiss={olvidar} />}</> : null
  return (
    <>
      <TiraCambios va={corre ? { hechos, total, pct, cancelando: !!mio?.cancelling } : null} recibo={recibo} cambios={mandado ? 0 : cuenta.cambios} temas={cuenta.temas} otros={cuenta.otros} malos={malos.length} sinTildar={sinTildar.length}
        hayBoton={hayBoton} ultimo={suelto && ultimo ? { que: ultimo.summary, cuando: cuando(ultimo.at), onOcultar: () => hide(claveDe(ultimo)) } : null} deshacer={botonDeshacer} problema={abierta ? null : problema} dice={res ? T.seDeshizoCorto : undefined} onAbrir={abrir} />
      {abierta && (
        <AplicarVentana momento={momento} titulo={titulo} debajo={debajo} pct={momento === 'durante' ? pct : undefined} onCerrar={cerrar}
          sello={momento === 'listo' && todoBien ? T.aplicado : undefined} anuncio={momento === 'durante' ? (mio?.cancelling ? T.cancelando : pct >= 25 ? T.porcentaje(Math.floor(pct / 25) * 25) : '') : ''}>
          {momento === 'durante' ? <AplicarDurante tipos={tipos} job={mio} borrar={mio?.aplicar?.borrar ?? !!mandado?.borrar} onCancelar={() => void window.paila.cancelJob('apply')} />
            : momento === 'listo' ? <AplicarListo r={recibo!} abierto={vista.grupo} onAbrir={(g) => setVista({ ...vista, grupo: g })} onCerrar={cerrar} deshacer={mandado && recibo!.tanda != null ? 'mirando' : delRecibo} ocupado={!!mandado}
              reintentables={(ids) => { const esos = new Set(ids); return malos.filter((p) => esos.has(p.id)).map((p) => p.id) }} onReintentar={(ids) => { const esos = new Set(ids); void aplicar(malos.filter((p) => esos.has(p.id)), true) }} />
              : <AplicarAntes pending={pending} malos={malos} sinTildar={sinTildar} propone={propone} vista={vista} onVista={setVista} borrar={borrar} onBorrar={(si) => setMarca(si ? deBorrar : null)} respaldo={bk} analyzing={analyzing} error={error ?? (fallo ? job!.summary : null)}
                onAplicar={() => void aplicar(pending)} onReintentar={(ps) => void aplicar(ps, true)} onDescartar={descartar} onTildar={(ps) => void tildar(ps)} onCerrar={cerrar} onOrdenar={onOrdenar && (() => { cerrar(); onOrdenar() })}
                anterior={recibo && { ...recibo, ver: () => abrir('recibo') }}
                deshacer={ofrece === 'menu' && ultimo && como ? { ultimo, como, cuando: cuando(ultimo.at), hacer: () => void undo() } : null} />}
        </AplicarVentana>
      )}
    </>
  )
}
