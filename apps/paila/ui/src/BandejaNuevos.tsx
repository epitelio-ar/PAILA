// Bandeja, las dos primeras partes: «Nuevos» (los discos, un renglón cada uno, y los sueltos; vienen tildados y el botón dice cuántos van) y
// «Mejores que los tuyos» (tildadas las que se cambian; la lista es la misma que en Sonido, CopiasMejores.tsx).
import type { InboxResult, MejoresLlegadas } from '@paila/shared/types'
import { notaNueva, tuyoAlLado } from '@paila/shared/llegadas'
import { Boton, Nota } from '@paila/diseno'
import type { DiscoNuevo, PartesBandeja } from './bandejaDiscos'
import { deQuien, tituloDisco } from './bandejaDiscos'
import { AlLado, Avisos, Caja, MenuFila, Play, Renglon, Tilde, formatoDe, nombreLlegado, type Acciones } from './BandejaFilas'
import { T as TM } from './CopiasMejores'
import type { Escucha } from './escuchaBandeja'
import { Icon } from './icons'
import { useTope } from './ListaLarga'
import MenuMas from './MenuMas'
import { T } from './Inbox.textos'

const TRAMO = 100

export function Nuevos({ p, e, a, fuera, onFuera, onAbrir }: {
  p: PartesBandeja; e: Escucha; a: Acciones
  /** Los que no van: los que destildaste y los que ya tenés con el mismo nombre. Lo que llega después viene tildado. */
  fuera: Set<string>; onFuera: (paths: string[], sacar: boolean) => void; onAbrir: (d: DiscoNuevo) => void
}) {
  const { tope, Mas } = useTope(TRAMO)
  const todos = [...p.discos.flatMap((d) => d.nuevos), ...p.sueltos]
  if (!todos.length) return null
  const van = todos.filter((r) => !fuera.has(r.path)), discos = p.discos.slice(0, tope), sueltos = p.sueltos.slice(0, Math.max(0, tope - discos.length))
  const vistos = new Set([...discos.flatMap((d) => d.nuevos), ...sueltos].map((r) => r.path))
  return (
    <Caja titulo={T.secNuevos} cuantos={todos.length}
      nota={todos.length > 1 && <button className="link" onClick={() => onFuera(todos.map((r) => r.path), van.length > 0)}>{van.length ? T.destildarTodos : T.tildarTodos}</button>}
      accion={<Boton disabled={!van.length} title={T.pasarTip} onClick={() => a.pasar(van.map((r) => r.path))}>{T.pasar(van.length)}</Boton>}>
      {discos.map((d) => <Disco key={d.carpeta} d={d} e={e} fuera={fuera} onFuera={onFuera} onAbrir={() => onAbrir(d)} onCarpeta={() => a.carpeta(d.temas[0].path)} />)}
      {sueltos.map((r) => (
        <div key={r.path} className="bj-fila">
          <Tilde si={!fuera.has(r.path)} nombre={T.elegir(nombreLlegado(r).title)} onTocar={() => onFuera([r.path], !fuera.has(r.path))} />
          <Play e={e} path={r.path} nombre={nombreLlegado(r).title} />
          <Renglon r={r} mas={<> · {formatoDe(r)}{r.decision === 'falta' && ` · ${T.teFaltaba}`}<AlLado x={tuyoAlLado(r)} /></>} />
          <MenuFila r={r} a={a} sin={{ pasar: true }} />
        </div>
      ))}
      <Mas total={p.discos.length + p.sueltos.length} tildados={van.filter((r) => !vistos.has(r.path)).length} />
    </Caja>
  )
}

