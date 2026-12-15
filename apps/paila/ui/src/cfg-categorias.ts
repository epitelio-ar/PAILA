// Las categorías de Configuración y sus bloques (14/12: «es una página eterna»). Configuración se arma como los ajustes de un
// programa serio: a la izquierda (en la barra lateral) 7 categorías por tarea; a la derecha, solo la elegida. Cada bloque guarda
// el ancla de siempre (`cfg-…`): Ctrl+K, el Chequeo y los avisos siguen llevando al mismo lugar. Sin pantalla: se prueba sola.
import { useSyncExternalStore } from 'react'
import { tr } from '@paila/shared/idioma'
import type { IconName } from './icons'
import { coincide } from './cfg-filtro'

export type CategoriaId = 'general' | 'musica' | 'sonido' | 'internet' | 'dj' | 'avanzado' | 'ayuda'

export interface Categoria { id: CategoriaId; label: string; help: string; icon: IconName }
/** Un bloque de ajustes: `palabras` suma lo que alguien buscaría y no está en el nombre (para el buscador). */
export interface Bloque { id: string; cat: CategoriaId; label: string; help: string; palabras?: string; soloDj?: boolean }

export const CATEGORIAS: Categoria[] = [
  { id: 'general', icon: 'gear', label: tr({ es: 'General', en: 'General' }), help: tr({ es: 'El idioma, cómo se ve PAILA y las actualizaciones', en: 'The language, how PAILA looks and updates' }) },
  { id: 'musica', icon: 'folder', label: tr({ es: 'Tu música', en: 'Your music' }), help: tr({ es: 'Tus discos y carpetas, los respaldos, la papelera y pasar PAILA a otra compu', en: 'Your disks and folders, backups, the trash and moving PAILA to another computer' }) },
  { id: 'sonido', icon: 'speaker', label: tr({ es: 'Análisis y sonido', en: 'Analysis and sound' }), help: tr({ es: 'Cómo escucha PAILA tu música y por dónde sale el sonido', en: 'How PAILA listens to your music and where the sound comes out' }) },
  { id: 'internet', icon: 'globe', label: tr({ es: 'Internet', en: 'Internet' }), help: tr({ es: 'Los servicios de donde salen los nombres, las tapas y los géneros, y sus claves', en: 'The services names, covers and genres come from, and their keys' }) },
  { id: 'dj', icon: 'headphones', label: tr({ es: 'DJ', en: 'DJ' }), help: tr({ es: 'La Vista de DJ (BPM, tono, grilla) y lo que va con ella', en: 'The DJ view (BPM, key, beat grid) and what goes with it' }) },
  { id: 'avanzado', icon: 'layers', label: tr({ es: 'Avanzado', en: 'Advanced' }), help: tr({ es: 'Lo que casi nadie toca: el diccionario de artistas, las teclas y el modo avanzado', en: 'What hardly anyone touches: the artist dictionary, keys and advanced mode' }) },
  { id: 'ayuda', icon: 'alert', label: tr({ es: 'Si algo anda mal', en: 'If something goes wrong' }), help: tr({ es: 'Revisar lo que le puede impedir andar a PAILA y mandar el diagnóstico', en: 'Check what can keep PAILA from working and send the diagnostics' }) },
]

