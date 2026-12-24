// Huella del sonido: MD5 del audio ya decodificado (no del archivo). Si dos archivos tienen la misma huella, suenan
// idéntico bit a bit, aunque cambien los tags, la tapa o el contenedor. Es la prueba de que PAILA no tocó el audio.
import { correrFfmpeg } from './sinavance'

/**
 * Decodifica el primer audio del archivo a PCM de 32 bits (no recorta los de 24 bits) y devuelve su MD5.
 * Corre con prioridad baja. Si el archivo no se puede decodificar, tira un error con el último mensaje de ffmpeg; si dejó de
 * responder, `SinAvance` (core/sinavance.ts).
 */
export async function pcmHash(ffmpeg: string, file: string): Promise<string> {
  const falla = (code: number | null) => `ffmpeg terminó con código ${code}`
  const out = await correrFfmpeg(ffmpeg, ['-v', 'error', '-nostdin', '-i', file, '-map', '0:a:0', '-c:a', 'pcm_s32le', '-f', 'md5', '-'], falla)
  const md5 = out.match(/MD5=([0-9a-f]+)/i)?.[1]
  if (!md5) throw new Error(falla(0))
  return md5
}
