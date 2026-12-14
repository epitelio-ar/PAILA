// Buscar un tema de la biblioteca de prueba por su nombre, sin sorpresas. Muchos tests lo buscaban con
// `rel.endsWith('a.mp3')`, que también agarra «Cabina/con grilla.mp3» y «Repetidos/copia.mp3»: cuál salía dependía del orden en
// que el escaneo los había anotado, y con la PC cargada ese orden cambia (por eso tests/choques.test.ts fallaba en las corridas
// completas y pasaba solo, 12/12). Acá el nombre tiene que ser la ruta entera o sus últimas carpetas enteras, y si hay dos
// que cumplen o ninguno, se dice cuál es el problema en vez de devolver cualquiera.
import type { Library } from '@paila/core/library'

/** El número del tema cuya ruta (relativa a su carpeta raíz) es `nombre` o termina en `/nombre`. */
export function idDe(lib: Pick<Library, 'tracks'>, nombre: string): number {
  const rutas = lib.tracks().map((r) => [r[0] as number, String(r[2]).replace(/\\/g, '/')] as const)
  const son = rutas.filter(([, rel]) => rel === nombre || rel.endsWith(`/${nombre}`))
  if (son.length === 1) return son[0][0]
  const cuales = (son.length ? son : rutas).map(([, rel]) => rel).join(', ')
  throw new Error(son.length ? `«${nombre}» nombra a ${son.length} temas (${cuales}): pedilo con su carpeta` : `No hay ningún tema «${nombre}». Están: ${cuales}`)
}
