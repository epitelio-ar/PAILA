// NAPIA: lo que bajó y por dentro no es música (D235, 24/12). Hasta la 1.1.13, si la revisión de un archivo fallaba, se entregaba
// igual y sin decir nada: un programa, un comprimido o una página guardada con nombre de tema llegaban a la lista como «bajado».
// Cuando la revisión falla, acá se decide cuál de tres cosas pasó, mirando el error y los primeros bytes del archivo:
// - no es música: PAILA no lo abre por lo que es (core/freno.ts), se leyó bien y no trae sonido (probe.ts, SinSonido), o ffmpeg dice
//   que no hay nada que leer y el archivo no empieza como ningún formato de música. Va a «descartados», como un trucho (control.ts);
// - no se pudo mirar ahora: no se llegó al archivo (en uso, ya no está), el programa no contestó o se cerró. No dice nada de lo
//   que hay adentro: no se aparta. Si no se llegó, se vuelve a mirar (`mirar`) y, si sigue igual, llega «sin revisar» y se dice;
// - está dañado o a medio bajar: empieza como música y no se pudo leer. Como hasta ahora: llega «sin revisar», y ahora se dice.
// Lo que sí se lee y suena roto ya lo aparta la revisión de siempre (calidad.ts, `danado`). Tests: tests/napia-no-es-musica.test.ts.
import fs from 'node:fs'
import { errorLegible, sinAcceso } from '../analysis/errores.textos'
import { sniff } from '../extensions'
import { SinSonido } from '../probe'
import { SinAvance } from '../sinavance'

/** El archivo que bajó no es música por dentro. Se reconoce por el tipo. */
export class NoEsMusica extends Error {
  constructor(porque: string) { super(porque); this.name = 'NoEsMusica' }
}

/** Qué pasó cuando la revisión falló. */
export type Falla = 'noEsMusica' | 'ahora' | 'ilegible'

/** Lo que dice PAILA cuando el freno no deja abrir un archivo, en los dos idiomas (el error ya llega como ese texto). */
const NO_ABRE = new Set((['es', 'en'] as const).map((i) => errorLegible('Format not on whitelist', i)))
/** Lo que dicen ffmpeg y ffprobe cuando adentro no encuentran nada que leer (o le falta un pedazo). */
const NADA_QUE_LEER = /invalid data found|invalid argument|header missing|could not find codec parameters|failed to read frame size|end of file|moov atom not found|invalid frame header|error opening input|conversion failed|does not contain any stream/i

/** Cómo empiezan los formatos de música que `sniff` (core/extensions.ts) no conoce: WMA, APE, WavPack, TTA, DSD, AMR, W64 y RF64, y el AAC suelto. */
function otraMusica(b: Buffer): boolean {
  const s = b.toString('latin1', 0, 8)
  return b.readUInt32BE(0) === 0x3026b275 || /^(?:MAC |wvpk|TTA1|DSD |FRM8|RF64|riff|#!AMR)/.test(s) || (b[0] === 0xff && (b[1] & 0xf6) === 0xf0)
}

/** ¿El archivo empieza como alguno de los formatos de música que PAILA abre? (un tag ID3 adelante cuenta: es lo primero que llega de un MP3) */
export function empiezaComoMusica(file: string): boolean {
  if (sniff(file)) return true
  const fd = fs.openSync(file, 'r')
  try { const b = Buffer.alloc(16); fs.readSync(fd, b, 0, 16, 0); return otraMusica(b) } finally { fs.closeSync(fd) }
}

/** Qué pasó con un archivo cuya revisión falló con ese error. */
export function queFallo(e: unknown, file: string): Falla {
  const msg = String((e as Error)?.message ?? e)
  if (e instanceof NoEsMusica || e instanceof SinSonido || NO_ABRE.has(msg)) return 'noEsMusica'
  if (e instanceof SinAvance || sinAcceso(msg) || !NADA_QUE_LEER.test(msg)) return 'ahora'
  // ffmpeg no encontró nada que leer: ¿es un tema roto, o nunca fue un tema? Si ahora no se puede mirar el archivo, no se sabe
  try { return empiezaComoMusica(file) ? 'ilegible' : 'noEsMusica' } catch { return 'ahora' }
}

/** Si no se llega al archivo (lo tiene tomado el antivirus, todavía no está): cuántas veces se mira y cuánto se espera entre una y otra (ms). */
export const VECES_MIRAR = 3
export const ESPERA_MIRAR = 1500

/**
 * Corre la revisión de un archivo y dice cómo salió: `r`, lo que dijo; `noEsMusica`, que por dentro no es música; `fallo`, que no se
 * pudo revisar y por qué, en palabras (si no se llegó al archivo, antes se volvió a mirar), con su `error` (para `queFallo`).
 */
export async function mirar<R>(revisar: () => Promise<R>, esperaMs = ESPERA_MIRAR): Promise<{ r: R | null; noEsMusica: boolean; fallo: string | null; error?: unknown }> {
  for (let vez = 1; ; vez++) {
    try { return { r: await revisar(), noEsMusica: false, fallo: null } } catch (e) {
      const msg = String((e as Error)?.message ?? e)
      if (e instanceof NoEsMusica) return { r: null, noEsMusica: true, fallo: null }
      if (vez < VECES_MIRAR && sinAcceso(msg)) { await new Promise((r) => setTimeout(r, esperaMs)); continue }
      return { r: null, noEsMusica: false, fallo: errorLegible(msg), error: e }
    }
  }
}
