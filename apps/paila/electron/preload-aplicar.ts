// Los pedidos del Aplicar único para el puente (preload.ts; ipc/aplicar.ts). Aparte para que preload.ts no crezca.
import type { IpcRenderer } from 'electron'
import type { AplicarApi } from '@paila/shared/types'

export const aplicarPreload = (ipc: IpcRenderer): AplicarApi => ({
  applyChanges: (vistos, opts) => ipc.invoke('changes:apply', vistos, opts),
  discardChanges: (vistos) => ipc.invoke('changes:discard', vistos),
  repetidosUltimo: () => ipc.invoke('dup:ultimo'),
  sumarRepetidos: (items, grupo) => ipc.invoke('propuestas:repetidos', items, grupo),
  sumarMover: (o, conChoques) => ipc.invoke('propuestas:mover', o, conChoques),
  sacarPropuestas: (tipo, fileIds) => ipc.invoke('propuestas:sacar', tipo, fileIds),
  sumarLimpieza: (items, mirados) => ipc.invoke('propuestas:limpieza', items, mirados),
  tildarRestos: (vistos) => ipc.invoke('propuestas:tildar', vistos),
  sumarComprimido: (plan) => ipc.invoke('propuestas:comprimido', plan),
  sacarComprimidos: (archiveIds) => ipc.invoke('propuestas:sacar-comprimidos', archiveIds),
})
