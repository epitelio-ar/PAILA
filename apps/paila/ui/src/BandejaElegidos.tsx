// La ventana del disco cuando se eligió reemplazar algo: en una sola vista previa, qué se reemplaza (y cuáles quedarían peor), qué pasa a tu
// música y qué no se puede. Con el sí, primero reemplaza (core/inbox-elegidos.ts) y después pasa lo nuevo (core/inboxadd.ts): son dos
// renglones del Historial, cada uno se deshace. Lo que cambió desde que se mostró no se toca y se dice cuál. Si lo primero falla o se
// cancela, lo segundo no se hace, y el resultado dice qué quedó sin hacer.
import { useEffect, useRef, useState } from 'react'
import type { ComoQueda, ElegidoPlan, InboxAddPlan } from '@paila/shared/types'
import { Aviso, Boton, Cargando, Nota, Pildora, Rico, Ventana } from '@paila/diseno'
import { ConfirmarBoton, type ResultadoTanda } from './Confirmar'
import { AlLado, formatoDe } from './BandejaFilas'
import { TemaFicha } from './ficha'
import { useTope } from './ListaLarga'
import { mensajeDe } from './format'
import { avisarError } from './toast'
import { T } from './BandejaDisco.textos'

const COMO: Record<ComoQueda, { dice: string; tono: 'ok' | 'neutro' | 'atencion' }> = {
  mejor: { dice: T.mejor, tono: 'ok' }, igual: { dice: T.igual, tono: 'neutro' }, peor: { dice: T.peor, tono: 'atencion' }, 'no-se-sabe': { dice: T.noSeSabe, tono: 'neutro' },
}
const NO_ES_MEJOR = { dice: T.noEsMejor, tono: 'neutro' as const }
/** «queda igual» no alcanza si PAILA vio algo: con el motivo al lado, «no es mejor». */
const comoDice = (x: ElegidoPlan) => (x.como === 'igual' && x.motivo ? NO_ES_MEJOR : COMO[x.como])
const nombre = (x: ElegidoPlan) => x.title || (x.rel.split('/').pop() ?? x.name).replace(/\.[^.]+$/, '')
/** «Uno», «Dos» y 3 más */
const entre = (xs: string[]) => xs.slice(0, 6).map((x) => `«${x}»`).join(', ') + (xs.length > 6 ? '…' : '')
const cuales = (xs: ElegidoPlan[]) => entre(xs.map(nombre))

