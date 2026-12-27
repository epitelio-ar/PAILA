// La ventana de Aplicar, MIENTRAS aplica y AL TERMINAR (AplicarVentana.tsx): los mismos renglones de antes, que se van tildando. Todo lo
// que dice sale del motor (shared/aplicar-cuenta.ts: `AvanceAplicar` y su `ReciboAplicar`): acá no se cuenta ni se estima ningún cambio.
import type { MouseEvent } from 'react'
import type { HistoryEntry, JobState } from '@paila/shared/types'
import type { AvanceTipo, NoAplicados, ReciboAplicar } from '@paila/shared/aplicar-cuenta'
import { Boton } from '@paila/diseno'
import { Icon } from './icons'
import { bytes } from './format'
import { ConfirmarBoton } from './Confirmar'
import { RenglonQueVa } from './AplicarRenglon'
import type { comoDeshacer } from './History'
import { T as B } from './ChangesBar.textos'
import { QUE_PASO, T } from './Aplicar.textos'

export function AplicarDurante({ tipos, job, borrar, onCancelar }: { tipos: AvanceTipo[]; job: JobState | null; borrar: boolean; onCancelar: () => void }) {
  return (
    <>
      <div className="ap-cuerpo">{tipos.map((t) => <RenglonQueVa key={t.tipo} {...t} termino={false} />)}</div>
      <div className="ap-pie">
        <div className="ap-botones">
          {/* a la derecha: a la izquierda recién estaba «Aplicar», y el segundo toque de un doble clic caía acá y cancelaba (E208, ronda 2) */}
          <span className="muted ap-frase">{!job?.cancelling && `${T.siCancelas}${borrar ? ` ${T.siCancelasBorrar}` : ''}`}</span>
          <Boton variant="ghost" className="push-right" disabled={!job?.running || job.cancelling} onClick={onCancelar}>{T.cancelar}</Boton>
        </div>
        <p className="muted small">{T.cerrarSigue}</p>
      </div>
    </>
  )
}

/**
 * Lo que no se hizo y por qué: nunca escondido. Con muchos nombres, tres y «Ver los N». Los números de un renglón cierran entre sí: si los
 * cambios son más que los temas, dice en cuántos temas; y «y N más» cuenta todos, también los que no viajaron (viajan hasta 200 nombres).
 */
function NoSeHizo({ x, abierto, onAbrir }: { x: NoAplicados; abierto: boolean; onAbrir: () => void }) {
  const nombres = x.rels.map((r) => r.split(/[\\/]/).pop() || r), vista = abierto ? nombres : nombres.slice(0, 3)
  if (x.resultado === 'aplicados') return null
  return (
    <li><b>{QUE_PASO[x.resultado](x.cuantos)}</b>{x.motivo && ` ${x.motivo}.`}
      {x.resultado !== 'sinTocar' && <span className="ap-nombres"> {x.temas < x.cuantos && `${T.enCuantos(x.temas)} `}{vista.join(', ')}{x.temas > vista.length && ` ${T.yMas(x.temas - vista.length)}`}.
        {nombres.length > vista.length && <> <button type="button" className="link small" onClick={onAbrir}>{x.temas > nombres.length ? T.verPrimeros(nombres.length) : T.verLos(nombres.length)}</button></>}</span>}
    </li>
  )
}

/** El segundo clic de un doble clic no aprieta nada: venía de «Aplicar» o de «Cancelar». Con el teclado `detail` es 0, y pasa. */
const soloElPrimerToque = (e: MouseEvent) => { if (e.detail > 1) e.stopPropagation() }

export function AplicarListo({ r, abierto, onAbrir, reintentables, onReintentar, onCerrar, deshacer, ocupado }: {
  r: ReciboAplicar; abierto: string | null; onAbrir: (g: string) => void
  /** De esos números, los que siguen en la lista con su falla: los que tiene sentido probar de nuevo. */
  reintentables: (ids: number[]) => number[]; onReintentar: (ids: number[]) => void; onCerrar: () => void; ocupado: boolean
  /** `mirando`: todavía no se releyó el Historial, no se sabe si se puede: el botón está, apagado. Sin nada para deshacer, null. */
  deshacer: { ultimo: HistoryEntry; como: ReturnType<typeof comoDeshacer>; hacer: () => void } | 'mirando' | null
}) {
  const dice = r.borrado?.deleted ? T.deshacerDemas : T.deshacerLos(r.aplicados)
  return (
    <>
      <div className="ap-cuerpo">
        {r.tipos.map((t) => {
          const van = reintentables(t.no.filter((x) => x.resultado === 'fallaron').flatMap((x) => x.ids))
          return (
            <RenglonQueVa key={t.tipo} tipo={t.tipo} hechos={t.hechos} no={t.total - t.hechos} total={t.total} termino>
              {t.no.length > 0 && <div className="ap-falla">
                <ul>{t.no.map((x, i) => <NoSeHizo key={i} x={x} abierto={abierto === `${t.tipo}:${i}`} onAbrir={() => onAbrir(`${t.tipo}:${i}`)} />)}</ul>
                {van.length > 0 && <Boton variant="ghost" size="sm" disabled={ocupado} onClick={() => onReintentar(van)} title={B.probarTip}>{T.probar}</Boton>}
              </div>}
            </RenglonQueVa>
          )
        })}
      </div>
      <div className="ap-pie">
        {r.borrado && r.borrado.deleted > 0 && <div className="ap-vuelve danger-text"><Icon name="trash" size={18} />{B.borrados(r.borrado.deleted, bytes(r.borrado.bytes))}</div>}
        {!!r.sinPoderBorrar?.length && <div className="warn-inline">{T.sinPoderBorrar(r.sinPoderBorrar.length)} {[...new Set(r.sinPoderBorrar.map((f) => f.error))].slice(0, 3).join(' ')}</div>}
        {!!r.sinBorrar && <div className="ap-vuelve"><Icon name="trash" size={18} />{B.sinBorrar(r.sinBorrar)}</div>}
        {!!r.quedan && <p className="ap-nota">{T.quedan(r.quedan)}</p>}
        {/* un renglón: «Cerrar» siempre en la punta, y «Deshacer» a su lado, apagado mientras no se sepa si se puede: nada se corre. Quedan donde
            recién estaba «Cancelar»: por eso el pie atiende solo el primer toque */}
        <div className="ap-botones" onClickCapture={soloElPrimerToque}>
          <span className="muted ap-frase">{r.tanda != null && T.enHistorial}</span>
          {deshacer === 'mirando' ? <Boton variant="ghost" disabled>{dice}</Boton>
            : deshacer && <ConfirmarBoton variant="ghost" onSi={deshacer.hacer} deshacer={deshacer.como.deshacer} noVuelven={deshacer.como.noVuelven} si={deshacer.como.si} pregunta={deshacer.como.pregunta} aviso={<span className="small">{deshacer.como.aviso}</span>}>{dice}</ConfirmarBoton>}
          <Boton size="lg" onClick={onCerrar}>{T.cerrar}</Boton>
        </div>
      </div>
    </>
  )
}
