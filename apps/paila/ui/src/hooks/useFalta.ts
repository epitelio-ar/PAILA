// Cuántos minutos le faltan a un trabajo en marcha, con lo que viene haciendo de verdad (@paila/shared/eta: no promete nada hasta
// llevar 20 segundos mirando). Lo usa la ventana de Aplicar (ChangesBar.tsx).
import { useEffect, useRef, useState } from 'react'
import { EtaMeter } from '@paila/shared/eta'
import type { JobState } from '@paila/shared/types'

/** ¿Ya hay ritmo para medir? No mientras espera en fila o se prepara, ni hasta el primer cambio terminado: con 5.000 cambios, lo que
 *  tardaba en arrancar contaba como ritmo y la ventana decía «unos 17 min» cuando faltaban unos 3 (visto en la app, 26/12). */
export const hayRitmo = (job: JobState | null): job is JobState => !!job?.running && !job.waiting && job.aplicar?.etapa !== 'preparando' && job.done > 0

export function useFalta(job: JobState | null): number | null {
  const [ahora, setAhora] = useState(() => Date.now())
  const meter = useRef(new EtaMeter()), desde = useRef<number | null>(null)
  const corre = !!job?.running, mide = hayRitmo(job)
  useEffect(() => { if (!corre) return; const t = setInterval(() => setAhora(Date.now()), 1000); return () => clearInterval(t) }, [corre])
  useEffect(() => {
    if (!job || desde.current !== job.startedAt) { meter.current.reset(); desde.current = job?.startedAt ?? null }
    if (job && mide) meter.current.add(ahora, job.done, job.errors)
  }, [ahora, mide, job?.startedAt, job?.done, job?.errors])
  return job && mide ? meter.current.estimate(job.total - job.done).minutes : null
}