/** `aSabiendas`: los que ya tenés con el mismo nombre y tildaste igual, viéndolo. Si PAILA lo nota recién acá, ese no pasa y se dice. */
export function VentanaElegidos({ pasar, cambiar, aSabiendas, onClose, onDone }: { pasar: string[]; cambiar: string[]; aSabiendas?: string[]; onClose: () => void; onDone: (r: ResultadoTanda) => void }) {
  const [plan, setPlan] = useState<{ cambian: ElegidoPlan[]; pasan: InboxAddPlan | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const clave = JSON.stringify([pasar, cambiar]), cerrar = useRef(onClose), yendo = useRef(false)
  cerrar.current = onClose
  useEffect(() => {
    let ok = true
    const [p, c] = JSON.parse(clave) as [string[], string[]]
    Promise.all([window.paila.elegidosPlan(c), p.length ? window.paila.inboxAddPlan(p) : null])
      .then(([cambian, pasan]) => { if (ok) setPlan({ cambian, pasan }) }, (e) => { avisarError(e); cerrar.current() })
    return () => { ok = false }
  }, [clave])
  const cambianVe = useTope(), pasanVe = useTope(), noVe = useTope() // cada lista con su «Ver más»
  const van = plan?.cambian.filter((x) => !x.noVa) ?? [], no = plan?.cambian.filter((x) => x.noVa) ?? [], itemsPasan = plan?.pasan?.root ? plan.pasan.items : []
  const quedan = itemsPasan.filter((x) => x.tuyo?.igual && !aSabiendas?.includes(x.path)), pasan = itemsPasan.filter((x) => !quedan.includes(x))
  const peores = van.filter((x) => x.como === 'peor'), otros = van.filter((x) => x.otroTema), rb = van.filter((x) => x.inRekordbox).length

  const aplicar = async () => {
    if (!plan || yendo.current) return
    yendo.current = true; setBusy(true)
    const fallados: { name: string; error: string }[] = []
    let hechos = 0, pasaron = 0, cancelado = false, cayo = false, sinCambiar = 0, sinPasar = 0
    if (van.length) {
      try {
        const r = await window.paila.elegidosCambiar(van)
        hechos = r.hechos; cancelado = !!r.cancelado; sinCambiar = r.sinHacer ?? 0; fallados.push(...r.failed)
      } catch (e) { cayo = true; fallados.push({ name: T.boton(0, van.length), error: mensajeDe(e) }) }
    }
    // cancelado o con todo caído: lo que sigue no se hace
    if (cancelado || cayo) sinPasar = pasan.length
    else if (pasan.length) try { const r = await window.paila.inboxAddApply(plan.pasan!, pasan.map((x) => x.path)); pasaron = r.added; fallados.push(...r.failed) } catch (e) { fallados.push({ name: T.boton(pasan.length, 0), error: mensajeDe(e) }) }
    onDone({ hechos: T.hecho(pasaron, hechos), fallados, ...(cancelado ? { cancelado } : {}), ...(hechos + pasaron ? { deshacer: 'historial' } : {}), ...(sinPasar + sinCambiar > 0 ? { extra: <div>{T.sinHacer(sinPasar, sinCambiar)}</div> } : {}) })
  }

  return (
    <Ventana onClose={onClose} busy={busy} className="rep-modal">
      <h2>{T.boton(plan ? pasan.length : pasar.length, plan ? van.length : cambiar.length)}</h2>
      {!plan ? <Cargando>{T.mirando}</Cargando> : (<>
        <p className="muted small">{T.nadaTodavia}{van.length > 0 && <> <Rico texto={T.seReemplazanNota} /></>}</p>
        {peores.length > 0 && <Aviso tone="atencion">{T.peores(peores.length, cuales(peores))}</Aviso>}
        {otros.length > 0 && <Aviso tone="atencion">{T.otros(otros.length, cuales(otros))}</Aviso>}
        {quedan.length > 0 && <Aviso tone="atencion">{T.yaTenesEstos(quedan.length, entre(quedan.map((x) => x.tuyo!.title)))}</Aviso>}
        {rb > 0 && <p className="small muted">{T.enRekordbox(rb)}</p>}
        {!!plan.pasan && !plan.pasan.root && <p className="warn-inline">{T.sinMusica}</p>}
        {van.length > 0 && <>
          <h4>{T.seReemplazan(van.length)}</h4>
          <div className="box-list">
            {van.slice(0, cambianVe.tope).map((x) => (
              <div key={x.path} className="box-row small bj-elegido">
                <span className="ellipsis"><TemaFicha id={x.fileId} title={`${x.rel} → ${x.newRel}`}><b>{nombre(x)}</b></TemaFicha>{x.motivo && <span className="muted"> · {x.motivo}</span>}</span>
                <span className="muted">{x.tuya && formatoDe(x.tuya)} <Nota grade={x.tuya?.grade ?? null} /> → {x.nueva && formatoDe(x.nueva)} {x.nueva?.grade && <Nota grade={x.nueva.grade} />}</span>
                <Pildora tone={comoDice(x).tono}>{comoDice(x).dice}</Pildora>
              </div>
            ))}
          </div>
          <cambianVe.Mas total={van.length} />
        </>}
        {pasan.length > 0 && <>
          <h4>{T.pasan(pasan.length)}</h4>
          <div className="box-list">
            {pasan.slice(0, pasanVe.tope).map((x) => <div key={x.path} className="box-row small bj-cambio"><span className="ellipsis"><b>{x.title || x.name}</b><span className="muted"><AlLado x={x.tuyo} /></span></span><span className="muted ellipsis" title={x.rel}>→ {x.rel}</span></div>)}
          </div>
          <pasanVe.Mas total={pasan.length} />
        </>}
        {no.length > 0 && <>
          <h4>{T.noSePueden(no.length)}</h4>
          <div className="box-list">{no.slice(0, noVe.tope).map((x) => <div key={x.path} className="box-row small bj-cambio"><b className="ellipsis">{nombre(x)}</b><span className="muted">{x.noVa}</span></div>)}</div>
          <noVe.Mas total={no.length} />
        </>}
        <div className="modal-pie">
          <ConfirmarBoton disabled={busy || !(van.length + pasan.length)} onSi={aplicar} deshacer="historial" pregunta={T.pregunta(pasan.length, van.length, peores.length)}>{busy ? T.aplicando : T.boton(pasan.length, van.length)}</ConfirmarBoton>
          <Boton variant="ghost" disabled={busy} onClick={onClose}>{T.cerrar}</Boton>
        </div>
      </>)}
    </Ventana>
  )
}
