// Una lista que se paró y NAPIA se cerró: los temas se saben por el Historial (packages/shared/napia-quedo.ts), no por la corrida, que ya no
// está. Acá se vuelven a escribir como si fueran de la corrida, para que Bajando los muestre igual.
import type { RunStatus, TrackProgress } from '@paila/shared/napia'
import type { ListaQuedo, TemaQuedo } from '@paila/shared/napia-quedo'

const calidad = (estado: 'buena' | 'paraEscuchar', nota: string | null) => ({ estado, nota, es: null, motivo: null, descartadas: 0, intentos: 0 })
function pistaDe(t: TemaQuedo): TrackProgress {
  const { artist, title } = t.falta?.origen ?? t.falta ?? t
  const base: TrackProgress = { artist, title, renglones: t.renglones, state: 'cancelado', percent: null, detail: null, path: t.path, format: null }
  if (t.estado === 'llego') return { ...base, state: 'bajado', format: /\.([a-z0-9]{2,5})$/i.exec(t.path ?? '')?.[1] ?? null, calidad: t.nota ? calidad('buena', t.nota) : null }
  if (t.estado === 'escuchar') return { ...base, state: 'bajado', calidad: calidad('paraEscuchar', null) }
  if (t.estado === 'falta') return { ...base, state: t.falta?.estado === 'fallo' ? 'fallo' : 'noEncontrado', detail: t.falta?.detalle ?? null }
  return base
}

export function estadoDeParada(q: ListaQuedo): RunStatus {
  const tracks = q.temas.filter((t) => t.estado !== 'tenias' && !t.repite).map(pistaDe)
  const counts: RunStatus['counts'] = { espera: 0, buscando: 0, bajando: 0, bajado: 0, yaEstaba: 0, noEncontrado: 0, fallo: 0, cancelado: 0 }
  for (const t of tracks) counts[t.state]++
  return { running: false, tandaId: q.ids[0] ?? null, listName: q.nombre, folder: q.folder, tracks, counts, peerErrors: 0, problem: null, puerto: null, finished: { at: '', cancelled: true, exitCode: null }, log: [], calidad: null }
}
