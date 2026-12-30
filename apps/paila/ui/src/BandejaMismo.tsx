// Bandeja, «¿Es el mismo tema?»: lo que se parece a uno tuyo y PAILA no puede decidir. Se escuchan las dos (Tuya/Nueva es para escuchar, no
// para elegir) y se cambia o se guardan las dos. La misma fila sirve para lo que soltaste en la ventana, que no está en la carpeta.
import { useState } from 'react'
import type { InboxItem, InboxResult } from '@paila/shared/types'
import { notaNueva } from '@paila/shared/llegadas'
import { alDobleClic, Boton, Nota, Pildora } from '@paila/diseno'
import { Avisos, Caja, MenuFila, Play, TuyaNueva, formatoDe, globito, nombreLlegado, nombreTuyo, type Acciones } from './BandejaFilas'
import type { Escucha, Lado } from './escuchaBandeja'
import { TemaFicha } from './ficha'
import { useTope } from './ListaLarga'
import { T } from './Inbox.textos'

const CLASE: Record<string, string> = { mismo: T.kMismo, version: T.kVersion, dudoso: T.kDudoso, probable: T.kProbable }
const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export function Mismo({ rs, e, a }: { rs: InboxResult[]; e: Escucha; a: Acciones }) {
  const { tope, Mas } = useTope(100)
  if (!rs.length) return null
  return (
    <Caja titulo={T.secMismo} cuantos={rs.length} nota={T.secMismoTip}>
      {rs.slice(0, tope).map((r) => <Par key={r.path} r={r} e={e} a={a} />)}
      <Mas total={rs.length} />
    </Caja>
  )
}

export function Soltados({ xs, e, a }: { xs: InboxItem[]; e: Escucha; a: Acciones }) {
  const { tope, Mas } = useTope(100)
  if (!xs.length) return null
  return <Caja titulo={T.secSoltados} cuantos={xs.length}>{xs.slice(0, tope).map((r) => <Par key={r.path} r={r} e={e} a={a} />)}<Mas total={xs.length} /></Caja>
}

function Par({ r, e, a }: { r: InboxResult | InboxItem; e: Escucha; a: Acciones }) {
  const [lado, setLado] = useState<Lado>('nueva')
  const m = r.match, d = nombreLlegado(r), suelto = !('decision' in r), nota = 'decision' in r ? notaNueva(r) : null
  const oir = { path: r.path, tuyo: m?.fileId }, comparar = m ? () => a.comparar(m.fileId, r.path) : undefined
  const parece = 'looksBetter' in r ? r.looksBetter : null, porque = 'why' in r ? r.why : r.note ?? T.sinParecido
  return (
    <div className="bj-fila bj-par" {...alDobleClic(comparar)} title={comparar ? T.dobleClicTip : undefined}>
      <Play e={e} path={r.path} tuyo={m?.fileId} lado={lado} nombre={d.title} />
      <span className="bj-dos">
        <b className="ellipsis" title={globito(r)}>{d.title}</b>
        <span className="muted small ellipsis">
          {[d.artist, m && 'kind' in m ? CLASE[m.kind] : ''].filter(Boolean).join(' · ')}
          {m && !igual(nombreTuyo(m), d.title) && <> · {T.elTuyo} <TemaFicha id={m.fileId} title={m.rel}>{nombreTuyo(m)}</TemaFicha></>}
          {!m && porque}
          <Avisos r={r} />
          {parece != null && <Pildora tone={parece ? 'ok' : 'atencion'}>{parece ? T.parecerMejora : T.noMejor}</Pildora>}
        </span>
      </span>
      {m && <span className="bj-dato muted" title={porque}>{formatoDe(m)} <Nota grade={m.grade} /> <span className="bj-hacia">→ <b>{formatoDe(r)}</b> {nota && <Nota grade={nota} />}</span></span>}
      {m && <TuyaNueva lado={e.suena?.path === r.path ? e.suena.lado : lado} onLado={(l) => { setLado(l); e.alCambiarLado(oir, l) }} />}
      {m && <Boton size="sm" title={T.cambiarlaTip} onClick={comparar}>{T.cambiarla}</Boton>}
      {!suelto && <Boton size="sm" variant="ghost" title={T.guardarLasDosTip} onClick={() => a.pasar([r.path])}>{T.guardarLasDos}</Boton>}
      <MenuFila r={r} a={a} suelto={suelto} sin={{ pasar: true, comparar: true }} />
    </div>
  )
}
