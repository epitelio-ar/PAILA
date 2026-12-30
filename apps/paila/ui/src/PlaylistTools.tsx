// Ventanas de una playlist: mejorar los temas de baja calidad, limpiarla y juntarla con otras.
import { useEffect, useMemo, useState } from 'react'
import type { CleanPreview, MergePreview, ImproveProposal, PlaylistNode } from '@paila/shared/types'
import { n } from './format'
import { Ventana, Aviso, Boton, Info, Nota, Cargando } from '@paila/diseno'
import { T } from './PlaylistTools.textos'
import { TemaFicha } from './ficha'
import { FalloAlLado } from './Confirmar'

const clean = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')
const base = (rel: string) => rel.split('/').pop() ?? rel

/** "Mejorar esta playlist": cambia cada tema por una versión mejor que ya está en la biblioteca. */
export function ImproveModal({ node, onClose, onDone }: { node: PlaylistNode; onClose: () => void; onDone: () => void }) {
  const [props, setProps] = useState<ImproveProposal[] | null>(null)
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [msg, setMsg] = useState<string | null>(null)
  const [batch, setBatch] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    window.paila.proposeImprovements(node.id).then((p) => { setProps(p); setPicked(new Set(p.map((x) => x.currentId))) }).catch((e) => setMsg(clean(e)))
  }, [node.id])

  const chosen = useMemo(() => (props ?? []).filter((p) => picked.has(p.currentId)), [props, picked])
  const apply = async () => {
    setBusy(true)
    try {
      const r = await window.paila.applyImprovements(chosen.map((p) => ({ playlistId: p.playlistId, currentId: p.currentId, betterId: p.betterId })))
      setMsg(T.mejoradas(r.swaps))
      setBatch(r.batchId); setProps([]); onDone()
    } catch (e) { setMsg(clean(e)) } finally { setBusy(false) }
  }
  const undo = async () => {
    if (batch == null) return
    setBusy(true)
    try { const k = await window.paila.undoImprovements(batch); setMsg(T.mejoradasUndo(k)); setBatch(null); onDone() } catch (e) { setMsg(clean(e)) } finally { setBusy(false) }
  }

  return (
    <Ventana onClose={onClose} className="rep-modal">
        <h2>{T.tituloMejorar(node.name)}</h2>
        <p className="muted small">{T.introMejorar}</p>
        {msg && <Aviso>{msg}</Aviso>}
        {!props && !msg && <Cargando>{T.buscandoMejores}</Cargando>}
        {props && props.length === 0 && !msg && <p className="muted">{T.sinMejores}</p>}
        {props && props.length > 0 && (<>
          <div className="actionrow">
            <Boton disabled={busy || !chosen.length} onClick={apply}>{T.cambiarN(chosen.length)}</Boton>
            <span className="muted small">{T.seDeshace}</span>
          </div>
          <div className="box-list" style={{ maxHeight: 380, overflow: 'auto' }}>
            {props.map((p) => (
              <label key={p.currentId} className="box choice">
                <input type="checkbox" checked={picked.has(p.currentId)} onChange={(e) => setPicked((s) => { const t = new Set(s); e.target.checked ? t.add(p.currentId) : t.delete(p.currentId); return t })} />
                <div className="choice-body">
                  <div className="small"><Nota grade={p.current.grade} /> <TemaFicha id={p.current.id} title={p.current.rel}>{base(p.current.rel)}</TemaFicha> <span className="muted">({p.current.ext.toUpperCase()}{p.current.kbps ? ` ${p.current.kbps} kbps` : ''})</span></div>
                  <div className="small">→ <Nota grade={p.better.grade} /> <TemaFicha id={p.better.id} title={p.better.rel}><b>{base(p.better.rel)}</b></TemaFicha> <span className="muted">({p.better.ext.toUpperCase()}{p.better.kbps ? ` ${p.better.kbps} kbps` : ''}) · {p.reason}</span></div>
                  <div className="muted small" title={p.better.rel}>{p.better.rel}</div>
                </div>
              </label>
            ))}
          </div>
        </>)}
        {batch != null && <div className="row"><Boton variant="ghost" disabled={busy} onClick={undo}>{T.deshacerEstos}</Boton></div>}
    </Ventana>
  )
}

