// Los pedidos del deshacer encadenado, de "Volver a como estaba" (ipc/history.ts) y del aviso de lo que quedó a medias (recuperacion.ts)
// para el puente (preload.ts). Aparte para que preload.ts no crezca.
import type { IpcRenderer } from 'electron'
import type { HistorialApi, RecoveryReport } from '@paila/shared/types'

export const historialPreload = (ipc: IpcRenderer): HistorialApi => ({
  historyUndoCadena: (kind, id) => ipc.invoke('history:undoCadena', kind, id),
  historyPuntos: () => ipc.invoke('history:puntos'),
  historyVolver: (tanda) => ipc.invoke('history:volver', tanda),
  recovery: () => ipc.invoke('recovery:get'),
  recoverySeen: (ids) => ipc.invoke('recovery:seen', ids),
  recoveryLeave: (id) => ipc.invoke('recovery:leave', id),
  recoveryRetry: () => ipc.invoke('recovery:retry'),
  onRecovery: (cb) => {
    const l = (_e: unknown, u: { report: RecoveryReport; resolved: number }) => cb(u.report, u.resolved)
    ipc.on('recovery:update', l)
    return () => { ipc.removeListener('recovery:update', l) }
  },
})
