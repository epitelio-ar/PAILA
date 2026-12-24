// «Vaciar papelera»: antes de borrar para siempre, qué hay adentro separado por de dónde vino, qué se pierde (lo que no tiene otra
// copia en tu música, los renglones del Historial que ya no se van a poder deshacer) y elegir qué partes borrar (E154). La cuenta
// sale de @paila/shared/papelera-vaciar.ts; lo de cada tanda, de core/papelera-pierde.ts; los textos, de VaciarPapelera.textos.ts.
import { useMemo, useState } from 'react'
import type { OrigenPapelera, PurgeResult, TrashUsage } from '@paila/shared/types'
import { cuentaVaciar, elegidasAhora, firmaDe, panelVaciar, type Decisiones, type ParteVaciar } from '@paila/shared/papelera-vaciar'
import { Aviso, Boton, Rico } from '@paila/diseno'
import { fecha, lista } from '@paila/shared/idioma'
import { bytes } from './format'
import { ConfirmarBoton } from './Confirmar'
import { CUALES, T, nombreDe, preguntaDe, subDe } from './VaciarPapelera.textos'

const clean = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')

/**
 * El panel de vaciar. Sin escribir ninguna palabra (el autor, 20/11 y 05/12): el aviso fuerte va solo si algo no vuelve más.
 * Se borra solo lo que estaba en pantalla: la papelera se congela al abrir el panel y, si cambia mientras tanto, se dice y no se
 * ofrece borrar hasta mirarla de nuevo.
 */
