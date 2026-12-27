// El marco de la ventana: en qué solapa vive cada pantalla (Inicio, Tu música, Bandeja y Arreglar), las partes de Arreglar con su
// número y las herramientas. De acá salen la barra de arriba (Arriba.tsx), el costado (Sidebar.tsx), la columna de Arreglar
// (ColumnaArreglar.tsx) y la página Herramientas. Sin pantalla: se prueba solo (tests/pestanas.test.ts).
import { tr } from '@paila/shared/idioma'
import { LUGAR } from '@paila/shared/lugares'
import type { EstadoColeccion } from '@paila/shared/types'
import type { IconName } from './icons'
import type { PageKey } from './nav'
import type { ClaveEstado, Renglon } from './Estado.lista'

export type SolapaId = 'inicio' | 'musica' | 'bandeja' | 'arreglar'
export interface Solapa { id: SolapaId; icon: IconName; label: string; help: string }

/** Las cuatro solapas de arriba, en orden. */
export const SOLAPAS: Solapa[] = [
  { id: 'inicio', icon: 'home', label: tr(LUGAR.inicio), help: tr({ es: 'Cómo está tu colección y qué sigue', en: 'How your collection is doing and what comes next' }) },
  { id: 'musica', icon: 'note', label: tr(LUGAR.musica), help: tr({ es: 'Tus temas y tus playlists, para escuchar y mirar', en: 'Your tracks and your playlists, to listen to and browse' }) },
  { id: 'bandeja', icon: 'inbox', label: tr(LUGAR.bandeja), help: tr({ es: 'Lo que llegó y todavía no está en tu música', en: 'What arrived and is not in your music yet' }) },
  { id: 'arreglar', icon: 'wrench', label: tr(LUGAR.arreglar), help: tr({ es: 'Duplicados, nombres, géneros, tapas, carpetas, espacio y lo que suena mal', en: 'Repeats, names, genres, covers, folders, space and what sounds bad' }) },
]

/** Una parte de Arreglar: `claves` son las del estado de la colección (core/estado.ts) que le ponen el número. */
export interface Parte { page: PageKey; claves: ClaveEstado[] }

/** Las partes de Arreglar, en tres tramos: todo junto, lo que se ordena y lo que tiene que ver con cómo suenan los archivos. */
export const ARREGLAR: Parte[][] = [
  [{ page: 'ordenar', claves: [] }],
  [
    { page: 'dups', claves: ['repetidos'] }, { page: 'tidy', claves: ['nombres', 'internet'] }, { page: 'generos', claves: [] }, { page: 'albums', claves: ['tapas'] },
    { page: 'organize', claves: ['carpetas'] }, { page: 'space', claves: [] }, { page: 'silencios', claves: [] },
  ],
  [{ page: 'sonido', claves: [] }, { page: 'wishlist', claves: ['sonido'] }, { page: 'comprimidos', claves: [] }],
]
const DE_ARREGLAR: ReadonlySet<PageKey> = new Set(ARREGLAR.flat().map((p) => p.page))

/** Las pantallas que se ven solo con la «Vista de DJ» prendida. */
export const SOLO_DJ: ReadonlySet<PageKey> = new Set<PageKey>(['rekordbox', 'setbuilder', 'grilla'])
/** Las herramientas que están siempre a la vista en el costado; las demás, en «Todas». */
export const HERRAMIENTAS_A_MANO: readonly PageKey[] = ['carry', 'tracklist', 'volumen']
/** Las demás, en el orden de la página Herramientas (Herramientas.tsx). */
export const HERRAMIENTAS: readonly PageKey[] = ['requests', 'folderpl', 'separar', 'stats', 'rekordbox', 'grilla', 'setbuilder']
/** Lo que muestra el modo avanzado. */
export const AVANZADAS: readonly PageKey[] = ['inspector', 'cola', 'registro']

