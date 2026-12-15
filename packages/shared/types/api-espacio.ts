// Los pedidos de la interfaz para Espacio (core/space.ts; apps/paila/electron/ipc/cleanup.ts): el mapa, lo que no es música, las
// carpetas vacías, el ahorro y pasar WAV/AIFF a FLAC. Aparte de api.ts para que no crezca: PailaApi los extiende.
import type { JunkReport, SavingsReport, ShrinkResult, SpaceNode } from './cleanup'

export interface EspacioApi {
  spaceTree(): Promise<SpaceNode>
  spaceJunk(): Promise<JunkReport>
  spaceEmpty(items: { rootId: number; rel: string }[]): Promise<{ batch: number | null; removed: number; failed: { rel: string; error: string }[] }>
  spaceSavings(): Promise<SavingsReport>
  spaceDuplicateSavings(): Promise<{ groups: number; bytes: number }>
  spaceShrink(): Promise<ShrinkResult>
  /** Una imagen de la Música para verla antes de decidir (las tapas que quedaron en carpetas sin música): como dirección data:, o
   *  null si no es una imagen de una carpeta de música, pesa más de 3 MB o ya no está. Solo lee. */
  spaceImagen(rootId: number, rel: string): Promise<string | null>
  /** Muestra ese archivo (o carpeta) de la Música en el Explorador. */
  spaceMostrar(rootId: number, rel: string): Promise<void>
}
