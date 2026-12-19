// Las pestañas que avanzan de izquierda a derecha (DECISIONES 01/11, opción D de docs/diseno/repensar-usabilidad.md): cada
// pantalla vive en una pestaña, y adentro las partes van en el orden en que conviene hacerlas. La barra de pestañas
// (Pestanas.tsx) y la barra lateral (Sidebar.tsx, que muestra las partes de la pestaña elegida) salen de acá.
import { tr } from '@paila/shared/idioma'
import type { IconName } from './icons'
import type { PageKey } from './nav'
import type { ClaveEstado } from './Estado.lista'

export type SeccionId = 'inicio' | 'musica' | 'ordenar' | 'sonido' | 'llevar'

export interface Seccion {
  id: SeccionId
  label: string
  help: string
  /** Las pantallas, en orden. Las de DJ se ven solo con las herramientas para DJ prendidas. */
  partes: PageKey[]
  /** Pantallas que son detalle de esta pestaña: la pestaña se ve marcada cuando estás en ellas, pero no tienen renglón en la barra
   * lateral (se llega desde un botón de la pestaña). */
  detalle?: PageKey[]
  /** Las partes del estado de la colección que dicen si la pestaña está hecha (sin partes: no muestra estado). */
  pasos: ClaveEstado[]
  /** Pestaña fija (sin número): lleva este ícono en vez del número del paso. */
  icono?: IconName
  /** La primera parte hace todo junto («Ordenar todo», «Sonido de un vistazo»): en la barra va arriba y sin número, y las demás
   * debajo de «Por partes», numeradas desde 1 (el autor, 12/12, D188: «1 Ordenar todo» parecía el primero de seis pasos). */
  todoJunto?: boolean
  /** Las partes repartidas en grupos con título («Armar», «Llevar»): no son pasos en orden, así que no llevan número. */
  grupos?: { titulo: string; partes: PageKey[] }[]
}

/** Las pantallas que se ven solo con la «Vista de DJ» prendida. Separar voz y Track ID salieron de acá el 13/12 (D200): le sirven
 * a cualquiera y viven en Herramientas. */
export const SOLO_DJ: ReadonlySet<PageKey> = new Set<PageKey>(['rekordbox', 'setbuilder', 'grilla'])

/** Las herramientas sueltas (MASTERPLAN-5, etapa 6): no son parte de ningún trabajo de las pestañas. Viven en un grupo plegado
 * de la barra lateral («Herramientas») y no marcan ninguna pestaña. «Espacio» salió de acá el 12/12 (D191): es la última parte de Ordenar. */
export const HERRAMIENTAS: readonly PageKey[] = ['tracklist', 'separar', 'grilla', 'stats', 'comprimidos']

/** Las pestañas que se ven solo con la «Vista de DJ» prendida: ninguna desde el 13/12 (D200: DJ dejó de ser pestaña y pasó a ser una
 * forma de ver; lo de cabina aparece dentro de «Playlists»). */
export const PESTANA_SOLO_DJ: ReadonlySet<SeccionId> = new Set<SeccionId>()

/** Inicio · Tu música · 1 Ordenar · 2 Sonido · 3 Playlists (barra A, el autor 13/12, D200). En Tu música las playlists se escuchan y
 * se miran; en la pestaña 3 se arman, se arreglan y se llevan. El id de la 3 sigue siendo 'llevar' (lo guardado no cambia). */
export const SECCIONES: Seccion[] = [
  { id: 'inicio', icono: 'home', label: tr({ es: 'Inicio', en: 'Home' }), help: tr({ es: 'PAILA escucha tu música y te cuenta cómo está: el estado y los problemas', en: 'PAILA listens to your music and tells you how it is: the status and the problems' }), partes: ['home'], pasos: ['escuchar'] },
  { id: 'musica', icono: 'note', label: tr({ es: 'Tu música', en: 'Your music' }), help: tr({ es: 'Tus temas y tus playlists para escuchar y mirar, y lo que suena', en: 'Your tracks and your playlists to listen to and browse, and what is playing' }), partes: ['library', 'escuchando'], pasos: [] },
  { id: 'ordenar', label: tr({ es: 'Ordenar', en: 'Organize' }), help: tr({ es: 'Todo lo que PAILA propone para tu música en una sola lista; abajo, lo mismo por lo que se arregla (duplicados, nombres y tags, géneros, tapas, carpetas y espacio), cada parte con lo suyo de internet', en: 'Everything PAILA suggests for your music in a single list; below, the same thing by what gets fixed (repeats, names and tags, genres, covers, folders and space), each part with its own internet lookup' }), todoJunto: true, partes: ['ordenar', 'dups', 'tidy', 'generos', 'albums', 'organize', 'space'], pasos: ['repetidos', 'internet', 'nombres', 'tapas', 'carpetas'] },
  { id: 'sonido', label: tr({ es: 'Sonido', en: 'Sound' }), help: tr({ es: 'Conseguir mejores copias de lo que suena mal (con NAPIA), el volumen parejo y los silencios', en: 'Get better copies of what sounds bad (with NAPIA), even volume and silences' }), todoJunto: true, partes: ['sonido', 'wishlist', 'inbox', 'volumen', 'silencios'], pasos: ['sonido'] },
  { id: 'llevar', label: tr({ es: 'Playlists', en: 'Playlists' }), help: tr({ es: 'Armar y arreglar tus playlists, y llevar tu música al celular, al pendrive o a otros programas', en: 'Build and fix your playlists, and take your music to your phone, a USB stick or other programs' }), partes: ['playlists', 'requests', 'setbuilder', 'carry', 'rekordbox'], detalle: ['folderpl'], pasos: [],
    grupos: [{ titulo: tr({ es: 'Armar', en: 'Build' }), partes: ['playlists', 'requests', 'setbuilder'] }, { titulo: tr({ es: 'Llevar', en: 'Take along' }), partes: ['carry', 'rekordbox'] }] },
]

