// El marco de la ventana: en qué solapa vive cada pantalla (Inicio, Tu música, Bandeja y Arreglar), las puertas de Arreglar y las
// herramientas. De acá salen la barra de arriba (Arriba.tsx), el costado (Sidebar.tsx), Arreglar (Arreglar.tsx) y la página Herramientas. Sin pantalla: se prueba solo (tests/pestanas.test.ts).
import { tr } from '@paila/shared/idioma'
import { LUGAR } from '@paila/shared/lugares'
import type { ParteArreglar } from '@paila/shared/arreglar-partes'
import type { IconName } from './icons'
import type { PageKey } from './nav'

export type SolapaId = 'inicio' | 'musica' | 'bandeja' | 'arreglar'
export interface Solapa { id: SolapaId; icon: IconName; label: string; help: string }

/** Las cuatro solapas de arriba, en orden. */
export const SOLAPAS: Solapa[] = [
  { id: 'inicio', icon: 'home', label: tr(LUGAR.inicio), help: tr({ es: 'Seguí escuchando, lo que llegó y tus playlists', en: 'Keep listening, what arrived and your playlists' }) },
  { id: 'musica', icon: 'note', label: tr(LUGAR.musica), help: tr({ es: 'Tus temas y tus playlists, para escuchar y mirar', en: 'Your tracks and your playlists, to listen to and browse' }) },
  { id: 'bandeja', icon: 'inbox', label: tr(LUGAR.bandeja), help: tr({ es: 'Lo que llegó y todavía no está en tu música', en: 'What arrived and is not in your music yet' }) },
  { id: 'arreglar', icon: 'wrench', label: tr(LUGAR.arreglar), help: tr({ es: 'Guardar lo que llegó, repetidos, lo que suena mal, nombres, tapas y carpetas', en: 'Put away what arrived, repeats, what sounds bad, names, covers and folders' }) },
]

/** La puerta de cada parte de Arreglar (ArreglarPuerta.tsx y ArreglarMal.tsx). */
export const PUERTA: Record<ParteArreglar, PageKey> = { llego: 'guardar', repetidos: 'repetidos', nombres: 'faltan', carpetas: 'lugar', mal: 'suenan' }
/** Las pantallas con todo el detalle de cada parte: el enlace al pie de su puerta. */
export const DETALLE: Record<ParteArreglar, PageKey[]> = { llego: ['organize'], repetidos: ['dups'], nombres: ['tidy', 'albums'], carpetas: ['organize'], mal: ['wishlist'] }
/** Lo demás de Arreglar, a la vista al pie. */
export const TAMBIEN: readonly PageKey[] = ['generos', 'space', 'silencios', 'sonido', 'servidor', 'comprimidos']
/** Todas las pantallas de Arreglar, sin repetir: la suya, «Arreglar todo junto», las puertas, los detalles y lo demás. */
export const ARREGLAR: readonly PageKey[] = [...new Set<PageKey>(['arreglar', 'ordenar', ...Object.values(PUERTA), ...Object.values(DETALLE).flat(), ...TAMBIEN])]
const DE_ARREGLAR: ReadonlySet<PageKey> = new Set(ARREGLAR)

/** El grupo «DJ» del costado: se ve solo con la «Vista de DJ» prendida. */
export const SOLO_DJ: ReadonlySet<PageKey> = new Set<PageKey>(['grilla', 'rekordbox', 'setbuilder'])
/** Las herramientas que están siempre a la vista en el costado; las demás, en «Todas». */
export const HERRAMIENTAS_A_MANO: readonly PageKey[] = ['carry', 'tracklist', 'volumen']
/** Las demás, en el orden de la página Herramientas (Herramientas.tsx). */
export const HERRAMIENTAS: readonly PageKey[] = ['requests', 'folderpl', 'separar', 'stats']
/** Lo que muestra el modo avanzado. */
export const AVANZADAS: readonly PageKey[] = ['inspector', 'cola', 'registro']

const DE_MUSICA: ReadonlySet<PageKey> = new Set<PageKey>(['library', 'discos', 'artistas', 'escuchando', 'ficha', 'disco', 'playlists'])

/** La solapa de una pantalla (null: las herramientas, lo de DJ, Historial, Papelera y Configuración, que se marcan en el costado). */
export function solapaDe(page: PageKey): SolapaId | null {
  if (page === 'home') return 'inicio'
  if (page === 'inbox') return 'bandeja'
  return DE_MUSICA.has(page) ? 'musica' : DE_ARREGLAR.has(page) ? 'arreglar' : null
}

/** El renglón de Herramientas o de DJ que se marca en el costado: el suyo, o «Todas» si no tiene. */
export function herramientaMarcada(page: PageKey): PageKey | null {
  if (HERRAMIENTAS_A_MANO.includes(page) || SOLO_DJ.has(page)) return page
  return page === 'herramientas' || HERRAMIENTAS.includes(page) || AVANZADAS.includes(page) ? 'herramientas' : null
}

/** Adónde lleva cada solapa. */
export const paginaDe = (id: SolapaId): PageKey => ({ inicio: 'home', musica: 'library', bandeja: 'inbox', arreglar: 'arreglar' } as const)[id]

/** Sin ningún tema, estas pantallas dicen «tu carpeta todavía no tiene música». La Bandeja no: por ahí entra el primero. */
export const pideMusica = (page: PageKey) => (DE_ARREGLAR.has(page) && page !== 'comprimidos') || page === 'volumen'
