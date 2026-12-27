// Qué hacer con un ZIP de la Bandeja que no se pudo abrir (core/inbox.ts), según por qué no abrió (core/causas.ts), y qué se dice de un
// archivo que ya es un tema de tu música, en castellano y en inglés.
import { textos } from '@paila/shared/idioma'
import type { Causa } from './causas'

const T = textos({
  otroPrograma: { es: 'Abrilo con otro programa y dejá los temas en la Bandeja.', en: 'Open it with another program and leave the tracks in the Inbox.' },
  bajalo: { es: 'Bajalo de nuevo.', en: 'Download it again.' },
  sueltalo: { es: 'Cerrá ese programa y PAILA lo abre.', en: 'Close that program and PAILA will open it.' },
  haceLugar: { es: 'Hacé lugar y PAILA lo abre.', en: 'Free up some room and PAILA will open it.' },
  miraElDisco: { es: 'Fijate que el disco esté bien enchufado.', en: 'Check that the disk is properly plugged in.' },
  nose: { es: 'Probá abrirlo con otro programa o bajalo de nuevo.', en: 'Try opening it with another program, or download it again.' },
  dejo: { es: 'PAILA ya no prueba cada rato.', en: 'PAILA is no longer trying every so often.' },
  yaEsTuyo: { es: 'Este archivo ya es un tema de tu música: la Bandeja no lo toca.', en: 'This file is already a track in your music: the Inbox leaves it alone.' },
  pareceCopia: {
    es: (n: string) => `Parece una copia exacta de "${n}", un tema de tu música (pesa lo mismo y tiene la misma fecha), y en este disco PAILA no puede comprobar que sea otro archivo: por las dudas, la Bandeja no lo toca.`,
    en: (n: string) => `It looks like an exact copy of "${n}", a track in your music (same size, same date), and on this drive PAILA can't make sure it's a different file: to be safe, the Inbox leaves it alone.`,
  },
})

const QUE: Partial<Record<Causa, keyof typeof T>> = {
  clave: 'otroPrograma', formato: 'otroPrograma', roto: 'bajalo', tomado: 'sueltalo', 'sin-lugar': 'haceLugar', 'sin-respuesta': 'miraElDisco', danado: 'miraElDisco',
}
export const consejoZip = (c: Causa) => T[QUE[c] ?? 'nose']
export const dejoZip = () => ` ${T.dejo}`
/** Un archivo que ya tiene su lugar en tu música (core/mismo-archivo.ts) no es una llegada: ni se compara, ni se propone, ni se mueve. */
export const yaEsTuyo = () => T.yaEsTuyo
/** Por qué la Bandeja no toca este archivo: es un tema tuyo, o no se pudo comprobar que no lo sea (`seguro: false`) y entonces se dice eso, no que es tuyo. */
export const motivoTuyo = (t: { rel: string; seguro: boolean }) => (t.seguro ? T.yaEsTuyo : T.pareceCopia(t.rel.split('/').pop() ?? t.rel))
