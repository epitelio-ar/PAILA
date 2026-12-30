// Los textos de la ventana principal, en castellano y en inglés (ver @paila/shared/idioma).
import { textos, cant } from '@paila/shared/idioma'
import { KINDS, type CollectionKind } from '@paila/shared/types'

export const T = textos({
  irInicio: { es: 'Ir al Inicio', en: 'Go to Home' },
  solapas: { es: 'Las partes de PAILA', en: 'The parts of PAILA' },
  esperan: { es: (k: number) => `${k === 1 ? 'Espera' : 'Esperan'} ${cant(k, 'cosa', 'cosas')}`, en: (k: number) => `${cant(k, 'thing', 'things')} waiting` },
  saltar: { es: 'Saltar al contenido', en: 'Skip to content' },
  enPausaDisco: { es: (d: string) => `En pausa: se desconectó ${d}`, en: (d: string) => `Paused: ${d} was disconnected` },
  enPausaNoEsta: { es: (f: string) => `En pausa: no se encuentra ${f}`, en: (f: string) => `Paused: can't find ${f}` },
  enPausaBateria: { es: 'En pausa (a batería)', en: 'Paused (on battery)' },
  enPausa: { es: 'En pausa', en: 'Paused' },
  enPausaPor: { es: (q: string) => `En pausa mientras ${q}`, en: (q: string) => `Paused while ${q}` },
  pausaSeparar: { es: 'se separa la voz', en: 'the vocals are separated' },
  pausaGrilla: { es: 'se analizan las grillas', en: 'the beat grids are analyzed' },
  pausaTrabajo: { es: 'PAILA hace otro trabajo', en: 'PAILA does another job' },
  pausaSigue: { es: 'Sigue sola cuando termina.', en: 'It continues on its own when that finishes.' },
  avance: { es: (a: string, b: string, pct: number) => `${a} de ${b} (${pct}%)`, en: (a: string, b: string, pct: number) => `${a} of ${b} (${pct}%)` },
  encontrados: { es: (a: number) => cant(a, 'archivo encontrado', 'archivos encontrados'), en: (a: number) => cant(a, 'file found', 'files found') },
  mirando: { es: (r: string) => ` · mirando ${r}`, en: (r: string) => ` · looking at ${r}` },
  seguir: { es: 'Seguir', en: 'Resume' },
  pausar: { es: 'Pausar', en: 'Pause' },
  deteniendo: { es: 'Deteniendo…', en: 'Stopping…' },
  detener: { es: 'Detener', en: 'Stop' },
  avisosMas: { es: (m: number) => `… y ${cant(m, 'aviso más', 'avisos más')}.`, en: (m: number) => `… and ${cant(m, 'more warning', 'more warnings')}.` },
  volver: { es: 'Volver', en: 'Back' },
  elegiTema: { es: 'Elegí un tema en «Tu música» para ver su ficha.', en: 'Pick a track in "Your music" to see its details.' },
  laPlaylist: { es: (nombre: string) => `la playlist «${nombre}»`, en: (nombre: string) => `the playlist "${nombre}"` },
  playlistVacia: { es: (nombre: string) => `«${nombre}» todavía no tiene temas para escuchar.`, en: (nombre: string) => `"${nombre}" has no tracks to play yet.` },
  tuBusqueda: { es: (q: string) => `tu búsqueda «${q}»`, en: (q: string) => `your search "${q}"` },
  todaBiblioteca: { es: 'toda tu música', en: 'all your music' },
  // «Todo», como el renglón de la barra: «Toda tu música» en Pendrive y celular son los temas de Música (3.050) y acá son todos los archivos (3.976)
  todaBibliotecaTitulo: { es: 'Todo', en: 'All' },
  tuEnergia: { es: 'Tu energía', en: 'Your energy' },
  inspeccionado: { es: 'El tema que inspeccionaste', en: 'The track you inspected' },
  yDesaparecidos: {
    es: (k: number) => ` · más ${cant(k, 'desaparecido', 'desaparecidos')} (${k === 1 ? 'ya no está' : 'ya no están'} en el disco)`,
    en: (k: number) => ` · plus ${k === 1 ? '1 missing track (no longer on disk)' : `${cant(k, 'missing track', 'missing tracks')} (no longer on disk)`}`,
  },
  temas: { es: 'Temas', en: 'Tracks' },
  soloN: { es: (k: number, q: string, f: string) => [cant(k, 'tema', 'temas') + (q ? ` con «${q}»` : ''), f].filter(Boolean).join(' · '), en: (k: number, q: string, f: string) => [cant(k, 'track', 'tracks') + (q ? ` with "${q}"` : ''), f].filter(Boolean).join(' · ') },
  verTodos: { es: 'Ver todos', en: 'See all' },
  masTip: { es: 'Las columnas, los que tienen un problema, guardar la vista y pasarla a Excel', en: 'Columns, tracks with a problem, save the view and send it to Excel' },
  aExcel: { es: 'A Excel', en: 'To Excel' },
  discos: { es: (n: number) => cant(n, 'disco', 'discos'), en: (n: number) => cant(n, 'album', 'albums') },
  temasPeso: { es: (n: number, discos: string, peso: string) => [cant(n, 'tema', 'temas'), discos, peso].filter(Boolean).join(' · '), en: (n: number, discos: string, peso: string) => [cant(n, 'track', 'tracks'), discos, peso].filter(Boolean).join(' · ') },
  hojaBusqueda: { es: (q: string) => `Búsqueda ${q}`, en: (q: string) => `Search ${q}` },
  hojaBiblioteca: { es: 'Tu música', en: 'Your music' },
  buscandoSolo: { es: 'Buscando solo en', en: 'Searching only in' },
  buscarEnTodo: { es: 'Buscar en toda tu música', en: 'Search all your music' },
  harmonicListo: { es: 'Listo: la playlist quedó ordenada por tono y BPM. Los temas sin tono ni BPM van al final.', en: 'Done: the playlist is now sorted by key and BPM. Tracks with no key or BPM go to the end.' },
  cerrar: { es: 'Cerrar', en: 'Close' },
  cargando: { es: (n: string) => `Cargando ${n} temas…`, en: (n: string) => `Loading ${n} tracks…` },
  soltar: { es: 'Soltá para revisar estos archivos en la Bandeja', en: 'Drop to check these files in the Inbox' },
})

/** Cómo se llama lo que muestra la tabla, igual en el costado, en el título, en el buscador y en la cola: la Música es «Temas». */
export const nombreLista = (k: CollectionKind | 'todo') => (k === 'musica' ? T.temas : k === 'todo' ? T.todaBibliotecaTitulo : KINDS[k].label)
