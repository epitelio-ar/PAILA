// Los textos de Duplicados que arma el núcleo (fases, títulos de grupo, por qué están juntos y avisos), en castellano y
// en inglés (ver @paila/shared/idioma). Solo se muestran: nada de esto se escribe en los archivos ni se compara.
import { enEsteIdioma, idioma, ponerIdioma, textos, type Idioma } from '@paila/shared/idioma'
import './identidad/identidad.textos' // los motivos del módulo también quedan guardados con los grupos: se leen en el idioma de ahora

export const T = textos({
  // fases de la búsqueda
  buscandoIdenticos: { es: 'Buscando archivos idénticos…', en: 'Looking for identical files…' },
  comparando: { es: 'Comparando cómo suena cada tema…', en: 'Comparing how each track sounds…' },
  leyendoHuellas: { es: 'Leyendo la huella acústica de cada tema…', en: 'Reading the acoustic fingerprint of each track…' },
  buscandoParecidos: { es: 'Buscando los que suenan parecido…', en: 'Looking for tracks that sound alike…' },
  buscandoMismoTema: { es: 'Buscando el mismo tema en distintos archivos…', en: 'Looking for the same track in different files…' },
  armando: { es: 'Armando los grupos…', en: 'Putting the groups together…' },
  // por qué dos son versiones
  suenanDistinto: { es: 'mismo nombre y duración, pero suenan distinto', en: 'same name and length, but they sound different' },
  otraVersion: { es: 'mismo tema, otra versión', en: 'same track, another version' },
  compartenPedazo: {
    es: (s: number, moved: string) => `comparten un pedazo de ${s} s (una intro, un sample o un estribillo)${moved}`,
    en: (s: number, moved: string) => `they share a ${s} s piece (an intro, a sample or a chorus)${moved}`,
  },
  compartenAudio: { es: (s: number, moved: string) => `comparten ${s} s de audio${moved}`, en: (s: number, moved: string) => `they share ${s} s of audio${moved}` },
  corrido: { es: (s: number) => `, corrido ${s} s`, en: (s: number) => `, shifted ${s} s` },
  // avisos
  titulosDistintos: {
    es: 'Los títulos dicen temas distintos: puede haber un archivo mal nombrado (y quizás el otro tema no lo tenés). Escuchalos antes de elegir.',
    en: "The titles say they're different tracks: one file may be misnamed (and maybe you don't have the other track). Listen to them before you choose.",
  },
  muyCortos: {
    es: 'Son muy cortos para comparar cómo suenan: se juntaron por el nombre y la duración. Escuchalos antes de elegir.',
    en: "They're too short to compare how they sound: they were grouped by name and length. Listen to them before you choose.",
  },
  unoDuraMas: {
    es: (varios: boolean, s: string) => `${varios ? 'El más largo dura' : 'Uno dura'} ${s} más que ${varios ? 'el más corto' : 'el otro'} (la intro de un video, aplausos o silencio): escuchalos antes de elegir.`,
    en: (varios: boolean, s: string) => `${varios ? 'The longest one is' : 'One is'} ${s} longer than ${varios ? 'the shortest' : 'the other'} (a video intro, applause or silence): listen to them before you choose.`,
  },
  // por qué están juntos (un grupo puede tener varias razones)
  porArchivo: { es: 'hay copias idénticas, byte a byte', en: 'there are identical copies, byte for byte' },
  porAudio: { es: 'el mismo audio, bit a bit (cambian los tags, el nombre o el formato)', en: 'the same audio, bit for bit (only the tags, the name or the format change)' },
  porSonido: {
    es: 'suenan igual y duran lo mismo; PAILA no puede saber si es la misma versión',
    en: "they sound the same and are the same length; PAILA can't tell whether it's the same version",
  },
  // títulos de los grupos
  exact: { es: 'Idénticos', en: 'Identical' },
  quality: { es: 'Suenan igual', en: 'They sound the same' },
  // lo que core/identidad no da por el mismo, o no deja sacar sola (es parte de un disco): sin tildar, con su motivo
  probable: { es: 'Para mirar', en: 'To look at' },
  version: { es: 'Versiones (no son duplicados)', en: "Versions (they're not duplicates)" },
})

const en = <R>(i: Idioma, f: () => R): R => { const antes = idioma(); ponerIdioma(i); try { return f() } finally { ponerIdioma(antes) } }
/** Una frase guardada (un motivo o un aviso de un grupo), en el idioma de ahora. Si no se reconoce, queda como estaba. */
function frase(t: string): string {
  const d = enEsteIdioma(t)
  if (d !== t) return d
  // «comparten 44 s de audio», sin el «corrido N s» al final: el molde general no reconoce un dato vacío
  const s = /\d+/.exec(t)
  if (!s) return t
  for (const i of ['es', 'en'] as Idioma[]) for (const k of ['compartenAudio', 'compartenPedazo'] as const) {
    if (en(i, () => T[k](Number(s[0]), '')) === t) return T[k](Number(s[0]), '')
  }
  return t
}
/**
 * Los textos de un grupo de repetidos en el idioma de ahora. La lista queda guardada en la base (core/repetidos-guardados.ts) con
 * las palabras del idioma en que se buscó: con la app en inglés, los motivos seguían en castellano (recorrido del 11/12).
 */
export function grupoEnIdioma<G extends { level: string; label: string; why: string; warning: string | null }>(g: G): G {
  const titulo = (T as unknown as Record<string, unknown>)[g.level]
  return { ...g, label: typeof titulo === 'string' ? titulo : frase(g.label), why: g.why.split('; ').map(frase).join('; '), warning: g.warning && frase(g.warning) }
}
