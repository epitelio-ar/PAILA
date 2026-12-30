// Los pedidos de la primera pantalla y de lo que el Inicio muestra después (InicioRecien.tsx) para el puente (preload.ts).
import type { IpcRenderer } from 'electron'
import type { PrimeraApi } from '@paila/shared/types'

export const primeraPreload = (ipc: IpcRenderer): PrimeraApi => ({
  encontrarMusica: () => ipc.invoke('primera:encontrar'),
  recienAgregada: (rootId, dudas) => ipc.invoke('primera:agregada', rootId, dudas),
  carpetasRecien: () => ipc.invoke('primera:recien'),
  contestarDuda: (rootId, rel, kind) => ipc.invoke('primera:duda', rootId, rel, kind),
  recienVisto: () => ipc.invoke('primera:visto'),
})
