// Los pedidos de la grilla a la vista (reproductor, Escuchando y ficha) y del sonido del scratch para el puente (preload.ts). Aparte para que preload.ts no crezca.
import type { IpcRenderer } from 'electron'
import type { GrillaApi } from '@paila/shared/types'

export const grillaPreload = (ipc: IpcRenderer): GrillaApi => ({
  grillaDe: (id) => ipc.invoke('grilla:de', id),
  ondaFina: (id) => ipc.invoke('grilla:onda', id),
  tramo: (id, desde, segundos, hz) => ipc.invoke('grilla:tramo', id, desde, segundos, hz),
  tramoParte: (llave, desde, cuantos) => ipc.invoke('grilla:tramo-parte', llave, desde, cuantos),
  tramoSoltar: (llave) => ipc.invoke('grilla:tramo-soltar', llave),
})
