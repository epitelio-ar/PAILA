// Cómo se ve la tabla de temas y su «⋯»: cómoda o compacta, las tapas, qué columnas, ver solo los que tienen un problema, guardar la
// vista y pasarla a Excel. Lo arma Biblioteca.tsx (Temas y una playlist usan la misma tabla y las mismas opciones).
import { useMemo, useState } from 'react'
import type { ProblemKey, SortKey } from '@paila/shared/trackinfo'
import type { LibraryStats } from '@paila/shared/tableview'
import { Boton, Info } from '@paila/diseno'
import { COLUMNS } from './columnasTabla'
import { useDensidad } from './hooks/useDensidad'
import { Icon } from './icons'
import { PROBLEMAS_DJ } from './ProblemCenter'
import { PROBLEMS } from './problems'
import { useProfile } from './profile'
import { T } from './TrackTable.textos'

/** La densidad y las tapas (se acuerdan en esta compu) y qué columnas no entraron en el ancho de ahora (lo avisa la tabla). */
export function useVerTabla(cuantos: number) {
  const [compacta, setCompacta] = useDensidad(cuantos)
  const [tapas, guardarTapas] = useState(() => { try { return localStorage.getItem('paila.tapas') !== '0' } catch { return true } })
  const [ocultas, setOcultas] = useState('')
  const setTapas = (v: boolean) => { try { localStorage.setItem('paila.tapas', v ? '1' : '0') } catch { /* sin almacenamiento */ } guardarTapas(v) }
  return { compacta, setCompacta, tapas, setTapas, ocultas: useMemo(() => ocultas.split(',').filter(Boolean), [ocultas]), setOcultas }
}
export type VerTabla = ReturnType<typeof useVerTabla>

/** Cómoda o compacta, las tapas y las columnas: van adentro de un «⋯» (MenuMas.tsx) y no lo cierran, así se tildan varias. */
export function OpcionesTabla({ ver, shown, onToggleCol }: { ver: VerTabla; shown: Set<SortKey>; onToggleCol: (k: SortKey) => void }) {
  return (
    <div className="ver-tabla">
      <div className="row ver-densidad">
        <Boton size="sm" variant={ver.compacta ? 'ghost' : 'primary'} aria-pressed={!ver.compacta} title={T.densidadTip} onClick={() => ver.setCompacta(false)}><Icon name="comoda" size={14} /> {T.comoda}</Boton>
        <Boton size="sm" variant={ver.compacta ? 'primary' : 'ghost'} aria-pressed={ver.compacta} title={T.densidadTip} onClick={() => ver.setCompacta(true)}><Icon name="compacta" size={14} /> {T.compacta}</Boton>
      </div>
      <label><input type="checkbox" checked={ver.tapas} onChange={() => ver.setTapas(!ver.tapas)} />{T.tapas}</label>
      <b className="rotulo">{T.columnas}</b>
      <div className="ver-columnas">
        {COLUMNS.map((c) => <label key={c.key}><input type="checkbox" checked={shown.has(c.key)} onChange={() => onToggleCol(c.key)} />{c.label}{ver.ocultas.includes(c.key) && <span className="muted small">&nbsp;· {T.noEntra}</span>}</label>)}
      </div>
    </div>
  )
}

/** Ver solo los que tienen un problema: los que hay, con cuántos son (los mismos números del Inicio y de Arreglar). */
export function FiltroProblema({ problem, onProblem, cuentas }: { problem: ProblemKey | null; onProblem: (p: ProblemKey | null) => void; /** Solo en Temas: en las otras colecciones no se cuentan. */ cuentas: LibraryStats['music']['problems'] | null }) {
  const { djTools } = useProfile()
  const hay = PROBLEMS.filter((p) => p.key === problem || ((djTools || !PROBLEMAS_DJ.has(p.key)) && (!cuentas || cuentas[p.key].count > 0)))
  return (
    <label className="ver-solo">{T.verSolo}<Info tip={T.verSoloTip} />
      <select value={problem ?? ''} onChange={(e) => onProblem((e.target.value || null) as ProblemKey | null)}>
        <option value="">{T.verTodos}</option>
        {hay.map((p) => <option key={p.key} value={p.key}>{p.label}{cuentas ? ` (${cuentas[p.key].count})` : ''}</option>)}
      </select>
    </label>
  )
}
