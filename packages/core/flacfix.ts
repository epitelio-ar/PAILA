// Guardar tags con node-taglib-sharp, con el arreglo de un error suyo en FLAC sin relleno (lo usa core/tagio.ts).
import path from 'node:path'
import { ByteVector, type File } from 'node-taglib-sharp'

/**
 * Guardar, con un arreglo para un error de la librería de tags en FLAC: si el archivo no tiene relleno ("padding") y los tags
 * nuevos ocupan 1 a 3 bytes menos que los viejos, la librería calcula un relleno de tamaño negativo y falla ("Argument out
 * of range size must be a safe, positive JS integer"; uso real del 05/12, «Por lo Que Yo Te Quiero.flac»). Ese relleno se
 * pone en 0 solo mientras se guarda un FLAC: el bloque de tags queda unos bytes más grande y la librería corre el audio.
 */
export function saveFile(f: File) {
  if (path.extname(f.name).toLowerCase() !== '.flac') { f.save(); return }
  const fromSize = ByteVector.fromSize
  ByteVector.fromSize = (size: number, fill?: number) => fromSize.call(ByteVector, size < 0 && size > -4 ? 0 : size, fill)
  try { f.save() } finally { ByteVector.fromSize = fromSize }
}