const DE_MUSICA: ReadonlySet<PageKey> = new Set<PageKey>(['library', 'discos', 'artistas', 'escuchando', 'ficha', 'disco', 'playlists'])

/** La solapa de una pantalla (null: las herramientas, Historial, Papelera y Configuración, que se marcan en el costado). */
export function solapaDe(page: PageKey): SolapaId | null {
  if (page === 'home') return 'inicio'
  if (page === 'inbox') return 'bandeja'
  return DE_MUSICA.has(page) ? 'musica' : DE_ARREGLAR.has(page) ? 'arreglar' : null
}

/** El renglón de Herramientas que se marca en el costado: el suyo, o «Todas» si no tiene. */
export function herramientaMarcada(page: PageKey): PageKey | null {
  if (HERRAMIENTAS_A_MANO.includes(page)) return page
  return page === 'herramientas' || HERRAMIENTAS.includes(page) || AVANZADAS.includes(page) ? 'herramientas' : null
}

/** La última parte de Arreglar que abriste: tocar la solapa vuelve ahí. */
const ULTIMA = 'paila.arreglar.ultima'
export function ultimaParte(): PageKey {
  try { const p = localStorage.getItem(ULTIMA) as PageKey | null; if (p && DE_ARREGLAR.has(p)) return p } catch { /* sin almacenamiento */ }
  return 'ordenar'
}
export function recordarParte(page: PageKey) {
  if (!DE_ARREGLAR.has(page)) return
  try { localStorage.setItem(ULTIMA, page) } catch { /* sin almacenamiento */ }
}

/** Adónde lleva cada solapa. */
export const paginaDe = (id: SolapaId): PageKey => ({ inicio: 'home', musica: 'library', bandeja: 'inbox', arreglar: ultimaParte() } as const)[id]

/**
 * Lo que se ve al lado de una parte de Arreglar: su número, una tilde si no falta nada, o `espera` si todavía no se sabe: PAILA lo está
 * mirando, o falta otra cosa antes (que siga el análisis). `dice`: lo mismo en palabras.
 */
export interface Marca { n: number | null; lista: boolean; espera?: 'mirando' | 'falta'; dice: string }
/** Sale del estado de la colección (el mismo del Inicio): acá no se cuenta nada. Con dos claves manda la primera que tenga algo para hacer. */
export function marcaDe(parte: Parte, estado: EstadoColeccion | null, lista: Renglon[]): Marca | null {
  if (!estado || !estado.total || !parte.claves.length) return null
  const rs = parte.claves.map((c) => lista.find((r) => r.clave === c)).filter((r): r is Renglon => !!r)
  if (!rs.length) return null
  const falta = rs.find((r) => r.como === 'falta')
  const cuenta = falta && falta.clave !== 'escuchar' ? estado.grupos[falta.clave].n : null
  // los duplicados que decide la persona y los temas que chocan con otro no son un pendiente de PAILA, pero tampoco es «listo»
  const aparte = rs.some((r) => r.como === 'hecho' && ((r.clave === 'repetidos' && (estado.grupos.repetidos.aparte ?? 0) > 0) || (r.clave === 'carpetas' && (estado.grupos.carpetas.chocan ?? 0) > 0)))
  const espera = cuenta == null ? rs.filter((r) => r.como === 'espera') : []
  return { n: cuenta, ...(espera.length ? { espera: espera.some((r) => r.mirando) ? 'mirando' as const : 'falta' as const } : {}), lista: !aparte && rs.every((r) => r.como === 'hecho'), dice: rs.map((r) => (rs.length > 1 ? `${r.titulo}: ${r.texto}` : r.texto)).join('\n') }
}

/** Sin ningún tema, estas pantallas dicen «tu carpeta todavía no tiene música». La Bandeja no: por ahí entra el primero. */
export const pideMusica = (page: PageKey) => (DE_ARREGLAR.has(page) && page !== 'comprimidos') || page === 'volumen'
