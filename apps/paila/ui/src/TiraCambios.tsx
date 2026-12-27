// Los cambios por aplicar en la tira de arriba (E208, D240): una sola cosa por vez. Cuántos hay; mientras aplica, cómo va; al terminar,
// cómo terminó; y si no hay nada de eso, lo último que se hizo, con su Deshacer. Lo que no se pudo y lo que quedó sin tildar se dicen
// acá también, con el Deshacer de lo último al lado: son de antes y no lo tapan. No guarda nada ni aplica: el botón abre la ventana (AplicarVentana.tsx) y eso lo maneja ChangesBar.tsx.
import type { ReactNode } from 'react'
import { Rico, type IconName } from '@paila/diseno'
import type { ReciboAplicar } from '@paila/shared/aplicar-cuenta'
import { T as B } from './ChangesBar.textos'
import { T } from './Aplicar.textos'
import { algoMal, resumenDe } from './AplicarVentana'
import { Icon } from './icons'
import { Avance, useColgado } from './Tira'

export interface TiraCambiosProps {
  /** Aplicando: cuántos hechos, de cuántos, y qué parte de la barra va llena. */
  va: { hechos: number; total: number; pct: number; cancelando: boolean } | null
  recibo: ReciboAplicar | null
  cambios: number; temas: number; otros: number; malos: number; sinTildar: number
  /** Ya hay un botón para aplicarlos en la pantalla (el pie de Arreglar): acá no se repite. */
  hayBoton: boolean
  /** «Lo último: …» con su Deshacer, si no hay nada más importante para decir. */
  ultimo: { que: string; cuando: string; onOcultar: () => void } | null
  /** El botón Deshacer de lo último. */
  deshacer: ReactNode
  /** Lo que no terminó bien (un Deshacer a medias, un Aplicar que se cortó): se abre solo. */
  problema: ReactNode
  /** Lo que dice el botón con ese `problema` si no queda nada para deshacer (sin esto, «No terminó bien»). */
  dice?: string
  /** `recibo`: cómo va o cómo terminó. `cambios`: lo que hay para aplicar, con esa lista abierta. */
  onAbrir: (que: 'recibo' | 'cambios', grupo?: string) => void
}

/** Qué se dice y qué se abre: la regla sola, para probarla sin pantalla. */
export function queDice(p: Pick<TiraCambiosProps, 'va' | 'recibo' | 'cambios' | 'temas' | 'otros' | 'malos' | 'sinTildar' | 'hayBoton'>): { icon: IconName; texto: string; tip: string; abre: ['recibo' | 'cambios', string?]; tono?: 'aviso' | 'bien' | 'aplicar'; /** Con qué empieza `texto`: es lo que queda cuando comparte la tira con un trabajo en una ventana angosta. */ corto?: string } | null {
  const { va, recibo, cambios, malos, sinTildar } = p
  if (va) return { icon: 'wrench', texto: va.cancelando ? T.cancelando : T.aplicando(va.hechos, va.total), tip: T.verComoVa, abre: ['recibo'] }
  // con cambios nuevos para aplicar, lo que terminó queda adentro de la ventana y el lugar es de ellos
  if (recibo && !cambios) return { icon: algoMal(recibo) ? 'alert' : recibo.cancelado ? 'info' : 'check', texto: (recibo.cancelado ? T.cancelado : T.listo)(recibo.aplicados, recibo.pedidos), tip: `${resumenDe(recibo)}\n${T.verQuePaso}`, abre: ['recibo'], tono: algoMal(recibo) ? 'aviso' : recibo.cancelado ? undefined : 'bien' }
  if (cambios && !p.hayBoton) return { icon: malos ? 'alert' : 'check', texto: T.para(cambios), corto: T.paraCorto(cambios), tip: [T.enTemas(p.temas, p.otros), malos ? `${T.quedanMal(malos)}.` : '', T.revisar].filter(Boolean).join('\n'), abre: ['cambios'], tono: malos ? 'aviso' : 'aplicar' }
  if (malos) return { icon: 'alert', texto: T.quedanMal(malos), tip: T.verPorQue, abre: ['cambios', 'malos'], tono: 'aviso' }
  if (sinTildar && !cambios) return { icon: 'info', texto: T.sueltos(sinTildar), tip: `${T.quedanSinTildar(sinTildar)}. ${B.sinTildarTip}`, abre: ['cambios', 'sinTildar'] }
  return null
}

export function TiraCambios(p: TiraCambiosProps) {
  const { abierto, setAbierto, caja } = useColgado()
  const d = queDice(p), { va, ultimo, problema } = p
  if (!d && !ultimo && !problema) return null
  const aparte = !!d && d.abre[0] === 'cambios' && !!ultimo // lo de antes que quedó pendiente y, al lado, lo último
  const abre = !!problema || ((!d || aparte) && abierto)
  return (
    <div className={`tira-parte tira-cambios${va ? ' va' : ''}`} ref={caja}>
      {/* siempre el mismo botón (misma clave): al cerrar la ventana, el foco vuelve a él aunque ya diga otra cosa */}
      <button key="abrir" type="button" className={`tira-boton${d?.tono ? ` ${d.tono}` : ''}`} title={d ? d.tip : T.ultimoTip} aria-haspopup="dialog" aria-expanded={d ? undefined : abre}
        onClick={() => (d ? p.onAbrir(...d.abre) : setAbierto(!abierto))}>
        <Icon name={d?.icon ?? 'undo'} size={16} />
        <span className="tira-que" {...(va ? { role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': va.pct, 'aria-label': T.aplicando(va.hechos, va.total) } : {})}>{d?.corto ? <>{d.corto}<span className="tira-resto">{d.texto.slice(d.corto.length)}</span></> : d ? d.texto : ultimo ? T.deshacerCorto : p.dice ?? T.noTermino}</span>
        {va && <Avance pct={va.pct} />}
      </button>
      {aparte && <button key="deshacer" type="button" className="tira-boton tira-deshacer" title={T.ultimoTip} aria-label={T.deshacerCorto} aria-haspopup="dialog" aria-expanded={abre} onClick={() => setAbierto(!abierto)}><Icon name="undo" size={16} /><span className="tira-que">{T.deshacerCorto}</span></button>}
      {abre && (
        <div className="tira-detalle" role="dialog" aria-label={T.ultimoTip}>
          {problema && <section>{problema}</section>}
          {(!d || aparte) && ultimo && <section>
            <p><Rico texto={B.ultimo(ultimo.que)} /> <span className="muted small">{ultimo.cuando}</span></p>
            <div className="tira-fila">{p.deshacer}<button type="button" className="link small" onClick={() => { setAbierto(false); ultimo.onOcultar() }} title={T.ocultarTip}>{T.ocultar}</button></div>
          </section>}
        </div>
      )}
    </div>
  )
}
