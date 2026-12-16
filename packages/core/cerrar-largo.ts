// PAILA en la bandeja (el autor, 14/12: «ok»): al cerrar la ventana con un trabajo largo en curso, PAILA pregunta si sigue en
// segundo plano. Si sí, queda como un ícono junto al reloj hasta terminar, avisa y se cierra sola. Acá está lo que decide, sin
// Electron (lo prueba tests/cerrar-largo.test.ts); el ícono y la pregunta están en apps/paila/electron/bandeja.ts y cerrar.ts.
//
// Qué cuenta como trabajo largo: los procesos de la lista (aplicar, nombres, convertir, Duplicados, internet…), corriendo o en fila,
// y el escaneo o el análisis que pediste vos. El análisis que arranca solo (core/analisis-solo.ts) no: al volver a abrir PAILA sigue
// donde quedó, así que cerrar no pierde nada y preguntar cada vez molestaría.
import type { JobState } from './jobs'
import type { ScanStatus } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'

const T = textos({
  yMas: { es: (n: number) => ` y ${n} más`, en: (n: number) => ` and ${n} more` },
  enFila: { es: 'en fila', en: 'queued' },
  hallados: { es: (n: number) => `${n.toLocaleString('es-AR')} encontrados`, en: (n: number) => `${n.toLocaleString('en-US')} found` },
  termino: { es: (que: string) => `PAILA terminó: ${que}`, en: (que: string) => `PAILA finished: ${que}` },
  seCierra: { es: 'Se cerró sola. Lo que hizo está en el Historial.', en: 'It closed by itself. What it did is in the History.' },
  conProblemas: { es: (n: number) => `Hubo ${n === 1 ? 'un problema' : `${n} problemas`}: abrí PAILA para verlos (sigue junto al reloj).`, en: (n: number) => `There ${n === 1 ? 'was a problem' : `were ${n} problems`}: open PAILA to see them (it's still next to the clock).` },
})

/** Un trabajo que sigue: su nombre como se ve en pantalla y cuánto va (`total` 0 = no se sabe cuántos son; `hallados`: lo que
 * lleva encontrado el escaneo mientras busca, cuando todavía no hay total). */
export interface TrabajoLargo { clave: string; nombre: string; hechos: number; total: number; enFila: boolean; hallados?: number }

/** Lo largo que está corriendo ahora (vacío = se puede cerrar sin preguntar por esto). */
export function trabajosLargos(status: Pick<ScanStatus, 'running' | 'solo' | 'phase' | 'probed' | 'toProbe' | 'found' | 'job'>, jobs: readonly JobState[]): TrabajoLargo[] {
  const out: TrabajoLargo[] = []
  if (status.running && !status.solo && status.job) out.push({ clave: status.job, nombre: status.phase.replace(/…$/, ''), hechos: status.probed, total: status.toProbe, enFila: false, hallados: status.found })
  for (const j of jobs) if (j.running) out.push({ clave: j.kind, nombre: j.label, hechos: j.done, total: j.total, enFila: !!j.waiting })
  return out
}

// Cuánto va: el porcentaje si hay total; si no (el escaneo buscando archivos, probado en su PC el 15/12), cuántos lleva encontrados
const porciento = (t: TrabajoLargo) =>
  t.total > 0 ? ` · ${Math.min(99, Math.floor((t.hechos / t.total) * 100))} %` : t.hallados ? ` · ${T.hallados(t.hallados)}` : ''

/** El texto del ícono (al pasar el mouse): el primero que trabaja de verdad, con cuánto va, y cuántos más hay. */
export function textoIcono(ts: readonly TrabajoLargo[]): string {
  const orden = [...ts].sort((a, b) => Number(a.enFila) - Number(b.enFila))
  const p = orden[0]
  if (!p) return 'PAILA'
  return `PAILA: ${p.nombre}${p.enFila ? ` (${T.enFila})` : porciento(p)}${orden.length > 1 ? T.yMas(orden.length - 1) : ''}`
}

/** Los renglones del menú del ícono: uno por trabajo. */
export const renglonesMenu = (ts: readonly TrabajoLargo[]) => ts.map((t) => `${t.nombre}${t.enFila ? ` (${T.enFila})` : porciento(t)}`)

/**
 * Cómo terminó lo que siguió en segundo plano: el aviso y si PAILA se cierra sola. Con problemas (un proceso que falló o que
 * anotó archivos con error) no se cierra: la lista de problemas vive en la ventana y se perdería.
 */
export function alTerminar(nombres: readonly string[], terminados: readonly JobState[]): { titulo: string; cuerpo: string; cerrar: boolean } {
  const problemas = terminados.reduce((n, j) => n + (j.failed ? Math.max(1, j.problems.length) : j.problems.length), 0)
  const titulo = T.termino(nombres.join(', ') || 'PAILA')
  return problemas ? { titulo, cuerpo: T.conProblemas(problemas), cerrar: false } : { titulo, cuerpo: T.seCierra, cerrar: true }
}
