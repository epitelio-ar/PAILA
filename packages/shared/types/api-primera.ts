// Los pedidos de la primera pantalla (Wizard.tsx) y de lo que el Inicio muestra después de la primera vez (InicioRecien.tsx). Aparte de api.ts
// para que no crezca: PailaApi los extiende.
import type { MusicaEncontrada } from '../musica-encontrada'
import type { CollectionKind, FolderDuda, RootInfo } from './library'

/** Una carpeta que PAILA puso en lo que parece y espera que la persona diga qué es. */
export interface DudaRecien { rootId: number; rel: string; nombre: string; ruta: string; kind: CollectionKind; porque: FolderDuda['porque']; temas: number }

/** Cómo quedaron separadas las carpetas la primera vez. */
export interface CarpetasRecien {
  tipos: { kind: CollectionKind; temas: number }[]
  dudas: DudaRecien[]
  /** Las que quedaron afuera (la exportación de Rekordbox, un proyecto de Ableton). */
  afuera: string[]
  carpetas: RootInfo[]
}

export interface PrimeraApi {
  /** Busca música en la carpeta Música y en los discos enchufados, mirando solo nombres. Contesta en menos de 10 s. */
  encontrarMusica(): Promise<MusicaEncontrada>
  /** La primera vez: que el Inicio muestre cómo separó esta carpeta, con las que quedaron en duda. */
  recienAgregada(rootId: number, dudas: FolderDuda[]): Promise<void>
  /** null: ya lo vio, o no es la primera vez. */
  carpetasRecien(): Promise<CarpetasRecien | null>
  /** La persona dice qué es una dudosa. Solo cambia la base de PAILA. */
  contestarDuda(rootId: number, rel: string, kind: CollectionKind): Promise<CarpetasRecien | null>
  /** «Listo»: el Inicio no lo muestra más. */
  recienVisto(): Promise<void>
}
