// Decir qué es cada carpeta: la lista con lo que propone PAILA, para cambiar lo que no esté bien. Sale al agregar otra carpeta y al ajustar una
// que ya estaba (Configuración → Tu música, o «Cambiar qué es cada una» del Inicio). La primera vez no: PAILA lo supone y lo muestra después.
import { useState } from 'react'
import { KINDS, type CollectionKind, type FolderAnalysis, type RootInfo } from '@paila/shared/types'
import { conDudas } from '@paila/shared/carpetas-recien'
import { Aviso, Boton, Rico } from '@paila/diseno'
import { Icon } from './icons'
import { bytes, n } from './format'
import { T } from './Wizard.textos'

const KIND_ORDER: CollectionKind[] = ['musica', 'produccion', 'proyectos', 'sets', 'revisar', 'excluir']

/** Tipo efectivo de una carpeta según reglas ya guardadas (para "Ajustar colecciones"). */
function kindFromRules(rel: string, rules: RootInfo['rules']): CollectionKind | null {
  let best: RootInfo['rules'][number] | null = null
  for (const r of rules) {
    if ((r.rel === '' || rel === r.rel || rel.startsWith(r.rel + '/')) && (!best || r.rel.length > best.rel.length)) best = r
  }
  return best ? best.kind : null
}

interface Props {
  analysis: FolderAnalysis
  existing?: RootInfo
  error: string
  guardando: boolean
  onGuardar: (reglas: { rel: string; kind: CollectionKind }[]) => void
  onCancel?: () => void
  onOtra: () => void
}

export default function Revision({ analysis, existing, error, guardando, onGuardar, onCancel, onOtra }: Props) {
  const [filas] = useState(() => conDudas(analysis))
  const [kinds, setKinds] = useState<Record<string, CollectionKind>>(() => Object.fromEntries(filas.map((s) => [s.rel, (existing && kindFromRules(s.rel, existing.rules)) || s.kind])))
  // sin música y sin carpetas adentro no hay nada que clasificar: antes mostraba la tabla vacía y pedía «decime qué es cada carpeta»
  const vacia = !existing && !analysis.totals.audio && !filas.length
  return (
    <div className="wizard review">
      <header>
        <h2>{T.estoEs}</h2>
        <p className="muted">
          <b>{analysis.path}</b>{analysis.volumeLabel && <>{T.enVolumen}<b>{analysis.volumeLabel}</b></>}{T.resumen(analysis.totals.audio, bytes(analysis.totals.bytes))}
        </p>
        {analysis.joins.length > 0 && !existing && (
          <Aviso tone="info">
            {T.adentroEsta(analysis.joins.length)}{analysis.joins.length === 1 ? <b>{analysis.joins[0]}</b> : <>{T.carpetasQueTenias(analysis.joins.length)}</>}{T.unir(analysis.joins.length)}
          </Aviso>
        )}
        {vacia ? <p>{T.sinNada}</p> : <p>{T.decime}</p>}
        {!vacia && <div className="legend">
          {KIND_ORDER.map((k) => (
            <span key={k} className={`kind-chip k-${k}`} title={KINDS[k].help}>{KINDS[k].label}</span>
          ))}
          <span className="muted small">{T.pasaMouse}</span>
        </div>}
      </header>

      <div className="review-list">
        {!vacia && <div className="review-row head">
          <span>{T.carpeta}</span><span className="num">{T.audio}</span><span className="num">{T.tamano}</span><span>{T.es}</span>
        </div>}
        {filas.map((s) => {
          const porque = s.reason || (s.duda ? T.porque(s.duda) : '')
          return (
            <div key={s.rel} className={`review-row ${kinds[s.rel] === 'excluir' ? 'dim' : ''}`}>
              <span style={{ paddingLeft: Math.max(0, s.depth - 1) * 22 }}>
                <span className="folder-name"><Icon name="folder" size={14} className="ic-inline" /> {s.name}</span>
                {s.depth > 1 && <span className="muted small"> {s.rel}</span>}
                {porque && <span className="reason"><Icon name="sparkle" size={14} className="ic-inline" /> {porque}</span>}
              </span>
              <span className="num">{n(s.audio)}</span>
              <span className="num">{bytes(s.bytes)}</span>
              <select value={kinds[s.rel]} aria-label={`${s.name}: ${T.es}`} onChange={(e) => setKinds({ ...kinds, [s.rel]: e.target.value as CollectionKind })} className={`k-${kinds[s.rel]}`}>
                {KIND_ORDER.map((k) => <option key={k} value={k}>{KINDS[k].label}</option>)}
              </select>
            </div>
          )
        })}
      </div>
      {!existing && !vacia && <p className="muted small"><Rico texto={T.despues} /></p>}

      <footer>
        {error && <span className="error">{error}</span>}
        <span className="muted small">{T.seCambia}</span>
        {onCancel && <Boton variant="ghost" onClick={onCancel}>{T.cancelar}</Boton>}
        {!existing && <Boton variant="ghost" onClick={onOtra}>{T.otra}</Boton>}
        <Boton size="lg" disabled={guardando} onClick={() => onGuardar(Object.entries(kinds).map(([rel, kind]) => ({ rel, kind })))}>{guardando ? T.guardando : existing ? T.guardarVolver : vacia ? T.usarla : T.listoEscanear}</Boton>
      </footer>
    </div>
  )
}
