// La ventana de Aplicar, ANTES (AplicarVentana.tsx): qué va a pasar, por tipo; cada cambio con su antes y su después, y dejarlo como
// está; lo que falló la vez anterior y lo que quedó sin tildar, aparte; y abajo, qué se puede deshacer y qué no vuelve. No guarda nada:
// lo que está abierto o preguntado vive en la línea de arriba (ChangesBar.tsx), que también manda a aplicar.
import type { ReactNode } from 'react'
import type { BackupPlan, HistoryEntry, PendingChange } from '@paila/shared/types'
import { contarCambios, tipoDe } from '@paila/shared/aplicar-cuenta'
import { Boton, Rico } from '@paila/diseno'
import { Icon } from './icons'
import { bytes, n } from './format'
import { ConfirmarBoton } from './Confirmar'
import { ChangesFila } from './ChangesFila'
import { RenglonQueAbre } from './AplicarRenglon'
import { vaALaPapelera } from './aplicarOpciones'
import type { comoDeshacer } from './History'
import { T as B } from './ChangesBar.textos'
import { T } from './Aplicar.textos'

/** Qué está abierto en la ventana. `grupo`: la lista desplegada; `cuantas`: hasta qué fila; `preguntar`: qué se pregunta antes de sacar. */
export interface Vista { grupo: string | null; cuantas: number; preguntar: string | null }
export const FILAS = 50, MAS_FILAS = 200
export const VISTA_CERRADA: Vista = { grupo: null, cuantas: FILAS, preguntar: null }

const ETIQUETA: Record<PendingChange['field'], string> = {
  papelera: '', limpieza: B.limpieza, comprimido: B.comprimido, mover: '', reemplazo: '', trim: '', cover: '', folderCover: B.folderCover, replaygain: '', comment: B.comment, serato: B.serato, bpm: B.bpm, key: B.key,
  filename: B.filename, extension: B.extension, title: B.title, artist: B.artist, albumArtist: B.albumArtist, album: B.album, track: B.track, year: B.year, genre: B.genre,
}

export interface AntesProps {
  /** Lo que se aplica (y nada más), lo que falló la vez anterior, lo que quedó sin tildar y lo que Ordenar armó sola. */
  pending: PendingChange[]; malos: PendingChange[]; sinTildar: PendingChange[]; propone: PendingChange[]
  vista: Vista; onVista: (v: Vista) => void
  borrar: boolean; onBorrar: (si: boolean) => void
  respaldo: BackupPlan | null; analyzing: boolean
  /** Por qué el Aplicar que se mandó recién no pudo ni empezar, o se cortó entero. */
  error?: string | null
  onAplicar: () => void; onReintentar: (ps: PendingChange[]) => void; onDescartar: (ps: PendingChange[]) => void; onTildar: (ps: PendingChange[]) => void
  onCerrar: () => void; onOrdenar?: () => void
  /** Deshacer lo último que ya se aplicó, si se puede (acá adentro va detrás de «Orden, respaldo y más»). */
  deshacer: { ultimo: HistoryEntry; como: ReturnType<typeof comoDeshacer>; cuando: string; hacer: () => void } | null
  /** Cómo terminó el Aplicar anterior, si todavía se puede mirar. */
  anterior?: { aplicados: number; pedidos: number; ver: () => void } | null
}

