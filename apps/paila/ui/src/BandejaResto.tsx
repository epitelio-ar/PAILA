// Bandeja, lo de abajo: lo que ya tenés igual o mejor (un renglón plegado, con «Sacarlos de acá…»), lo que no se pudo leer, lo que todavía se
// compara y el pie con la carpeta que PAILA mira.
import { useState, type ReactNode } from 'react'
import type { InboxResult, InboxWatchState } from '@paila/shared/types'
import { Boton, Info, Rico } from '@paila/diseno'
import { fechaHora } from '@paila/shared/idioma'
import { nombreDe } from './bandejaDiscos'
import { Avisos, Caja, LasDos, MenuFila, Play, Renglon, globito, nombreLlegado, type Acciones } from './BandejaFilas'
import type { Escucha } from './escuchaBandeja'
import { Icon } from './icons'
import { useTope } from './ListaLarga'
import { T } from './Inbox.textos'

/** Un renglón que dice cuántos son y se abre: lo que no espera ninguna decisión tuya. */
function Plegada({ texto, accion, rs, fila }: { texto: string; accion?: ReactNode; rs: InboxResult[]; fila: (r: InboxResult) => ReactNode }) {
  const [abierto, setAbierto] = useState(false), { tope, Mas } = useTope(100)
  if (!rs.length) return null
  return (
    <section className={`bj-caja bj-plegada${abierto ? ' abierta' : ''}`}>
      <div className="bj-cabeza">
        <button type="button" className="bj-plegar" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}><Icon name="chevron" size={14} className={abierto ? 'baja' : ''} /> {texto}</button>
        {accion && <span className="bj-accion">{accion}</span>}
      </div>
      {abierto && rs.slice(0, tope).map(fila)}
      {abierto && <Mas total={rs.length} />}
    </section>
  )
}

export function YaEstan({ rs, e, a, onSacar }: { rs: InboxResult[]; e: Escucha; a: Acciones; onSacar: () => void }) {
  return (
    <Plegada texto={T.yaEstan(rs.length)} rs={rs} accion={<Boton size="sm" variant="ghost" title={T.sacarlosTip} onClick={onSacar}>{T.sacarlos(rs.length)}</Boton>}
      fila={(r) => (
        <div key={r.path} className="bj-fila">
          <Play e={e} path={r.path} tuyo={r.match?.fileId} nombre={nombreLlegado(r).title} />
          <Renglon r={r} mas={<Avisos r={r} />} />
          <LasDos r={r} />
          <MenuFila r={r} a={a} />
        </div>
      )} />
  )
}

/** El motivo, sin la ruta entera adelante (está en el cartelito del nombre). */
const corto = (r: InboxResult) => (r.size === 0 ? T.estaVacio : r.why.replace(`${r.path}: `, ''))

export function Errores({ rs, a }: { rs: InboxResult[]; a: Acciones }) {
  return (
    <Plegada texto={T.errores(rs.length)} rs={rs}
      fila={(r) => (
        <div key={r.path} className="bj-fila">
          <span className="bj-dos"><b className="ellipsis" title={globito(r)}>{r.name}</b><span className="muted small ellipsis" title={r.why}>{corto(r)}</span></span>
          <Boton size="sm" variant="ghost" onClick={() => a.revisar(r.path)}>{T.probarDeNuevo}</Boton>
          <MenuFila r={r} a={a} sin={{ comparar: true }} />
        </div>
      )} />
  )
}

export function Comparando({ paths, hayArriba }: { paths: string[]; hayArriba: boolean }) {
  if (!paths.length) return null
  return (
    <Caja titulo={T.secComparando} cuantos={paths.length} nota={hayArriba ? T.comparandoNota : undefined}>
      <ul className="bj-comparando muted small">
        {paths.slice(0, 5).map((p) => <li key={p} className="ellipsis" title={p}>{nombreDe(p)}</li>)}
        {paths.length > 5 && <li>{T.yMas(paths.length - 5)}</li>}
      </ul>
    </Caja>
  )
}

/** Qué carpeta mira PAILA, cambiarla y revisarla ya. */
export function Pie({ st, onCambiar, onRevisar }: { st: InboxWatchState; onCambiar: () => void; onRevisar: () => void }) {
  if (!st.folder) return <p className="bj-pie muted">{T.sinCarpeta} · <button className="link" onClick={onCambiar}>{T.elegirCarpeta}</button></p>
  const espera = st.queue - (st.current ? 1 : 0), hora = st.lastFullScan ? fechaHora(st.lastFullScan, { hour: '2-digit', minute: '2-digit' }) : ''
  return (
    <p className="bj-pie muted">
      <Rico texto={st.watching ? T.mira : T.sinVigilar} partes={{ carpeta: <b title={st.folder}>{nombreDe(st.folder)}</b> }} /><Info tip={T.pieTip(st.folder, hora)} />
      {' · '}<button className="link" onClick={onCambiar}>{T.cambiar}</button>
      {' · '}<button className="link" onClick={onRevisar}>{T.revisarAhora}</button>
      {st.current && <> · {T.revisando(st.current)}</>}{espera > 0 && <> · {T.enEspera(espera)}</>}
    </p>
  )
}
