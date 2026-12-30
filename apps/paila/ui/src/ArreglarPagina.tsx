// Las pantallas propias de Arreglar, con lo que cada una pide: la principal (Arreglar.tsx), las cuatro puertas que cambian archivos
// (ArreglarPuerta.tsx) y la de lo que suena mal (ArreglarMal.tsx). Y el enlace para volver, igual en todo lo que cuelga de Arreglar.
import type { ApplyOptions, ApplyResult, ScanStatus, Visto } from '@paila/shared/types'
import type { ParteConCambios } from '@paila/shared/arreglar-partes'
import type { LibraryStats } from '@paila/shared/tableview'
import { Icon } from '@paila/diseno'
import Arreglar from './Arreglar'
import ArreglarMal from './ArreglarMal'
import ArreglarPuerta from './ArreglarPuerta'
import { PUERTA, SOLAPAS, solapaDe } from './marco'
import type { PageKey } from './nav'
import type { ProblemKey } from './problems'

const PARTE: Partial<Record<PageKey, ParteConCambios>> = Object.fromEntries((['llego', 'repetidos', 'nombres', 'carpetas'] as const).map((x) => [PUERTA[x], x]))
export const esDeArreglar = (page: PageKey) => page === 'arreglar' || page === PUERTA.mal || !!PARTE[page]

export default function ArreglarPagina({ page, stats, scan, onGo, onApply, onStaged, onPlay, onProblem, onRevisar }: {
  page: PageKey; stats: LibraryStats; scan: ScanStatus; onGo: (p: PageKey) => void
  onApply: (vistos: Visto[], opts?: ApplyOptions) => Promise<ApplyResult | string>
  onStaged: () => void; onPlay: (id: number) => void; onProblem: (k: ProblemKey) => void; onRevisar: () => void
}) {
  const parte = PARTE[page]
  if (parte) return <ArreglarPuerta key={parte} parte={parte} onApply={onApply} onStaged={onStaged} onGo={onGo} onPlay={onPlay} />
  if (page === PUERTA.mal) return <ArreglarMal stats={stats} onGo={onGo} />
  return <Arreglar stats={stats} scan={scan} onGo={onGo} onStaged={onStaged} onProblem={onProblem} onRevisar={onRevisar} />
}

/** Adentro de Arreglar, siempre el mismo camino de vuelta. */
export function VolverArreglar({ page, onGo }: { page: PageKey; onGo: (p: PageKey) => void }) {
  if (page === 'arreglar' || solapaDe(page) !== 'arreglar') return null
  return <button type="button" className="link volver-arreglar" onClick={() => onGo('arreglar')}><Icon name="chevron" size={13} className="vuelta" /> {SOLAPAS[3].label}</button>
}
