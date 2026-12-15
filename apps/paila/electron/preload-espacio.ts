// Los pedidos de Espacio para el puente (preload.ts). Aparte para que preload.ts no crezca.
import type { IpcRenderer } from 'electron'
import type { EspacioApi } from '@paila/shared/types'

export const espacioPreload = (ipc: IpcRenderer): EspacioApi => ({
  spaceTree: () => ipc.invoke('space:tree'),
  spaceJunk: () => ipc.invoke('space:junk'),
  spaceEmpty: (items) => ipc.invoke('space:empty', items),
  spaceSavings: () => ipc.invoke('space:savings'),
  spaceDuplicateSavings: () => ipc.invoke('space:dups'),
  spaceShrink: () => ipc.invoke('space:shrink'),
  spaceImagen: (rootId, rel) => ipc.invoke('space:imagen', rootId, rel),
  spaceMostrar: (rootId, rel) => ipc.invoke('space:mostrar', rootId, rel),
})