/** Un disco: sus temas nuevos juntos, y se abre para elegir tema por tema (BandejaDisco.tsx). */
function Disco({ d, e, fuera, onFuera, onAbrir, onCarpeta }: { d: DiscoNuevo; e: Escucha; fuera: Set<string>; onFuera: (paths: string[], sacar: boolean) => void; onAbrir: () => void; onCarpeta: () => void }) {
  const paths = d.nuevos.map((r) => r.path), van = paths.filter((p) => !fuera.has(p)).length, titulo = tituloDisco(d), artista = deQuien(d.temas)
  const sonando = paths.find((p) => p === e.suena?.path)
  return (
    <div className="bj-fila bj-disco">
      <Tilde si={van === paths.length} algunos={van > 0 && van < paths.length} nombre={T.elegir(titulo)} onTocar={() => onFuera(paths, van > 0)} />
      <button type="button" className={`bj-play${sonando ? ' on' : ''}`} aria-pressed={!!sonando} title={sonando ? T.parar : T.escuchar(titulo)} aria-label={sonando ? T.parar : T.escuchar(titulo)} onClick={() => e.tocarSeguido(paths)}><Icon name={sonando ? 'pause' : 'play'} size={15} /></button>
      <span className="bj-nombre ellipsis" title={d.carpeta}>
        <Icon name="disc" size={15} className="ic-inline" /> <button type="button" className="bj-abrir" data-carpeta={d.carpeta} onClick={onAbrir}>{titulo}</button>
        <span className="muted">{artista && <> · {artista}</>} · {T.discoTemas(d.nuevos.length, d.temas.length)}{d.porRevisar > 0 && <> · {T.discoComparando(d.porRevisar)}</>}</span>
      </span>
      <Boton size="sm" variant="ghost" title={T.verTemasTip} onClick={onAbrir}>{T.verTemas}</Boton>
      <span className="bj-menu"><MenuMas tip={T.masDe(titulo)}>{(cerrar) => <button type="button" onClick={() => { cerrar(); onCarpeta() }}>{T.mostrar}</button>}</MenuMas></span>
    </div>
  )
}

/** Una fila por tema tuyo: si llegaron dos archivos para el mismo, va el mejor (el que propone PAILA). */
export function Mejores({ rs, m, e, a, onTildar, onCambiar }: { rs: InboxResult[]; m: MejoresLlegadas | null; e: Escucha; a: Acciones; onTildar: (ids: number[], on: boolean) => void; onCambiar: (ids: number[]) => void }) {
  const { tope, Mas } = useTope(TRAMO)
  if (!rs.length) return null
  const propuesta = new Map(m?.mejores.map((x) => [x.fileId!, x])), porTema = new Map<number, InboxResult>()
  for (const r of rs) if (!porTema.has(r.match!.fileId) || propuesta.get(r.match!.fileId)?.path === r.path) porTema.set(r.match!.fileId, r)
  const filas = [...porTema.values()], va = (r: InboxResult) => propuesta.get(r.match!.fileId)?.decision === 'reemplazar', van = filas.filter(va)
  return (
    <Caja titulo={T.secMejores} cuantos={filas.length} nota={rs.length > filas.length ? T.deArchivos(rs.length) : undefined}
      accion={<Boton disabled={!van.length} title={TM.botonTip} onClick={() => onCambiar(van.map((r) => r.match!.fileId))}>{TM.boton(van.length)}</Boton>}>
      {filas.slice(0, tope).map((r) => {
        const t = nombreLlegado(r), x = propuesta.get(r.match!.fileId)
        return (
          <div key={r.path} className="bj-fila">
            <Tilde si={va(r)} nombre={T.cambiarEsta(t.title)} onTocar={() => onTildar([r.match!.fileId], !va(r))} />
            <Play e={e} path={r.path} tuyo={r.match!.fileId} nombre={t.title} />
            <span className="bj-dos"><Renglon r={r} /><span className={`small ellipsis ${x?.fallo ? 'bj-fallo' : 'muted'}`} title={x?.frase}>{x?.fallo && <><Icon name="alert" size={12} className="ic-inline" /> {T.noSePudo} </>}{x?.frase}<Avisos r={r} /></span></span>
            <span className="bj-dato muted">{formatoDe(r.match!)} <Nota grade={r.match!.grade} /> <span className="bj-hacia">→ <b>{formatoDe(r)}</b> <Nota grade={notaNueva(r)} /></span></span>
            <Boton size="sm" variant="ghost" title={T.cambiarlaTip} onClick={() => a.comparar(r.match!.fileId, r.path)}>{T.cambiarla}</Boton>
            <MenuFila r={r} a={a} sin={{ comparar: true, ocultar: true }} />
          </div>
        )
      })}
      <Mas total={filas.length} tildados={filas.slice(tope).filter(va).length} />
    </Caja>
  )
}
