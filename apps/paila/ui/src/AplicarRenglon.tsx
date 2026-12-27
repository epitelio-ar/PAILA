// El renglón de un tipo de cambio en la ventana de Aplicar: el mismo antes (cuántos van), mientras (cuántos lleva) y al terminar (cuántos
// se hicieron). Antes de aplicar es un botón que abre su lista; después, un renglón quieto. Lo usan AplicarAntes.tsx y AplicarRecibo.tsx.
import type { ReactNode } from 'react'
import { Barra } from '@paila/diseno'
import type { TipoAplicar } from '@paila/shared/aplicar-cuenta'
import { Icon, type IconName } from './icons'
import { n } from './format'
import { T, TIPO } from './Aplicar.textos'

const ICONO: Record<TipoAplicar, IconName> = { papelera: 'trash', datos: 'note', volumen: 'speaker', recortes: 'scissors', dj: 'activity', mover: 'folder', tapas: 'layers', reemplazos: 'sparkle', otros: 'list' }

/** Antes de aplicar: abre y cierra la lista de ese tipo. `icono` y `nombre`, para los que van aparte (lo que falló, lo sin tildar). */
export function RenglonQueAbre({ tipo, icono, nombre, total, abierto, onTocar, tono, children }: {
  tipo?: TipoAplicar; icono?: IconName; nombre?: string; total: number; abierto: boolean; onTocar: () => void; tono?: 'atencion' | 'quieto'; children: ReactNode
}) {
  return (
    <section className={`ap-grupo${tono ? ` ${tono}` : ''}`}>
      <button type="button" className="ap-renglon" aria-expanded={abierto} onClick={onTocar}>
        <Icon name={icono ?? ICONO[tipo ?? 'otros']} size={18} /><span className="ap-nombre">{nombre ?? TIPO[tipo ?? 'otros']}</span>
        <span className="ap-n">{n(total)}</span><Icon name="chevron" size={14} className={`ap-flecha${abierto ? ' abierta' : ''}`} />
      </button>
      {abierto && <div className="ap-detalle">{children}</div>}
    </section>
  )
}

/** Mientras aplica y al terminar. `termino`: ya no va a avanzar más. */
export function RenglonQueVa({ tipo, hechos, no, total, termino, children }: { tipo: TipoAplicar; hechos: number; no: number; total: number; termino: boolean; children?: ReactNode }) {
  const listo = hechos === total, va = !termino && hechos + no > 0 && hechos + no < total
  return (
    <section className={`ap-grupo${listo ? ' hecho' : (no > 0 || termino) ? ' atencion' : va ? '' : ' espera'}`}>
      <div className="ap-renglon">
        <Icon name={listo ? 'check' : no > 0 || termino ? 'alert' : ICONO[tipo]} size={18} /><span className="ap-nombre">{TIPO[tipo]}</span>
        {va && <span className="ap-mini" aria-hidden="true"><Barra value={((hechos + no) * 100) / total} /></span>}
        {!termino && no > 0 && <span className="ap-no">{T.noVan(no)}</span>}
        <span className="ap-n">{T.va(hechos, total)}</span>
      </div>
      {children}
    </section>
  )
}