export function AplicarAntes(p: AntesProps) {
  const { pending, malos, sinTildar, propone, vista, onVista } = p, c = contarCambios(pending)
  const abrir = (g: string) => onVista({ ...VISTA_CERRADA, grupo: vista.grupo === g ? null : g })
  const mas = (total: number) => total > vista.cuantas && <button type="button" className="link small" onClick={() => onVista({ ...vista, cuantas: vista.cuantas + MAS_FILAS })}>{T.verMas(Math.min(MAS_FILAS, total - vista.cuantas), total - vista.cuantas)}</button>
  const preguntar = (que: string, pregunta: string, ps: PendingChange[], boton: ReactNode) => vista.preguntar === que ? (
    <span className="ap-pregunta" role="group">{pregunta} <Boton size="sm" onClick={() => { onVista(VISTA_CERRADA); p.onDescartar(ps) }}>{T.siSacar}</Boton> <Boton variant="ghost" size="sm" onClick={() => onVista({ ...vista, preguntar: null })}>{T.no}</Boton></span>
  ) : boton
  // los motivos, juntos: «3 · El archivo ya no está»
  const porQue = [...malos.reduce((m, x) => m.set(x.error!, (m.get(x.error!) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1])
  return (
    <>
      <div className="ap-cuerpo">
        {c.tipos.map(({ tipo, total }) => {
          const abierto = vista.grupo === tipo, filas = abierto ? pending.filter((x) => tipoDe(x.field) === tipo) : []
          return (
            <RenglonQueAbre key={tipo} tipo={tipo} total={total} abierto={abierto} onTocar={() => abrir(tipo)}>
              {/* tema por tema: cada fila se puede dejar como está (una tapa: quedarse con la que tiene), sin tocar las demás */}
              <ul className="cambios">{filas.slice(0, vista.cuantas).map((x) => <ChangesFila key={x.id} p={x} label={ETIQUETA[x.field]} onDejar={() => p.onDescartar([x])} />)}</ul>
              <div className="ap-acciones">{mas(total)}{total > 1 && preguntar(tipo, T.dejarGrupoPreg(total), filas, <button type="button" className="link small push-right" onClick={() => onVista({ ...vista, preguntar: tipo })}>{T.dejarGrupo(total)}</button>)}</div>
            </RenglonQueAbre>
          )
        })}
        {malos.length > 0 && (
          <RenglonQueAbre icono="alert" tono="atencion" nombre={T.noSePudieronAntes} total={malos.length} abierto={vista.grupo === 'malos'} onTocar={() => abrir('malos')}>
            <ul className="ap-motivos">{porQue.slice(0, 8).map(([por, k]) => <li key={por}>{B.motivo(n(k), por)}</li>)}</ul>
            <ul className="cambios">{malos.slice(0, vista.cuantas).map((x) => <ChangesFila key={x.id} p={x} label={ETIQUETA[x.field]} onDejar={() => p.onDescartar([x])} />)}</ul>
            <div className="ap-acciones">{mas(malos.length)}
              <span className="push-right ap-botones"><Boton variant="ghost" size="sm" onClick={() => p.onReintentar(malos)} title={B.probarTip}>{T.probar}</Boton>
                <Boton variant="ghost" size="sm" onClick={() => p.onDescartar(malos)} title={B.sacarlosTip}>{T.sacarlos}</Boton></span></div>
          </RenglonQueAbre>
        )}
        {/* los restos de las carpetas viejas que no son seguro basura: se ven aparte, sin tildar, y Aplicar no los incluye (revisión del 13/12, M2) */}
        {sinTildar.length > 0 && (
          <RenglonQueAbre icono="list" tono="quieto" nombre={T.sinTildarNombre} total={sinTildar.length} abierto={vista.grupo === 'sinTildar'} onTocar={() => abrir('sinTildar')}>
            <p className="ap-nota"><Rico texto={B.sinTildar(sinTildar.length)} /> {B.sinTildarTip}</p>
            <ul className="ap-sueltos">{sinTildar.slice(0, vista.cuantas).map((x) => (
              <li key={x.id}><label><input type="checkbox" checked={false} onChange={() => p.onTildar([x])} /> <span title={x.rel}>{x.rel}</span> <span className="muted">{x.after}</span></label></li>
            ))}</ul>
            <div className="ap-acciones">{mas(sinTildar.length)}
              <span className="push-right ap-botones"><Boton variant="ghost" size="sm" onClick={() => p.onTildar(sinTildar)} title={B.tildarlosTip}>{B.tildarlos}</Boton>
                <Boton variant="ghost" size="sm" onClick={() => p.onDescartar(sinTildar)} title={B.dejarlosTip}>{B.dejarlos}</Boton></span></div>
          </RenglonQueAbre>
        )}
        {propone.length > 0 && <p className="ap-nota ap-propone"><Rico texto={B.proponeMas(propone.length)} />{p.onOrdenar && <> <button type="button" className="link small" onClick={p.onOrdenar}>{B.revisarEnOrdenar}</button></>}</p>}
      </div>
      {p.error && <div className="warn-inline ap-error" role="alert"><b>{T.noSePudo}</b> {p.error.replace(/\.$/, '')}. {pending.length > 0 && T.loQueSigue}</div>}
      {pending.length > 0 && <Pie {...p} total={c.cambios} preguntar={preguntar} />}
    </>
  )
}

/** Abajo, siempre a la vista: qué vuelve y qué no, la zona roja, el botón y lo que casi nunca hace falta. */
function Pie({ pending, vista, onVista, borrar, onBorrar, respaldo: bk, analyzing, onAplicar, onCerrar, deshacer, anterior, total, preguntar }: AntesProps & { total: number; preguntar: (que: string, pregunta: string, ps: PendingChange[], boton: ReactNode) => ReactNode }) {
  const van = pending.filter(vaALaPapelera), k = van.length, si = borrar && k > 0
  const peso = van.every((x) => x.bytes != null) ? bytes(van.reduce((a, x) => a + x.bytes!, 0)) : null
  const sinCopia = van.filter((x) => x.field === 'papelera' && x.sinOtraCopia).length // con «Borrar para siempre» no vuelven más (E154)
  return (
    <div className="ap-pie">
      <div className="ap-vuelve" role="status"><Icon name="history" size={18} /><span>{!si ? T.sePueden(total) : <>{total > k && `${T.sePuedenOtros(total - k)} `}<b className="danger-text">{T.noVuelven(k)}</b></>}</span></div>
      {bk && (bk.problem || bk.warning) && <div className="warn-inline small">{bk.problem ?? bk.warning}</div>}
      {k > 0 && (
        <label className={`ap-zona-roja${si ? ' on' : ''}`}>
          <input type="checkbox" name="borrar-para-siempre" checked={si} onChange={(e) => onBorrar(e.target.checked)} />
          <span><b>{T.borrar(k)}</b><span>{si ? T.borrarSi(k, peso) : T.borrarNo}{si && sinCopia > 0 && <> <b>{T.borrarSinCopia(sinCopia)}</b></>}</span></span>
        </label>
      )}
      <div className="ap-botones">
        <Boton variant={si ? 'danger' : 'aplicar'} size="lg" onClick={onAplicar} title={si ? B.aplicarBorraTip : B.aplicarTip}>{si ? T.aplicarYBorrar(total, k) : T.aplicar(total)}</Boton>
        <button type="button" className="link" onClick={onCerrar}>{T.todaviaNo}</button>
        {vista.preguntar !== 'todo' && <button type="button" className="link push-right" title={T.sacarTip} onClick={() => onVista({ ...vista, preguntar: 'todo' })}>{T.sacar}</button>}
      </div>
      {preguntar('todo', T.sacarPreg(total), pending, null)}
      <details className="ap-mas">
        <summary>{T.mas}</summary>
        <p>{B.orden} {T.comoSeEscribe}{analyzing && ` ${B.pausa}`}</p>
        {bk && !bk.problem && bk.files > 0 && <p>{B.respaldo(bk.files, bytes(bk.bytes), bk.dirs.join(', '))}</p>}
        {anterior && <p><button type="button" className="link" onClick={anterior.ver}>{T.ultimoAplicar(anterior.aplicados, anterior.pedidos)}</button></p>}
        {deshacer && <p title={deshacer.ultimo.summary}><ConfirmarBoton variant="ghost" size="sm" onSi={deshacer.hacer} deshacer={deshacer.como.deshacer} noVuelven={deshacer.como.noVuelven} si={deshacer.como.si} pregunta={deshacer.como.pregunta} aviso={<span className="small">{deshacer.ultimo.summary}. {deshacer.como.aviso}</span>}>{T.deshacerUltimo(deshacer.cuando)}</ConfirmarBoton></p>}
      </details>
    </div>
  )
}
