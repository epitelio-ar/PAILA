// IPC del estado de la colección (core/estado.ts; MASTERPLAN-5, etapa 1): un solo pedido con cuánto falta en cada parte, y
// "Dejar como está". Cuando terminan de calcularse los repetidos (leen archivos, van aparte) avisa a la ventana con 'estado:cambio'.
import path from 'node:path'
import { pedido } from '../pedidos'
import { Estado } from '@paila/core/estado'
import { TRABAJOS_LIVIANOS } from '@paila/core/analisis-solo'
import { fuentesActivas, SIN_CLAVES } from '@paila/core/official-run'
import { EstadoHilo } from '@paila/core/estado-hilo'
import { Hilo } from '@paila/core/hilo'
import type { DupsJob } from '@paila/core/dupsworker'
import { idioma } from '@paila/shared/idioma'
import type { Ctx } from '../context'
import { tropiezo } from '../creador'
import type { DupGroup, GrupoEstado, OrganizeOptions } from '@paila/shared/types'

export function registerEstado(c: Ctx): Estado {
  // internet y carpetas (~2 s con 5.000 temas) se cuentan en otro hilo: antes, cada "Dejar como está" o "No son repetidos" trababa la ventana
  const hilo = new EstadoHilo(path.join(__dirname, 'estado-worker.js'))
  // los repetidos también: comparar huellas trababa hasta 3 s cada vez que el análisis sumaba una (08/12)
  const dups = new Hilo<DupsJob, DupGroup[]>(path.join(__dirname, 'dups-worker.js'), false)
  // las mismas fuentes que usa Completar desde internet: así el Inicio y esa pantalla cuentan lo mismo
  const fuentes = () => (c.onlineKeys ? fuentesActivas(c.onlineKeys(), c.useDeezer?.() !== false) : SIN_CLAVES)
  const base = () => ({ file: path.join(c.userData, 'paila.db'), roots: Object.fromEntries(c.lib.roots().filter((r) => r.available).map((r) => [r.id, r.path])), idioma: idioma(), fuentes: fuentes() })
  const estado = new Estado(c.lib.db, {
    pathOf: (id) => c.lib.trackPath(id),
    organizer: c.organizer,
    onCambio: () => c.win()?.webContents.send('estado:cambio'),
    // con el análisis corriendo, la ventana lo pide con cada tema: contar todo cada vez dejaba PAILA clavada (05/12)
    respiro: 30_000,
    trabajando: () => c.lib.status.running || c.jobs.list().some((j) => j.running && TRABAJOS_LIVIANOS.has(j.kind)),
    pesadas: () => hilo.contar(base()),
    fuentes,
    buscarRepetidos: () => dups.correr(base()),
  })
  pedido('estado:leer', () => estado.leer())
  pedido('estado:dejar', (_e, grupo: GrupoEstado, ids: number[] | 'todos', si?: boolean) => {
    // para la revisión de tropiezos: qué temas dijiste que no van (de Duplicados: que no son repetidos), con sus nombres
    if (si ?? true) tropiezo('noSonRepetidos', { grupo, temas: ids === 'todos' ? 'todos' : ids.slice(0, 30).map((id) => c.lib.trackPath(id) ?? id) })
    return estado.dejar(grupo, ids, si ?? true)
  })
  pedido('estado:regla', (_e, o: OrganizeOptions) => estado.regla(o))
  return estado
}