/** Las pestañas que se ven (hoy todas: ninguna depende de la «Vista de DJ»). */
export const pestanasVisibles = (djTools: boolean) => SECCIONES.filter((s) => djTools || !PESTANA_SOLO_DJ.has(s.id))

/** La pestaña de una pantalla (null: Historial, Papelera, Configuración, las herramientas sueltas y el modo avanzado: no son pasos). La ficha va con Tu música. */
export function seccionDe(page: PageKey): Seccion | null {
  if (page === 'ficha') return SECCIONES.find((s) => s.id === 'musica')!
  return SECCIONES.find((s) => s.partes.includes(page) || s.detalle?.includes(page)) ?? null
}

/** Las partes que se ven de una pestaña. */
export const partesDe = (s: Seccion, djTools: boolean) => s.partes.filter((p) => djTools || !SOLO_DJ.has(p))

/** Las partes llevan número solo donde son pasos en orden: las pestañas numeradas (Ordenar, Sonido) con más de una parte. En
 * Inicio y en DJ no hay orden que seguir, y «Llevar» tiene una sola: ahí cada parte va con su ícono (antes decía «1 Inicio ·
 * 2 Centro de problemas» y «1 Llevar la música», números que no contaban nada; auditoría de diseño, 11/12). */
export const partesNumeradas = (s: Seccion, djTools: boolean) => !s.icono && !s.grupos && partesDe(s, djTools).length > 1

/** Cómo se dibuja la barra de una pestaña: la parte que hace todo junto (arriba, sin número) y las demás, con su número si hay un
 * orden que seguir. El número es el lugar dentro de «Por partes»: Duplicados es el 1, no el 2. */
export function barraDe(s: Seccion, djTools: boolean): { todo: PageKey | null; partes: { page: PageKey; num?: number; grupo?: string }[] } {
  const todas = partesDe(s, djTools), numeradas = partesNumeradas(s, djTools)
  const todo = s.todoJunto && todas.length > 1 ? todas[0] : null
  // `grupo`: el título que va arriba de la primera parte que se ve de cada grupo
  const grupo = (page: PageKey) => { const g = s.grupos?.find((x) => x.partes.includes(page)); return g && todas.find((p) => g.partes.includes(p)) === page ? g.titulo : undefined }
  return { todo, partes: todas.slice(todo ? 1 : 0).map((page, i) => ({ page, num: numeradas ? i + 1 : undefined, grupo: grupo(page) })) }
}

/** Hecha: todos sus pasos están hechos. Sin pasos, nunca se muestra como hecha. */
export const hecha = (s: Seccion, hechos: ReadonlySet<ClaveEstado>) => s.pasos.length > 0 && s.pasos.every((p) => hechos.has(p))

/** La última parte que abriste de cada pestaña: tocar la pestaña vuelve ahí (si no, a la primera). */
const ULTIMA = 'paila.seccion.ultima'
export function ultimaParte(s: Seccion, djTools: boolean): PageKey {
  const partes = partesDe(s, djTools)
  try { const p = (JSON.parse(localStorage.getItem(ULTIMA) ?? '{}') as Record<string, PageKey>)[s.id]; if (p && partes.includes(p)) return p } catch { /* sin almacenamiento */ }
  return partes[0]
}
export function recordarParte(page: PageKey) {
  const s = seccionDe(page)
  if (!s) return
  try { const m = JSON.parse(localStorage.getItem(ULTIMA) ?? '{}') as Record<string, PageKey>; m[s.id] = page; localStorage.setItem(ULTIMA, JSON.stringify(m)) } catch { /* sin almacenamiento */ }
}
