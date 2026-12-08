// IPC del estado de la colección (core/estado.ts; MASTERPLAN-5, etapa 1): un solo pedido con cuánto falta en cada parte, y
// "Dejar como está". Cuando terminan de calcularse los repetidos (leen archivos, van aparte) avisa a la ventana con 'estado:cambio'.
import { ipcMain } from 'electron'
import { Estado } from '@paila/core/estado'
import type { Ctx } from '../context'
import { tropiezo } from '../creador'
import type { GrupoEstado, OrganizeOptions } from '@paila/shared/types'

export function registerEstado(c: Ctx): Estado {
  const estado = new Estado(c.lib.db, {
    pathOf: (id) => c.lib.trackPath(id),
    organizer: c.organizer,
    onCambio: () => c.win()?.webContents.send('estado:cambio'),
    // con el análisis corriendo, la ventana lo pide con cada tema: contar todo cada vez dejaba PAILA clavada (05/12)
    respiro: 30_000,
  })
  ipcMain.handle('estado:leer', () => estado.leer())
  ipcMain.handle('estado:dejar', (_e, grupo: GrupoEstado, ids: number[] | 'todos', si?: boolean) => {
    // para la revisión de tropiezos: qué temas dijiste que no van (de Duplicados: que no son repetidos), con sus nombres
    if (si ?? true) tropiezo('noSonRepetidos', { grupo, temas: ids === 'todos' ? 'todos' : ids.slice(0, 30).map((id) => c.lib.trackPath(id) ?? id) })
    return estado.dejar(grupo, ids, si ?? true)
  })
  ipcMain.handle('estado:regla', (_e, o: OrganizeOptions) => estado.regla(o))
  return estado
}
