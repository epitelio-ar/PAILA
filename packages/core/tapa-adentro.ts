// La tapa que tiene adentro un archivo de música, como bytes (core/covers.ts: medirla, compararla y copiarla a los temas del disco
// que no tienen). null = no tiene o no se puede leer.
import path from 'node:path'
import { readCover } from './tagio'
import { imageInfo, type ImageInfo } from './coverstore'
import { sameCover } from './coversimilar'

/** Los bytes de la tapa de adentro; tira si la librería de tags no puede abrir el archivo. */
export function bytesDeTapa(file: string | null): Buffer | null {
  const c = file ? readCover(file) : null
  return c ? Buffer.from((JSON.parse(c) as { data: string }).data, 'base64') : null
}

/** La tapa de adentro con su tipo y tamaño, o null (sin tapa, ilegible o un formato de imagen raro). */
export function tapaDeAdentro(file: string | null): { bytes: Buffer; info: ImageInfo } | null {
  try {
    const bytes = bytesDeTapa(file), info = bytes ? imageInfo(bytes) : null
    return bytes && info ? { bytes, info } : null
  } catch { return null }
}

/** ¿La imagen se parece a la tapa que tiene adentro el tema? Si no se puede comparar, no (core/coversimilar.ts). */
export function seParece(file: string | null, image: Uint8Array, ffmpeg: string | null): boolean {
  const inside = tapaDeAdentro(file)?.bytes ?? null
  return !!ffmpeg && !!inside && sameCover(ffmpeg, image, inside) === true
}

/** Un tema por carpeta (para el cover.jpg: en un disco doble, uno en cada CD); los que no se encuentran se saltean. */
export function unoPorCarpeta(ids: number[], pathOf: (id: number) => string | null): number[] {
  const dirs = new Set<string>(), out: number[] = []
  for (const id of ids) {
    const file = pathOf(id), dir = file ? path.dirname(file) : null
    if (dir && !dirs.has(dir)) { dirs.add(dir); out.push(id) }
  }
  return out
}
