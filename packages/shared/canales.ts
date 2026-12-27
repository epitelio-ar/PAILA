// Mono, estéreo o «casi mono» como dato MEDIDO de un tema (E179, paso 2): sale de cuánto se parecen el canal izquierdo y el derecho
// (`stereo_corr`, que ya calcula el análisis de calidad). Es lo que se midió en el sonido, no lo que dice el nombre: un tema que
// mide mono puede ser una grabación que salió en mono o una copia que perdió el estéreo, y eso no se sabe. Sin medición, null:
// no se inventa ni se manda a analizar nada; sale cuando ese tema se analice.
// Lo usan la ficha del tema y el módulo que contesta «¿son el mismo?» (core/identidad).
// Acá está también cómo se dice que una copia es otra mezcla que la tuya (`fraseMezcla`); quién lo decide: core/identidad/mezcla.ts.
import { textos } from './idioma'

/** Lo que se midió: los dos canales iguales, casi iguales o distintos. */
export type ClaseCanales = 'mono' | 'casi-mono' | 'estereo'

/** El análisis guarda el parecido redondeado a tres decimales: «1,000» es 0,9995 o más. */
const MONO = 0.9995
/** Los dos canales casi iguales: ni mono del todo ni un estéreo abierto (un vinilo mono pasado a dos canales, un estéreo muy angosto). */
const CASI = 0.99

/**
 * `canales`: los del archivo. `parecido`: la medición del análisis (null si no se midió o el archivo cambió después).
 * Con un solo canal no hace falta medir. Con más de dos, o sin medición, no se sabe.
 */
export function claseCanales(canales: number | null, parecido: number | null): ClaseCanales | null {
  if (canales === 1) return 'mono'
  if (canales !== 2 || parecido == null) return null
  return parecido >= MONO ? 'mono' : parecido >= CASI ? 'casi-mono' : 'estereo'
}

/** Qué cambia entre la mezcla del tuyo y la del nuevo, en ese orden. */
export type OtraMezcla = 'mono-estereo' | 'estereo-mono' | 'estereo-distinto'
const T = textos({
  'mono-estereo': { es: 'el tuyo mide mono y el nuevo, estéreo', en: 'yours measures mono and the new one, stereo' },
  'estereo-mono': { es: 'el tuyo mide estéreo y el nuevo, mono', en: 'yours measures stereo and the new one, mono' },
  'estereo-distinto': { es: 'el estéreo del nuevo no es como el del tuyo', en: "the new one's stereo isn't like yours" },
  puede: { es: (m: string) => `Puede ser otra mezcla: ${m}`, en: (m: string) => `It may be another mix: ${m}` },
})
/** Solo qué cambia, para ponerlo entre paréntesis: «el tuyo mide mono y el nuevo, estéreo». */
export const queCambia = (m: OtraMezcla): string => T[m]
/** El motivo, en una frase sin punto: «Puede ser otra mezcla: el tuyo mide mono y el nuevo, estéreo». */
export const fraseMezcla = (m: OtraMezcla): string => T.puede(T[m])
