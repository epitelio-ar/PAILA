// La Bandeja, antes de decir «es mejor»: ¿lo que llegó es la misma mezcla que el tuyo? Suma esa respuesta (core/identidad/mezcla.ts) a
// la verificación de siempre (inbox-verificar.ts). Otra mezcla nunca se da por buena para reemplazar ni se aparta como «no sirve»:
// queda para mirar, con el motivo. Tests: tests/otra-mezcla.test.ts.
import type { CandidateInfo } from './replace'
import type { InboxCheck } from '@paila/shared/types'
import { verify, type OldSide } from './inbox-verificar'
import { canalesDe, otraMezcla, type Canales } from './identidad/mezcla'

/** Lo que se compara: el tuyo, el que llegó, si la huella dice que son el mismo audio, y lo medido de los canales del tuyo. */
export interface Comparado { old: OldSide; cand: CandidateInfo; mismoAudio: boolean; mia: Canales }

export function verificar(v: Comparado): InboxCheck {
  const c = verify(v.old, v.cand, v), mezcla = otraMezcla(v.mia, canalesDe(v.cand.channels, v.cand.stereoCorr))
  return { ...c, ok: c.ok && !mezcla, mezcla }
}

/** Lo revisado como «mejor» antes de que se mirara la mezcla no vale: se revisa de nuevo. */
export const sinMirarMezcla = (r: { decision: string; check: InboxCheck | null }) => r.decision === 'reemplazar' && !!r.check && r.check.mezcla === undefined
