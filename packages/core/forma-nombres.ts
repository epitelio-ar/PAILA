// La forma en que ya están escritos tus nombres manda (el autor, 08/12: «dice que hay como 600 cambios disponibles en arreglar
// nombres y solo son los estrictos, que en muchos casos rompe con el estándar»). Si el artista ya está escrito letra por letra como
// su carpeta, o el título como su archivo ("Dancin (feat. Luvli).mp3"), las reglas de estilo (DJ y MC, feat.) no lo cambian: así lo
// elegiste vos, y cambiarlo rompería tus carpetas. Solo cuenta una mezcla elegida de mayúsculas y minúsculas: todo en minúscula o
// todo en mayúsculas ("se que no se", "ROCANROLES SIN DESTINO") no es una forma, es desorden (el autor, 08/12). Con Estricto
// (la regla "mayusculas") no se respeta nada: es estricto a propósito y va aparte, como "además N". Lo usan los pasos de Arreglar
// nombres (core/tidy-steps.ts `applyStyle`), que cuentan lo respetado aparte. Solo mira el texto: no lee nada del disco.
import type { TidyRule } from '@paila/shared/tidy-profiles'
import { cleanName } from './organizer'

/** Las reglas de estilo que no pisan la forma de tus archivos. Las demás arreglan algo roto o basura y van igual. */
export const RESPETAN_LA_FORMA: ReadonlySet<TidyRule> = new Set(['djmc', 'feat'])

/** ¿Es una mezcla elegida (mayúsculas en unas letras y no en otras)? Todo en minúscula o todo en mayúsculas, no. */
export const mezclaElegida = (s: string) => /\p{Lu}/u.test(s) && /\p{Ll}/u.test(s)

const NUMERO = /^(\d{1,3}|[A-Za-z]\d{1,2})\s*[-.]\s+/
const ANIO = /^(1[89]|20)\d\d - /

/** Cómo está escrito un dato en el lugar del archivo: el título en el nombre del archivo, el artista y el disco en las carpetas. */
export function formaEnElArchivo(rel: string, campo: 'artist' | 'title' | 'album'): string[] {
  const partes = rel.split('/')
  const archivo = partes.pop()!.replace(/\.[^./]*$/, '')
  if (campo === 'title') return [archivo, archivo.replace(NUMERO, '')]
  if (campo === 'album') return partes.map((p) => p.replace(ANIO, ''))
  return partes
}

/**
 * ¿Pasar de `hoy` a `nuevo` rompe cómo lo tenés escrito? Sí, si hoy es una mezcla elegida, coincide con el archivo o la carpeta y lo
 * nuevo no (lo que Windows no deja poner en un nombre se compara como lo escribe Organizar: "KAS:ST" es "KAS_ST").
 */
export function rompeTuForma(rel: string, campo: 'artist' | 'title' | 'album', hoy: string | null, nuevo: string): boolean {
  if (!hoy || hoy === nuevo || !mezclaElegida(hoy)) return false
  const forma = formaEnElArchivo(rel, campo)
  return forma.includes(cleanName(hoy)) && !forma.includes(cleanName(nuevo))
}
