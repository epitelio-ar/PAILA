// NAPIA usa los datos de cada resultado de Soulseek (DECISIONES 09/12): lo que cada usuario anuncia de un archivo antes de que
// se baje, y lo que NAPIA aprendió de cada usuario. Es parte del contrato de NAPIA (napia.ts lo reexporta). La lógica está en
// packages/core/sockseek/anuncio.ts (la nota anticipada, lo que no cierra) y fama.ts (a quién preferir y a quién evitar).

/**
 * Lo que no cierra en los datos anunciados, visto antes de bajar:
 * - `cortado`: un MP3 (u otro con pérdida) que pesa mucho menos de lo que dan sus kbps y su duración;
 * - `liviano`: un FLAC, WAV o AIFF que pesa mucho menos de lo que puede pesar ese formato (quedó a medio bajar);
 * - `deVideo`: un sin pérdida a 48 kHz y 16 bits, o a 32 kHz: casi siempre es el audio de un video pasado a WAV o FLAC.
 * sockseek los deja al fondo: se bajan solo si no hay otra cosa.
 */
export type Duda = 'cortado' | 'liviano' | 'deVideo'

/** Lo que anuncia el usuario de Soulseek de un archivo (lo manda sockseek al empezar a bajarlo: 3.1.0-napia.3). */
export interface Anuncio {
  /** mp3, flac… */
  ext: string | null
  /** En bytes. */
  peso: number | null
  /** En segundos. */
  duracion: number | null
  kbps: number | null
  /** La frecuencia de muestreo en Hz (44100) y los bits. */
  hz: number | null
  bits: number | null
  /** El usuario tiene lugar libre para mandar ya, a qué velocidad dice que sube (bytes por segundo) y cuántos archivos tiene en cola. */
  libre: boolean | null
  velocidad: number | null
  cola: number | null
  /** Lo que no cierra, según sockseek. */
  duda: Duda | null
}

/** Qué le pasó a NAPIA con un usuario: de ahí sale a quién prefiere y a quién evita (core/sockseek/fama.ts). */
export type ClaseUsuario = 'preferido' | 'dudoso' | 'vetado'

/** Lo que NAPIA aprendió de los usuarios, en números (para la pantalla; los nombres no salen de esta compu). */
export interface CuentaFama {
  /** Usuarios de los que bajó algo alguna vez. */
  conocidos: number
  preferidos: number
  dudosos: number
  vetados: number
}