export const BLOQUES: Bloque[] = [
  { id: 'cfg-pantalla', cat: 'general', label: tr({ es: 'Idioma y pantalla', en: 'Language and display' }), help: tr({ es: 'El idioma, el estilo (historieta o sobrio), el modo cabina y el recorrido', en: 'The language, the style (Comic or Studio), Booth mode and the tour' }), palabras: 'idioma language español english inglés estilo style historieta sobrio comic studio cabina booth letra grande recorrido tour pantalla display' }, // idioma-ok: palabras del buscador, no se ven
  { id: 'cfg-actualizaciones', cat: 'general', label: tr({ es: 'Actualizaciones', en: 'Updates' }), help: tr({ es: 'Qué versión tenés, qué hay de nuevo y buscar la próxima', en: "Which version you have, what's new and looking for the next one" }), palabras: 'version versión novedades update actualizar' }, // idioma-ok: palabras del buscador, no se ven
  { id: 'cfg-discos', cat: 'musica', label: tr({ es: 'Discos y carpetas', en: 'Disks and folders' }), help: tr({ es: 'Las carpetas de tu música: ajustar qué hay en cada una, abrirla, expulsar el disco o agregar otra', en: 'Your music folders: adjust what is in each one, open it, eject the disk or add another' }), palabras: 'disco disk carpeta folder expulsar eject agregar add usb externo' }, // idioma-ok: palabras del buscador, no se ven
  { id: 'cfg-respaldos', cat: 'musica', label: tr({ es: 'Respaldos', en: 'Backups' }), help: tr({ es: 'Lo que PAILA guarda antes de cambiar tus archivos, para poder volver atrás', en: 'What PAILA saves before changing your files, so you can go back' }), palabras: 'respaldo backup copia deshacer undo' }, // idioma-ok: palabras del buscador, no se ven
  { id: 'cfg-papelera', cat: 'musica', label: tr({ es: 'Papelera', en: 'Trash' }), help: tr({ es: 'Lo que sacás va a la papelera de PAILA y se puede restaurar; vaciarla es siempre a mano', en: "What you remove goes to PAILA's trash and can be restored; emptying it is always by hand" }), palabras: 'papelera trash borrar delete vaciar empty restaurar' }, // idioma-ok: palabras del buscador, no se ven
  { id: 'cfg-mudanza', cat: 'musica', label: tr({ es: 'Pasar a otra compu', en: 'Move to another computer' }), help: tr({ es: 'Llevar PAILA entero a otra compu o de Windows a Mac', en: 'Take all of PAILA to another computer, or from Windows to Mac' }), palabras: 'mudanza mover exportar importar computadora mac windows' }, // idioma-ok: palabras del buscador, no se ven
  { id: 'cfg-analisis', cat: 'sonido', label: tr({ es: 'Análisis', en: 'Analysis' }), help: tr({ es: 'Cuánto trabaja PAILA al escuchar tu música (Tranqui, Normal o A fondo) y si analiza sola, en segundo plano, los temas nuevos', en: 'How hard PAILA works while listening to your music (Easy, Normal or Full power) and whether it analyzes new tracks by itself, in the background' }), palabras: 'analizar analyze intensidad tranqui fondo noche flac dañado segundo plano' }, // idioma-ok: palabras del buscador, no se ven
  { id: 'cfg-reproductor', cat: 'sonido', label: tr({ es: 'Reproductor', en: 'Player' }), help: tr({ es: 'Por dónde sale el sonido y la alta fidelidad (el sonido llega a tu equipo sin que la compu lo cambie)', en: 'Where the sound goes and high fidelity (the sound reaches your gear without the computer changing it)' }), palabras: 'salida output placa auriculares parlantes alta fidelidad bit perfect exclusivo wasapi atajos' }, // idioma-ok: palabras del buscador, no se ven
  { id: 'cfg-internet', cat: 'internet', label: tr({ es: 'Servicios y claves', en: 'Services and keys' }), help: tr({ es: 'MusicBrainz, Deezer, Discogs, AudD y AcoustID: qué da cada uno y sus claves', en: 'MusicBrainz, Deezer, Discogs, AudD and AcoustID: what each one gives and their keys' }), palabras: 'clave key api token musicbrainz deezer discogs audd acoustid internet servicio' }, // idioma-ok: palabras del buscador, no se ven
  { id: 'cfg-dj', cat: 'dj', label: tr({ es: 'Vista de DJ', en: 'DJ view' }), help: tr({ es: 'Prender o apagar el BPM, el tono, los programas de DJ y armar un set', en: 'Turn BPM, key, DJ software and set building on or off' }), palabras: 'dj bpm tono key energia energía grilla cue' }, // idioma-ok: palabras del buscador, no se ven
  { id: 'cfg-bpm', cat: 'dj', soloDj: true, label: tr({ es: 'Rango de BPM por género', en: 'BPM range per genre' }), help: tr({ es: 'Entre qué BPM va cada género, para corregir el doble o la mitad', en: 'Which BPM each genre sits between, to fix double or half tempo' }), palabras: 'bpm tempo género genre doble mitad' }, // idioma-ok: palabras del buscador, no se ven
  { id: 'cfg-programas-dj', cat: 'dj', soloDj: true, label: tr({ es: 'Programas y equipos de DJ', en: 'DJ software and gear' }), help: tr({ es: 'La grilla, los cue points, traer de Rekordbox o Serato y la compatibilidad con tu equipo', en: 'The beat grid, cue points, bringing in from Rekordbox or Serato and compatibility with your gear' }), palabras: 'rekordbox serato traktor virtualdj engine grilla cue equipo cdj' }, // idioma-ok: palabras del buscador, no se ven
  { id: 'cfg-diccionario', cat: 'avanzado', label: tr({ es: 'Diccionario de artistas', en: 'Artist dictionary' }), help: tr({ es: 'Cómo se escribe cada artista (Balvin → J Balvin)', en: 'How each artist is spelled (Balvin → J Balvin)' }), palabras: 'artista nombre diccionario' }, // idioma-ok: palabras del buscador, no se ven
  { id: 'cfg-teclas', cat: 'avanzado', label: tr({ es: 'Teclas', en: 'Keys' }), help: tr({ es: 'Atajos de teclado para ir de una pantalla a otra', en: 'Keyboard shortcuts to go from one screen to another' }), palabras: 'atajo teclado shortcut tecla' }, // idioma-ok: palabras del buscador, no se ven
  { id: 'cfg-avanzado', cat: 'avanzado', label: tr({ es: 'Modo avanzado', en: 'Advanced mode' }), help: tr({ es: 'Pantallas para ver por dentro qué hace PAILA, y la prueba de la placa de video', en: 'Screens to see from the inside what PAILA does, and the graphics card test' }), palabras: 'avanzado inspeccionar cola registro placa video gpu' }, // idioma-ok: palabras del buscador, no se ven
  { id: 'cfg-notas', cat: 'avanzado', label: tr({ es: 'Notas de uso', en: 'Usage notes' }), help: tr({ es: 'Lo que anotaste con el botón Opinar', en: 'What you noted with the Feedback button' }), palabras: 'opinar nota feedback' }, // idioma-ok: palabras del buscador, no se ven
  { id: 'cfg-chequeo', cat: 'ayuda', label: tr({ es: 'Chequeo', en: 'Health check' }), help: tr({ es: 'Revisar lo que le puede impedir andar a PAILA, con el arreglo de cada cosa', en: 'Check what can keep PAILA from working, with the fix for each thing' }), palabras: 'chequeo revisar firewall permiso problema' }, // idioma-ok: palabras del buscador, no se ven
  { id: 'cfg-diagnostico', cat: 'ayuda', label: tr({ es: 'Diagnóstico', en: 'Diagnostics' }), help: tr({ es: 'Exportar el diagnóstico para mandárselo a quien te ayuda', en: 'Export the diagnostics to send to whoever helps you' }), palabras: 'diagnostico exportar ayuda error falla registro log creador' }, // idioma-ok: palabras del buscador, no se ven
]

