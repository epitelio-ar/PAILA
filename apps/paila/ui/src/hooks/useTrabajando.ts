// Lo que PAILA está haciendo ahora y cambia algún renglón del estado de la colección: el análisis (el mismo avance de la tira de arriba) y
// los trabajos en curso. Lo usan el Inicio (Estado.tsx) y la columna de Arreglar, así los dos dicen lo mismo (Estado.lista.ts).
import { textos } from '@paila/shared/idioma'
import type { ScanStatus } from '@paila/shared/types'
import type { Trabajando } from '../Estado.lista'
import { avanceAnalisis } from '../avanceAnalisis'
import { useJob } from '../jobs'

// lo que se dice en un renglón mientras un trabajo de PAILA le está cambiando el número (no «todas puestas» buscando tapas)
const T = textos({
  buscandoTapas: { es: 'buscando tapas…', en: 'looking for covers…' },
  buscandoInternet: { es: 'buscando en internet…', en: 'looking it up on the internet…' },
  buscandoRepetidos: { es: 'buscando duplicados…', en: 'looking for duplicates…' },
  aplicando: { es: 'aplicando cambios…', en: 'applying changes…' },
})

export function useTrabajando(scan: ScanStatus | null | undefined): Trabajando {
  // un useJob por tipo, siempre en el mismo orden (son hooks)
  const tapas = useJob('covers')?.running
  const names = useJob('names')?.running, mb = useJob('mb')?.running
  const dups = useJob('dups')?.running
  const apply = useJob('apply')?.running, inbox = useJob('inbox')?.running
  const grupos: Trabajando['grupos'] = {}
  if (tapas) grupos.tapas = T.buscandoTapas
  if (names || mb) grupos.internet = T.buscandoInternet
  if (dups) grupos.repetidos = T.buscandoRepetidos
  if (apply || inbox) grupos.carpetas = T.aplicando
  return { analizando: avanceAnalisis(scan), grupos }
}