export function VaciarPapelera({ usage, onClose, onDone }: { usage: TrashUsage; onClose: () => void; onDone: (r: PurgeResult) => void }) {
  const [vista, setVista] = useState(usage) // lo que está en pantalla
  // de fábrica, todo (el autor, 05/12: con «solo lo de más de 30 días» casi nunca había nada para borrar)
  const [mode, setMode] = useState<'todo' | 'viejo'>('todo')
  const [days, setDays] = useState(30)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const folders = useMemo(() => vista.folders.filter((f) => f.files > 0 && (mode === 'todo' || f.ageDays >= days)), [vista, mode, days])
  const partes = useMemo(() => cuentaVaciar(folders, new Set()).partes, [folders])
  // lo que tildó o destildó, con lo que la parte tenía a la vista en ese momento (shared/papelera-vaciar.ts, elegidasAhora)
  const [decisiones, setDecisiones] = useState<Decisiones>(new Map())
  const sel = elegidasAhora(partes, decisiones)
  const c = useMemo(() => cuentaVaciar(folders, sel), [folders, sel])
  const tandas = vista.folders.filter((f) => c.keys.includes(f.key))
  // si la papelera cambió, no se ofrece borrar; si no, se borra solo lo que estaba en pantalla (shared/papelera-vaciar.ts)
  const { cambio, borrar } = panelVaciar(vista, usage, c)
  const pregunta = preguntaDe(c, bytes(c.bytes))
  const tildar = (p: ParteVaciar, si: boolean) => setDecisiones((d) => new Map(d).set(p.origen, { si, firma: firmaDe(p) }))
  const go = async () => {
    setBusy(true); setErr(null)
    if (!borrar) return
    try { onDone(await window.paila.purgeTrash(borrar)) } catch (e) { setErr(clean(e)); setBusy(false) }
  }
  const fuerte = c.sinOtraCopia > 0
  const historial = c.renglones > 0 ? <Rico texto={T.historial(c.renglones, c.deshacen)} /> : null
  const respaldos = c.respaldos > 0 ? T.respaldos(c.respaldos) : null
  const queSePierde = fuerte
    ? <Aviso tone="error"><Rico texto={T.ojo(c.sinOtraCopia)} /> {T.entreEllos(lista(c.sinCopiaPor.map((p) => CUALES[p.origen as OrigenPapelera](p.n))))} {historial} {respaldos}</Aviso>
    : historial || respaldos ? <span className="small">{historial} {respaldos} {T.sinPerder}</span> : null
  return (
    <div className="purge">
      <span className="row">
        <span><b>{T.vaciar}</b>{partes.length > 0 && <span className="small"> · <Rico texto={T.intro} /></span>}</span>
        {/* un solo «Cancelar» a la vista: el de la pregunta; el panel se cierra acá */}
        <span className="push-right"><button className="link small" disabled={busy} onClick={onClose}>{T.cerrar}</button></span>
      </span>
      {partes.length === 0 ? <span className="muted small">{T.nadaBorrar}</span> : (
        <div className="vaciar-partes">
          {partes.map((p) => (
            <label key={p.origen} className="vaciar-parte">
              <input type="checkbox" checked={sel.has(p.origen)} disabled={busy} onChange={(e) => tildar(p, e.target.checked)} />
              <span>
                <b>{nombreDe(p)}</b> <span className="muted small">{T.parte(p.archivos, bytes(p.bytes))}</span>
                {p.sinOtraCopia > 0 && <b className="danger-text small">{T.sinCopiaParte(p.sinOtraCopia)}</b>}
                <span className="muted small vaciar-sub">{subDe(p)}</span>
              </span>
            </label>
          ))}
        </div>
      )}
      {partes.some((p) => p.sinOtraCopia > 0 && !sel.has(p.origen)) && <span className="muted small">{T.arrancaSin}</span>}
      <div className="row small muted">
        <label><input type="radio" checked={mode === 'todo'} onChange={() => setMode('todo')} /> {T.todo}</label>
        <label><input type="radio" checked={mode === 'viejo'} onChange={() => setMode('viejo')} /> {T.soloViejo1}<input type="number" min={1} max={3650} value={days} style={{ width: 64 }} onChange={(e) => { setMode('viejo'); setDays(Math.max(1, Number(e.target.value) || 1)) }} />{T.soloViejo2}</label>
      </div>
      {cambio && <Aviso tone="atencion">{T.cambio} <Boton size="sm" variant="ghost" disabled={busy} onClick={() => setVista(usage)}>{T.verComoQuedo}</Boton></Aviso>}
      {partes.length > 0 && (c.keys.length === 0 ? <span className="muted small">{T.elegiAlgo}</span> : (<>
        {queSePierde}
        <span><Rico texto={T.seBorran(c.archivos, bytes(c.bytes))} /></span>
        <details>
          <summary className="muted small" style={{ cursor: 'pointer' }}>{T.verTandas(tandas.length)}</summary>
          <div className="listbox" style={{ maxHeight: 200 }}>
            {tandas.slice(0, 200).map((f) => (
              <div key={f.key} className="listbox-row" title={`${f.rootPath}/${f.trash}/${f.folder}`}>
                <span className="ellipsis"><b>{fecha(f.createdAt)}</b> · {f.label} <span className="muted small">({T.archivos(f.files)}{vista.folders.some((x) => x.rootId !== f.rootId) ? ` · ${f.rootPath}` : ''})</span></span>
                <span className="muted">{bytes(f.bytes)}</span>
              </div>
            ))}
            {tandas.length > 200 && <div className="listbox-row muted small">{T.masTandas(tandas.length - 200)}</div>}
          </div>
        </details>
      </>))}
      {err && <span className="warn-inline">{err}</span>}
      {/* con la papelera cambiada no se ofrece borrar: el botón (y su pregunta abierta) se va hasta mirarla de nuevo */}
      {borrar && (
        <div className="actionrow" style={{ padding: 0 }}>
          {/* la frase roja va en la pregunta misma: antes de «Sí, hacerlo», sin tener que bajar en una notebook */}
          <ConfirmarBoton disabled={busy} onSi={go} deshacer="nunca" pregunta={<>{pregunta.texto}{pregunta.rojo && <span className="danger-text">{pregunta.rojo}</span>}</>}>
            {busy ? T.borrando : T.borrar(bytes(c.bytes))}
          </ConfirmarBoton>
        </div>
      )}
    </div>
  )
}
