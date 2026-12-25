// Los pedidos de la interfaz para llevar la música a otros programas de DJ (Traktor, Serato, VirtualDJ, Engine DJ: core/djexport.ts)
// y para la salida "bit perfect" con mpv (core/mpv.ts, electron/bitperfect.ts). Aparte de api.ts para que no crezca.
import type { DjExportOptions, DjExportResult, DjApp } from './dj'

export interface BitPerfectInfo {
  /** ¿Está mpv? (viaja con el instalador; en una copia de desarrollo, `npm run mpv:bajar`). */
  available: boolean
  /** Las salidas que se pueden tomar en exclusiva (WASAPI). */
  devices: { id: string; label: string }[]
}

/** Lo que avisa mpv mientras suena. `out` y `in`: cómo sale y cómo está grabado (frecuencia y formato). */
export type BitPerfectEvent =
  /** Por dónde va, y a qué hora (Date.now) lo dijo mpv: entre aviso y aviso lo calcula la pantalla (shared/reloj-mpv.ts). */
  | { type: 'time'; time: number; at: number }
  | { type: 'duration'; duration: number }
  /** Está sonando de verdad (false: en pausa, cargando, saltando, sin datos o sin tema), y a qué hora lo dijo mpv. */
  | { type: 'running'; running: boolean; at: number }
  /** Ya está listo en ese lugar (cargó, o terminó un salto). Puede estar en pausa: eso lo sabe la pantalla, que es quien la pide. */
  | { type: 'playing' }
  /** Terminó el tema: mpv ya lo soltó. */
  | { type: 'ended' }
  /** Falló el tema (el archivo no está, o mpv no lo pudo leer): como el error de un <audio>. mpv ya lo soltó. */
  | { type: 'error'; message: string }
  | { type: 'format'; in: { samplerate: number; format: string } | null; out: { samplerate: number; format: string } | null; same: boolean | null }
  /** Falló la salida (falta mpv, se cerró, o el aparato no está o no se pudo abrir): PAILA sigue por el reproductor de siempre. */
  | { type: 'lost'; message: string }

export interface LlevarApi {
  bitPerfectInfo(): Promise<BitPerfectInfo>
  /** Carga un tema en la salida exclusiva `device` (arranca mpv si hace falta), en `at` segundos y sonando o, con `paused`, en pausa. */
  bitPerfectLoad(fileId: number, device: string, at?: number, paused?: boolean): Promise<void>
  /** Play o pausa. Vale también mientras mpv abre o carga: queda como se pidió último. */
  bitPerfectPause(paused: boolean): Promise<void>
  bitPerfectSeek(seconds: number): Promise<void>
  /** Suelta el aparato (cierra mpv): los demás programas vuelven a sonar por ahí. */
  bitPerfectStop(): Promise<void>
  onBitPerfect(cb: (e: BitPerfectEvent) => void): () => void
  /** Exportar a Traktor, Serato, VirtualDJ o Engine DJ. null = se canceló al elegir dónde. */
  djExport(app: DjApp, scope: 'todo' | 'playlists', playlistIds: number[], opts: DjExportOptions): Promise<DjExportResult | null>
  /** Dónde va a escribir cada programa (para mostrarlo antes), si el programa está abierto (hay que cerrarlo) y, en Engine DJ, si falta su biblioteca. */
  djExportPlace(app: DjApp): Promise<{ folder: string | null; running: boolean; missing?: boolean }>
}
