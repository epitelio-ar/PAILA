// Primera pantalla, después de «Empezar»: PAILA mira la música y va contando lo que encuentra. Los números son los mismos que después muestra el
// resto de PAILA (LibraryStats). Se puede entrar cuando se quiera: sigue sola.
import type { ReactNode } from 'react'
import { Aviso, Barra, Boton } from '@paila/diseno'
import type { ScanStatus } from '@paila/shared/types'
import type { LibraryStats } from '@paila/shared/tableview'
import { num } from '@paila/shared/idioma'
import Marco from './WizardMarco'
import { T } from './Wizard.textos'

interface Props {
  /** true: viendo qué es cada carpeta; todavía no se agregó ninguna. */
  preparando: boolean
  /** Cuántos temas hay en las carpetas elegidas. */
  total: number
  scan: ScanStatus | null
  stats: LibraryStats
  avisos: string[]
  onEntrar: () => void
}

export default function Mirando({ preparando, total, scan, stats, avisos, onEntrar }: Props) {
  const corre = !preparando && !!scan?.running && scan.job === 'scan'
  // terminó cuando el escaneo tiene hora de fin, o si ya pasó a escuchar los temas
  const listo = !preparando && !corre && !!scan && (scan.job === 'analysis' || scan.outcome != null)
  const van = corre ? scan.probed : 0, de = corre && scan.toProbe ? scan.toProbe : total
  const todos = stats.counts.todo?.n ?? 0
  const hallazgos: [number, string][] = ([
    [stats.discos, T.hDiscos(stats.discos)], [stats.artistas, T.hArtistas(stats.artistas)],
    [stats.music.problems.no_tags.count, T.hSinNombre], [stats.counts.produccion?.n ?? 0, T.hSamples],
  ] as [number, string][]).filter(([n]) => n > 0)
  let cuenta: ReactNode = <p className="bajada">{T.separando}</p>
  if (listo) cuenta = <p className="primera-cifra"><b>{num(todos)}</b> <span className="bajada">{T.soloTemas(todos)}</span></p>
  else if (!preparando) cuenta = <p className="primera-cifra"><b>{num(van)}</b> <span className="bajada">{T.de(de)}</span></p>
  return (
    <Marco titulo={listo ? T.miradoT : T.mirandoT}>
      {cuenta}
      {!listo && <Barra big value={corre && scan.toProbe ? (van / scan.toProbe) * 100 : null} />}
      {scan?.outcome === 'error' && !preparando && <Aviso tone="error">{scan.phase}</Aviso>}
      {avisos.map((a) => <Aviso key={a} tone="atencion">{a}</Aviso>)}
      {!preparando && hallazgos.length > 0 && <ul className="hallazgos">{hallazgos.map(([n, t]) => <li key={t}><b>{num(n)}</b> {t}</li>)}</ul>}
      <div className="primera-fila">
        <Boton size="lg" disabled={preparando} onClick={onEntrar}>{T.entrar}</Boton>
        <span className="primera-nota">{listo ? T.escucha : T.sigue}</span>
      </div>
    </Marco>
  )
}
