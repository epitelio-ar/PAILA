// Los pedidos del análisis de lo nuevo en segundo plano y de la revisión de los FLAC de noche, para el puente (preload.ts;
// electron/analisis-solo.ts y electron/flac-noche.ts). Aparte para que preload.ts no crezca.
import type { IpcRenderer } from 'electron'
import type { AnalisisSoloApi, EstadoAnalisisSolo, FlacNocheApi } from '@paila/shared/types'

export const analisisPreload = (ipc: IpcRenderer): AnalisisSoloApi & FlacNocheApi => ({
  analisisSolo: () => ipc.invoke('analisisSolo:estado'),
  analisisSoloPrender: (on) => ipc.invoke('analisisSolo:prender', on),
  analisisSoloAhora: () => ipc.invoke('analisisSolo:ahora'),
  flacNoche: () => ipc.invoke('flacNoche:estado'),
  flacNochePrender: (on) => ipc.invoke('flacNoche:prender', on),
  flacNocheAhora: () => ipc.invoke('flacNoche:ahora'),
  flacNocheFrenar: () => ipc.invoke('flacNoche:frenar'),
  onAnalisisSolo: (cb) => { const l = (_e: unknown, e: EstadoAnalisisSolo) => cb(e); ipc.on('analisisSolo', l); return () => { ipc.removeListener('analisisSolo', l) } },
})