const detalle = (i: { ext: string; kbps: number | null }) => `${i.ext.toUpperCase()}${i.kbps ? ` ${i.kbps} kbps` : ''}`

/** "Limpiar esta playlist": muestra antes qué saca (el mismo tema en otra calidad y los desaparecidos hace rato). */
export function CleanModal({ node, onClose, onDone }: { node: PlaylistNode; onClose: () => void; onDone: () => void }) {
  const [prev, setPrev] = useState<CleanPreview | null>(null)
  const [withMissing, setWithMissing] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  // el número de esta limpieza: «Deshacer» deshace esa, no el último cambio de listas (E121)
  const [batch, setBatch] = useState<number | null>(null)
  const [fallo, setFallo] = useState<string | null>(null) // lo que no se pudo al apretar: va al lado del botón, no arriba de la lista
  const [busy, setBusy] = useState(false)
  useEffect(() => { window.paila.previewCleanPlaylist(node.id).then(setPrev).catch((e) => setMsg(clean(e))) }, [node.id])
  const dups = prev ? prev.groups.flatMap((g) => g.drop) : []
  const todo = [...dups, ...(withMissing && prev ? prev.missing : [])]
  const apply = async () => {
    setBusy(true); setFallo(null)
    try {
      const r = await window.paila.cleanPlaylist(node.id, todo.map((t) => t.id))
      setMsg(T.limpiada(r.removed))
      setBatch(r.batchId); setPrev(null); onDone()
    } catch (e) { setFallo(clean(e)) } finally { setBusy(false) }
  }
  const undo = async () => {
    if (batch == null) return
    setBusy(true); setFallo(null)
    try {
      const r = await window.paila.historyUndo('listas', batch)
      setMsg(T.limpiadaUndo(r.done)); setBatch(null); onDone()
    } catch (e) {
      setFallo(clean(e))
      // si ya se había deshecho (desde el Historial), no queda nada para deshacer: el botón se va. Con otra falla queda, para probar de nuevo
      const h = await window.paila.history().catch(() => [])
      if (h.some((x) => x.kind === 'listas' && x.id === batch && x.undone)) setBatch(null)
    } finally { setBusy(false) }
  }
  return (
    <Ventana onClose={onClose} className="rep-modal">
      <h2>{T.tituloLimpiar(node.name)}</h2>
      <p className="muted small">{T.introLimpiar1}<Info tip={T.repetidoTip} />{T.introLimpiar2}<Info tip={T.desaparecidoTip} />{T.introLimpiar3}</p>
      {msg && <Aviso>{msg}</Aviso>}
      {!prev && !msg && <Cargando>{T.buscandoRepetidos}</Cargando>}
      {prev && !dups.length && !prev.missing.length && <p className="muted">{T.nadaLimpiar}</p>}
      {prev && dups.length > 0 && (<>
        <h3 className="small">{T.repetidosTitulo(n(dups.length))}</h3>
        <div className="box-list" style={{ maxHeight: 260, overflow: 'auto' }}>
          {prev.groups.map((g) => (
            <div key={g.keep.id} className="box">
              <div className="small">{T.queda} <Nota grade={g.keep.grade} /> <TemaFicha id={g.keep.id} title={g.keep.rel}><b>{base(g.keep.rel)}</b></TemaFicha> <span className="muted">({detalle(g.keep)})</span></div>
              {g.drop.map((d) => <div key={d.id} className="small muted">{T.seSaca} <Nota grade={d.grade} /> <TemaFicha id={d.id} title={d.rel}>{base(d.rel)}</TemaFicha> ({detalle(d)})</div>)}
            </div>
          ))}
        </div>
      </>)}
      {prev && prev.missing.length > 0 && (<>
        <h3 className="small">{T.desaparecidosTitulo(n(prev.missing.length))}</h3>
        <label className="small row"><input type="checkbox" checked={withMissing} onChange={(e) => setWithMissing(e.target.checked)} /> {T.tambienSacar(prev.missing.length)}</label>
        <div className="muted small" style={{ maxHeight: 120, overflow: 'auto' }}>{prev.missing.map((m) => <div key={m.id} title={m.rel}>{base(m.rel)}</div>)}</div>
      </>)}
      {prev && todo.length > 0 && <div className="actionrow"><FalloAlLado>{fallo}</FalloAlLado><Boton disabled={busy} onClick={apply}>{T.sacarN(todo.length)}</Boton><span className="muted small">{T.seDeshace}</span></div>}
      {!prev && <FalloAlLado>{fallo}</FalloAlLado>}
      {batch != null && <div className="row"><Boton variant="ghost" disabled={busy} onClick={undo}>{T.deshacer}</Boton></div>}
    </Ventana>
  )
}