export const bloque = (id: string) => BLOQUES.find((b) => b.id === id)
export const categoria = (id: CategoriaId) => CATEGORIAS.find((c) => c.id === id)!
/** La categoría donde vive un bloque (null: no es un bloque de Configuración). */
export const categoriaDe = (id: string): CategoriaId | null => bloque(id)?.cat ?? null
export const bloquesDe = (c: CategoriaId, dj: boolean) => BLOQUES.filter((b) => b.cat === c && (dj || !b.soloDj))

/** Buscar un ajuste en todas las categorías: el nombre, la ayuda, las palabras y (si se pasa) el texto que se ve en el bloque. */
export function buscarAjustes(q: string, dj: boolean, textoDe?: (id: string) => string): Bloque[] {
  if (!q.trim()) return []
  return BLOQUES.filter((b) => (dj || !b.soloDj) && coincide(`${categoria(b.cat).label} ${b.label} ${b.help} ${b.palabras ?? ''} ${textoDe?.(b.id) ?? ''}`, q))
}

/** La última categoría que abriste: Configuración vuelve ahí (se guarda en este equipo). */
const CLAVE = 'paila.cfg.categoria', EV = 'paila-cfg-categoria'
const valida = (c: unknown): c is CategoriaId => CATEGORIAS.some((x) => x.id === c)
export function categoriaGuardada(): CategoriaId {
  try { const c = localStorage.getItem(CLAVE); return valida(c) ? c : 'general' } catch { return 'general' }
}
export function elegirCategoria(c: CategoriaId) {
  try { localStorage.setItem(CLAVE, c) } catch { /* sin almacenamiento: dura hasta cerrar */ }
  actual = c
  window.dispatchEvent(new CustomEvent(EV))
}
let actual: CategoriaId | null = null
const leer = () => (actual ??= categoriaGuardada())
const suscribir = (f: () => void) => { window.addEventListener(EV, f); return () => window.removeEventListener(EV, f) }
/** La categoría elegida, compartida entre la barra lateral (la lista) y la pantalla (lo de adentro). */
export const useCategoria = () => useSyncExternalStore(suscribir, leer)

/** Llevar a un bloque: elige su categoría (la pantalla lo resalta al llegar, nav.ts). */
export function irABloque(id: string) { const c = categoriaDe(id); if (c) elegirCategoria(c) }
