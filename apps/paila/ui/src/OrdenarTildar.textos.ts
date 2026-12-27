// Los textos de lo que Ordenar muestra aparte para mirar de a uno y de los renglones juntos (OrdenarGrupos.tsx, ordenarTildar.ts).
import { cant, textos } from '@paila/shared/idioma'

export const TT = textos({
  mirarTitulo: {
    es: (k: number) => `Para mirar de a uno (${k}): cambian letras o sacan un artista`,
    en: (k: number) => `To check one by one (${k}): they change letters or drop an artist`,
  },
  mirarTip: {
    es: 'Estos nombres vienen de internet y no cambian solo acentos, mayúsculas o signos: cambian alguna letra (puede ser otra canción, o un nombre mal escrito allá) o sacan a uno de los artistas. Ningún botón los tilda juntos: mirá cada uno y tildá el que esté bien.',
    en: 'These names come from the internet and do not change only accents, capitals or punctuation: they change some letter (it may be another song, or a name misspelled over there) or drop one of the artists. No button ticks them together: look at each one and tick the ones that are right.',
  },
  mirarAparte: {
    es: (k: number) => (k === 1 ? 'y 1 para mirar aparte, abajo' : `y ${k} para mirar de a uno, abajo`),
    en: (k: number) => (k === 1 ? 'and 1 to check separately, below' : `and ${k} to check one by one, below`),
  },
  letras: { es: 'cambia letras', en: 'changes letters' },
  artista: { es: 'saca un artista', en: 'drops an artist' },
  varios: { es: (k: number) => cant(k, 'tema', 'temas'), en: (k: number) => cant(k, 'track', 'tracks') },
  verTemas: { es: 'ver cuáles', en: 'see which' },
  ocultarTemas: { es: 'ocultar', en: 'hide' },
})