/** "Fusionar playlists": elegir otras playlists y armar una nueva sin repetidos. */
export function MergeModal({ node, all, onClose, onDone }: { node: PlaylistNode; all: PlaylistNode[]; onClose: () => void; onDone: (newId: number) => void }) {
  const [picked, setPicked] = useState<Set<number>>(new Set([node.id]))
  const [name, setName] = useState(T.nombreFusionada(node.name))
  const [remove, setRemove] = useState(false)
  const [prev, setPrev] = useState<MergePreview | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [done, setDone] = useState<number | null>(null)
  const [fallo, setFallo] = useState<string | null>(null) // al lado del botón, que está abajo de todo
  const [busy, setBusy] = useState(false)
  const ids = useMemo(() => [...picked], [picked])
  const options = all.filter((p) => p.kind !== 'folder')
  useEffect(() => {
    if (ids.length < 2) { setPrev(null); return }
    let vivo = true
    window.paila.previewMergePlaylists(ids).then((p) => { if (vivo) setPrev(p) }).catch((e) => setMsg(clean(e)))
    return () => { vivo = false }
  }, [ids])
  const go = async () => {
    setBusy(true); setFallo(null)
    try { const r = await window.paila.mergePlaylists(ids, name.trim(), remove); setDone(r.id); setMsg(T.fusionada(name.trim(), r.added)); onDone(r.id) } catch (e) { setFallo(clean(e)) } finally { setBusy(false) }
  }
  return (
    <Ventana onClose={onClose} className="rep-modal">
      <h2>{T.tituloFusionar}</h2>
      <p className="muted small">{T.introFusionar1}<Info tip={T.repetidoTip} />{T.introFusionar2}</p>
      {msg && <Aviso>{msg}</Aviso>}
      {done == null && (<>
        <div className="box-list" style={{ maxHeight: 220, overflow: 'auto' }}>
          {options.map((p) => (
            <label key={p.id} className="box choice">
              <input type="checkbox" checked={picked.has(p.id)} onChange={(e) => setPicked((s) => { const t = new Set(s); e.target.checked ? t.add(p.id) : t.delete(p.id); return t })} />
              <div className="choice-body small">{p.name} <span className="muted">· {T.cuentaTemas(p.count)}{p.kind === 'smart' ? T.inteligente : ''}</span></div>
            </label>
          ))}
        </div>
        <label className="small">{T.nombreNueva} <input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="small row"><input type="checkbox" checked={remove} onChange={(e) => setRemove(e.target.checked)} /> {T.sacarOriginales}<Info tip={T.sacarOriginalesTip} /></label>
        {ids.length < 2 && <p className="muted small">{T.alMenosDos}</p>}
        {prev && (
          <Aviso>
            {T.fusionResumen(prev.total, prev.unique)}{prev.sameFile > 0 && T.fusionMasDeUna(prev.sameFile)}{prev.otherQuality > 0 && T.fusionOtraCalidad(prev.otherQuality)}
            {prev.examples.map((e) => <div key={e.drop.id} className="small muted">{T.fusionEjemplo(base(e.drop.rel), detalle(e.drop), base(e.keep.rel), detalle(e.keep))}</div>)}
          </Aviso>
        )}
        <div className="actionrow"><FalloAlLado>{fallo}</FalloAlLado><Boton disabled={busy || ids.length < 2 || !name.trim()} onClick={go}>{T.fusionar}</Boton></div>
      </>)}
    </Ventana>
  )
}
