// D137 (14/12): el texto de la corrección del año, el mismo en «Disco, año y pista», en Ordenar y en Cambios pendientes. Un tema que
// ya tiene año y MusicBrainz dice que salió antes (las remasterizaciones y las recopilaciones traen el año de la reedición): se ofrece
// sin tildar (core/musicbrainz.ts, correccionDeAnio; core/changes-nota.ts).
import { textos } from './idioma'

const T = textos({
  etiqueta: { es: 'Año original', en: 'Original year' },
  valor: { es: (original: string, tuyo: string) => `${original} (el tuyo dice ${tuyo})`, en: (original: string, tuyo: string) => `${original} (yours says ${tuyo})` },
  tip: {
    es: 'Según MusicBrainz (una base de datos musical abierta), este tema salió antes del año que tiene. Pasa con las remasterizaciones y las recopilaciones, que traen el año de la reedición. No se cambia solo: si lo tildás, se pone el año original; si no, queda el tuyo. Se puede deshacer desde el Historial.',
    en: 'According to MusicBrainz (an open music database), this track came out before the year it has. It happens with remasters and compilations, which carry the year of the reissue. It is not changed on its own: if you tick it, the original year is set; if not, yours stays. It can be undone from the History.',
  },
})

/** «Año original: 1982 (el tuyo dice 2008)». */
export const textoAnioOriginal = (original: string, tuyo: string) => `${T.etiqueta}: ${T.valor(original, tuyo)}`
/** En dos partes, para la tabla de «Disco, año y pista»: «Año original» arriba y «1982 (el tuyo dice 2008)» abajo. */
export const partesAnioOriginal = (original: string, tuyo: string) => ({ etiqueta: T.etiqueta, valor: T.valor(original, tuyo) })
/** La explicación (el ⓘ). */
export const tipAnioOriginal = () => T.tip
