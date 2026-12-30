// Mapa de la navegación: una sola lista con las pantallas, su ícono y su ayuda. La barra lateral y App.tsx la usan.
import { tr } from '@paila/shared/idioma'
import { LUGAR } from '@paila/shared/lugares'
import type { IconName } from './icons'
import { pedirPestanaNombres, pedirTapas, pestanaDe, pestanaNombresDe } from './albumsPestana'
import { BLOQUES, irABloque } from './cfg-categorias'

export type PageKey =
  | 'home' | 'escuchando' | 'library' | 'discos' | 'artistas' | 'stats'
  | 'arreglar' | 'guardar' | 'repetidos' | 'faltan' | 'lugar' | 'suenan'  // Arreglar y sus cinco puertas (marco.ts, PUERTA)
  | 'ordenar' | 'tidy' | 'generos' | 'dups' | 'organize'
  | 'requests' | 'inbox' | 'wishlist' | 'albums' | 'volumen' | 'space'
  | 'playlists' | 'rekordbox' | 'setbuilder' | 'separar' | 'grilla' | 'folderpl' | 'trash' | 'history' | 'settings'
  | 'carry' | 'tracklist' | 'comprimidos'
  | 'servidor'  // ¿se va a ver bien en Plex, Jellyfin o Navidrome? (Servidor.tsx)
  | 'herramientas'  // la lista de todas las herramientas (Herramientas.tsx)
  | 'silencios'  // recortar silencios (en Sonido y desde «Cómo está tu colección»)
  | 'sonido'  // Sonido, una sola historia (MASTERPLAN-5, etapa 5): suena mal → NAPIA → llegó → aplicar
  | 'ficha'  // la ficha de un tema en grande (desde el panel o desde Escuchando)
  | 'disco'  // la pantalla de un disco o de un artista (PaginaDisco.tsx; se abre tocando un disco o un artista en cualquier lado)
  | 'muestrario'  // pantalla oculta de desarrollo (solo con Ctrl+Mayús+M; no está en la barra ni en Ctrl+K, el autor 05/12)
  | 'inspector' | 'cola' | 'registro'  // el modo avanzado (avanzado.ts)

export interface NavItem { page: PageKey; label: string; icon: IconName; help: string }

/** Lo de arriba de todo. */
export const NAV_TOP: NavItem[] = [
  { page: 'home', label: tr(LUGAR.inicio), icon: 'home', help: tr({ es: 'Seguí escuchando, lo que llegó, tus últimos discos y tus playlists', en: 'Keep listening, what arrived, your latest albums and your playlists' }) },
  { page: 'discos', label: tr({ es: 'Discos', en: 'Albums' }), icon: 'disc', help: tr({ es: 'Todos tus discos con su tapa: tocá uno para ver sus temas y escucharlo', en: 'All your albums with their covers: click one to see its tracks and play it' }) },
  { page: 'artistas', label: tr({ es: 'Artistas', en: 'Artists' }), icon: 'user', help: tr({ es: 'Tus artistas: tocá uno para ver sus discos y sus temas', en: 'Your artists: click one to see its albums and tracks' }) },
  { page: 'escuchando', label: tr({ es: 'Escuchando', en: 'Now playing' }), icon: 'play', help: tr({ es: 'Lo que suena, en grande: la tapa, la forma de onda y la cola', en: "What's playing, big: the cover, the waveform and the queue" }) },
  // "Estadísticas" (antes "Tu colección"): "colección" ya nombra a Música, Producción, Inéditos… (DECISIONES, 24/10)
  { page: 'stats', label: tr({ es: 'Estadísticas', en: 'Stats' }), icon: 'chart', help: tr({ es: 'Tu música por década, género y formato, los artistas con más discos y cuánto está en calidad de CD o mejor', en: 'Your music by decade, genre and format, the artists with the most albums, and how much is CD quality or better' }) },
  { page: 'space', label: tr({ es: 'Espacio', en: 'Space' }), icon: 'pie', help: tr({ es: 'Qué ocupa el disco, coloreado por calidad; archivos que no son música; cuánto lugar se puede hacer sin perder calidad (WAV → FLAC) y los formatos que casi nada lee', en: "What's taking up the disk, colored by quality; files that aren't music; how much room you can make without losing quality (WAV → FLAC) and the formats hardly anything reads" }) },
]

/** Arreglar y sus puertas: Ctrl+K las encuentra por lo que hacen. */
export const NAV_ARREGLAR: NavItem[] = [
  { page: 'arreglar', label: tr(LUGAR.arreglar), icon: 'wrench', help: tr({ es: 'Lo que PAILA te propone, y qué te molesta: repetidos, lo que suena mal, nombres y tapas, o carpetas', en: 'What PAILA suggests, and what bothers you: repeats, what sounds bad, names and covers, or folders' }) },
  { page: 'guardar', label: tr({ es: 'Guardar lo que llegó', en: 'Put away what arrived' }), icon: 'inbox', help: tr({ es: 'Lo que pasó a tu música y está en Recibidos: a la carpeta de cada artista y disco', en: 'What went into your music and is in Recibidos: to the folder of each artist and album' }) },
  { page: 'repetidos', label: tr({ es: 'Temas repetidos', en: 'Repeated tracks' }), icon: 'copy', help: tr({ es: 'Escuchar los que se repiten y elegir con cuál quedarte', en: 'Listen to the repeated ones and choose which to keep' }) },
  { page: 'faltan', label: tr({ es: 'Faltan nombres o tapas', en: 'Names or covers missing' }), icon: 'wand', help: tr({ es: 'Completar lo vacío y corregir lo que está mal escrito, por disco', en: "Fill in what's empty and fix what's misspelled, by album" }) },
  { page: 'lugar', label: tr({ es: 'Cada tema a su carpeta', en: 'Each track to its folder' }), icon: 'tree', help: tr({ es: 'Los temas que están fuera de su carpeta, con el lugar adonde irían', en: 'The tracks that are out of their folder, with the place they would go' }) },
  { page: 'suenan', label: tr({ es: 'Los que suenan mal', en: 'The ones that sound bad' }), icon: 'heart', help: tr({ es: 'Por disco, con su nota, para buscar mejores copias con NAPIA', en: 'By album, with their grade, to look for better copies with NAPIA' }) },
]

/** Las pantallas con su nombre, ícono y ayuda, agrupadas por lo que tratan. Dónde se ve cada una en la ventana (solapa, Arreglar o
 * Herramientas) lo dice marco.ts; Ctrl+K las encuentra a todas. */
export const NAV_GROUPS: { id: string; title: string; items: NavItem[] }[] = [
  {
    id: 'order', title: tr({ es: 'Ordenar', en: 'Organize' }),
    items: [
      { page: 'ordenar', label: tr(LUGAR.ordenar), icon: 'wand', help: tr({ es: 'Todo lo que PAILA propone para tu música (duplicados, nombres, internet, tapas y carpetas) en una sola lista, con lo dudoso aparte y un solo Aplicar', en: 'Everything PAILA suggests for your music (repeats, names, internet, covers and folders) in a single list, with the doubtful things apart and a single Apply' }) },
      { page: 'tidy', label: tr(LUGAR.nombres), icon: 'wand', help: tr({ es: 'Completa tags y limpia nombres de toda la Música, con lo que PAILA deduce y los nombres oficiales de internet (MusicBrainz, Deezer, Discogs, AcoustID); también el disco, el año y el número de pista. Con vista previa', en: 'Fills in tags and cleans up names across your whole Music, with what PAILA works out and the official names from the internet (MusicBrainz, Deezer, Discogs, AcoustID); also the album, the year and the track number. With a preview' }) },
      { page: 'generos', label: tr({ es: 'Géneros', en: 'Genres' }), icon: 'sparkle', help: tr({ es: 'El género de los temas que no lo tienen, desde Discogs y MusicBrainz, con varios por tema si querés; y el mismo género escrito de dos formas', en: 'The genre of tracks that have none, from Discogs and MusicBrainz, with several per track if you want; and the same genre written two ways' }) },
      { page: 'dups', label: tr(LUGAR.duplicados), icon: 'copy', help: tr({ es: 'El mismo archivo o el mismo tema repetido: te quedás con el mejor', en: 'The same file or the same track more than once: you keep the best one' }) },
      { page: 'organize', label: tr({ es: 'Carpetas', en: 'Folders' }), icon: 'tree', help: tr({ es: 'Acomoda tu Música en carpetas según los tags, con vista previa y deshacer', en: 'Arranges your Music into folders based on the tags, with a preview and undo' }) },
      { page: 'albums', label: tr({ es: 'Tapas', en: 'Covers' }), icon: 'disc', help: tr({ es: 'Tapas en buena resolución para cada disco (las busca en internet) y qué temas le faltan a cada disco', en: 'Good-resolution covers for each album (looked up on the internet) and which tracks each album is missing' }) },
      { page: 'servidor', label: tr(LUGAR.servidor), icon: 'hdd', help: tr({ es: 'Qué le falta a tu Música para verse bien en un servidor de tu casa (Plex, Jellyfin, Navidrome): datos, carpetas y tapas', en: 'What your Music is missing to look good on a server at home (Plex, Jellyfin, Navidrome): details, folders and covers' }) },
      { page: 'comprimidos', label: tr({ es: 'ZIP y RAR', en: 'ZIP and RAR' }), icon: 'folder', help: tr({ es: 'La música que tenés guardada en .zip o .rar sin abrir: verla, escucharla y analizarla sin descomprimir todo, y sacarla a una carpeta al lado (con deshacer)', en: 'The music you keep in unopened .zip or .rar files: see it, listen to it and analyze it without unpacking everything, and extract it to a folder next to it (with undo)' }) },
    ],
  },
  {
    // "Mejorar el sonido" (antes "Mejorar la calidad"): además de conseguir mejores versiones, tiene el volumen y los silencios.
    // El camino conseguir → Bandeja va primero, en el orden en que se usa (DECISIONES, 24/10).
    id: 'quality', title: tr({ es: 'Sonido', en: 'Sound' }),
    items: [
      { page: 'sonido', label: tr(LUGAR.sonido), icon: 'speaker', help: tr({ es: 'Lo que suena mal, lo que te falta y lo que llegó, en un solo lugar: se lo mandás a NAPIA, ves cómo baja y aplicás sin cambiar de ventana', en: "What sounds bad, what you're missing and what arrived, in one place: you send it to NAPIA, watch it download and apply without switching windows" }) },
      { page: 'wishlist', label: tr(LUGAR.mejorar), icon: 'heart', help: tr({ es: 'Los temas que tenés en mala calidad y conviene conseguir mejores, para mandar a NAPIA o exportar en .txt o .csv. Desde qué nota cuenta como mala lo elegís ahí', en: 'The tracks you have in poor quality that are worth getting in better versions, to send to NAPIA or export as .txt or .csv. You choose there from which grade a track counts as poor' }) },
      { page: 'inbox', label: tr(LUGAR.bandeja), icon: 'inbox', help: tr({ es: 'Lo que te llegó: qué es nuevo, qué mejora lo que tenés y qué ya tenés. Desde acá lo pasás a tu música', en: 'What arrived: what is new, what improves what you have and what you already have. From here you move it to your music' }) },
      { page: 'volumen', label: tr({ es: 'Volumen parejo', en: 'Even volume' }), icon: 'waves', help: tr({ es: 'Que todos tus temas suenen al mismo volumen en los reproductores que lo usan (ReplayGain), sueltos o en disco. Solo se guarda un dato en el tag: el sonido no se toca', en: "Make all your tracks play at the same volume in players that support it (ReplayGain), single tracks or whole albums. Only a value is saved in the tag: the sound itself isn't touched" }) },
      { page: 'silencios', label: tr(LUGAR.silencios), icon: 'scissors', help: tr({ es: 'Que tus temas no tarden en arrancar ni queden callados al final: PAILA corta el silencio largo, sin perder calidad y con vista previa', en: "So your tracks don't take long to start or stay silent at the end: PAILA cuts the long silence, without losing quality and with a preview" }) },
    ],
  },
  {
    id: 'carry', title: tr({ es: 'Playlists', en: 'Playlists' }),
    items: [
      { page: 'requests', label: tr({ es: 'Traer una lista', en: 'Bring in a list' }), icon: 'import', help: tr({ es: 'Una playlist de otro programa o página (un .csv, un .m3u o una lista en texto): PAILA la arma con lo que tenés y lo que falta queda anotado con la lista, para conseguirlo', en: "A playlist from another program or website (a .csv, an .m3u or a plain-text list): PAILA builds it from what you have, and what's missing is noted down with the list, so you can get it" }) },
      { page: 'folderpl', label: tr({ es: 'Carpetas → Playlists', en: 'Folders → Playlists' }), icon: 'folder', help: tr({ es: 'Convierte las carpetas que usás como playlist (una fiesta, una fecha) en playlists de verdad, sin mover ni copiar archivos', en: 'Turns the folders you use as playlists (a party, a date) into real playlists, without moving or copying files' }) },
      { page: 'carry', label: tr(LUGAR.pendrive), icon: 'send', help: tr({ es: 'Copiar una playlist, un disco, los temas que elijas o toda tu música a un pendrive, al celular o a una carpeta: dice si entra, y convierte lo que haga falta', en: 'Copy a playlist, an album, the tracks you choose or all your music to a USB stick, your phone or a folder: it says whether it fits, and converts what is needed' }) },
    ],
  },
  {
    // "DJ y producción" (antes "Para DJs"): el mismo nombre que el interruptor que lo muestra. Separar voz vive solo acá:
    // es para uno o pocos temas, sin atajo desde el tema (el autor, 24/10).
    id: 'dj', title: tr({ es: 'Vista de DJ', en: 'DJ view' }),
    items: [
      // "Programas de DJ" (antes "Rekordbox y cabina"): ya trae y lleva a cinco programas, no solo a Rekordbox
      { page: 'grilla', label: tr(LUGAR.grilla), icon: 'compas', help: tr({ es: 'Analizar la grilla (las marcas de cada golpe) y los cues sugeridos de los temas que elijas. Quedan en PAILA y viajan al exportar a los programas de DJ', en: 'Analyze the beat grid (the marks of every beat) and the suggested cues of the tracks you choose. They stay in PAILA and travel when you export to DJ software' }) },
      { page: 'rekordbox', label: tr({ es: 'Programas de DJ', en: 'DJ software' }), icon: 'headphones', help: tr({ es: 'Compatibilidad con tu equipo, traer lo de Rekordbox y Serato, y exportar a Rekordbox, Traktor, Serato, VirtualDJ o Engine DJ', en: "Compatibility with your gear, bring in what's in Rekordbox and Serato, and export to Rekordbox, Traktor, Serato, VirtualDJ or Engine DJ" }) },
      { page: 'setbuilder', label: tr({ es: 'Armar un set', en: 'Build a set' }), icon: 'chart', help: tr({ es: 'La curva de energía de una playlist, cómo pega cada tema con el siguiente (tono, BPM y energía) y qué poner después', en: "A playlist's energy curve, how well each track flows into the next (key, BPM and energy) and what to play after" }) },
    ],
  },
  {
    // Lo que se usa suelto y le sirve a cualquiera (D200, 13/12): salieron del grupo de DJ; se entra también desde el clic
    // derecho y la ficha de cada tema (temaAcciones.tsx).
    id: 'sueltas', title: tr({ es: 'Herramientas', en: 'Tools' }),
    items: [
      { page: 'tracklist', label: tr({ es: 'Track ID', en: 'Track ID' }), icon: 'search', help: tr({ es: '¿Qué tema es? Elegís un audio cualquiera y PAILA te dice qué suena; también les pone nombre a los temas sin nombre de tu biblioteca. Un set, un enganchado o un recital en un solo archivo: PAILA lo escucha y dice qué temas suenan y desde qué minuto', en: 'What track is this? You pick any audio and PAILA tells you what plays; it also names the unnamed tracks in your library. A DJ set, a mix or a live show in a single file: PAILA listens to it and tells you which tracks play and from what minute' }) },
      { page: 'separar', label: tr({ es: 'Separar voz', en: 'Separate vocals' }), icon: 'layers', help: tr({ es: 'La acapella y el instrumental de uno o pocos temas, con un modelo que se baja aparte. Lo separado va a su carpeta y se puede deshacer', en: 'The acapella and the instrumental of one or a few tracks, with a model downloaded separately. What you separate goes to its own folder and can be undone' }) },
    ],
  },
]

/** La página con todas las herramientas: se entra desde «Todas», en el costado. */
export const NAV_HERRAMIENTAS: NavItem = { page: 'herramientas', label: tr({ es: 'Herramientas', en: 'Tools' }), icon: 'dots', help: tr({ es: 'Lo que se usa suelto: pendrive y celular, Track ID, volumen parejo, traer una lista, separar voz y estadísticas', en: 'What you use on its own: USB stick and phone, Track ID, even volume, bring in a list, separate vocals and stats' }) }
/** Todas las playlists con sus tapas: el renglón «Playlists» del costado. */
export const NAV_PLAYLISTS: NavItem = { page: 'playlists', label: tr({ es: 'Tus playlists', en: 'Your playlists' }), icon: 'list', help: tr({ es: 'Todas tus playlists con sus tapas, para arreglarlas: crear, buscar, ordenar, fijar las que más usás, fusionar y borrar', en: 'All your playlists with their covers: create, search, sort, pin the ones you use most, merge and delete' }) }
export const NAV_TRASH: NavItem = { page: 'trash', label: tr({ es: 'Papelera', en: 'Trash' }), icon: 'trash', help: tr({ es: 'Lo que mandaste a la papelera: se puede restaurar', en: 'What you sent to the trash: you can restore it' }) }
export const NAV_HISTORY: NavItem = { page: 'history', label: tr({ es: 'Historial', en: 'History' }), icon: 'history', help: tr({ es: 'Todo lo que PAILA hizo en tus archivos, del más nuevo al más viejo, con Deshacer (lo borrado para siempre no vuelve)', en: "Everything PAILA did to your files, newest first, with Undo (what was deleted for good doesn't come back)" }) }
export const NAV_SETTINGS: NavItem = { page: 'settings', label: tr(LUGAR.configuracion), icon: 'gear', help: tr({ es: 'General (idioma, estilo, actualizaciones), tu música (discos, respaldos, papelera), análisis y sonido, internet, DJ, avanzado y qué hacer si algo anda mal', en: 'General (language, style, updates), your music (disks, backups, trash), analysis and sound, internet, DJ, advanced and what to do if something goes wrong' }) }

/** Lo que suma el modo avanzado (apagado de fábrica): se ve en la barra lateral y en Ctrl+K solo si está prendido. */
export const NAV_AVANZADO: NavItem[] = [
  { page: 'inspector', label: tr({ es: 'Inspeccionar un tema', en: 'Inspect a track' }), icon: 'search', help: tr({ es: 'Todo lo que PAILA ve y decide de un tema, con los datos crudos', en: 'Everything PAILA sees and decides about a track, with the raw data' }) },
  { page: 'cola', label: tr({ es: 'Cola del análisis', en: 'Analysis queue' }), icon: 'queue', help: tr({ es: 'Qué espera el análisis, pasada por pasada, y qué temas no se pudieron leer', en: "What the analysis has waiting, pass by pass, and which tracks couldn't be read" }) },
  { page: 'registro', label: tr({ es: 'Registro de operaciones', en: 'Operations log' }), icon: 'history', help: tr({ es: 'El diario de lo que PAILA hizo (o dejó a medias) sobre tus archivos, y los últimos errores', en: 'The log of what PAILA did (or left half-done) to your files, and the latest errors' }) },
]

/** Una pantalla por su clave. */
export const itemDe = (page: PageKey): NavItem => [...NAV_TOP, ...NAV_ARREGLAR, ...NAV_GROUPS.flatMap((g) => g.items)].find((it) => it.page === page)!

/** Los bloques de Configuración, para Ctrl+K y los avisos que llevan a un ajuste (cfg-categorias.ts los reparte en categorías).
 * `id` es el ancla del bloque en Settings.tsx; `soloDj`, el que se ve solo con la Vista de DJ prendida. */
export const CONFIG_SECCIONES: { id: string; label: string; help: string; soloDj?: boolean }[] = BLOQUES.map(({ id, label, help, soloDj }) => ({ id, label, help, soloDj }))

/** Lleva a un bloque de Configuración (desde Ctrl+K, el Chequeo o un aviso): elige su categoría, cambia de pantalla si hace falta
 * (`irA`), salta hasta el bloque sin animación (el desplazamiento suave no avanza con la ventana oculta) y lo resalta un momento. */
export function irASeccion(id: string, irA?: () => void) {
  irABloque(id)
  irA?.()
  setTimeout(() => {
    const el = document.getElementById(id)
    el?.scrollIntoView({ block: 'start' })
    el?.classList.add('cfg-resaltado')
    setTimeout(() => el?.classList.remove('cfg-resaltado'), 2400)
  }, irA ? 200 : 0)
}

/**
 * Recargar la ventana sin perder dónde estabas (cambiar el idioma recarga para que todos los textos salgan en el nuevo): se
 * anota la pantalla y la sección y, al volver, PAILA abre ahí. Antes mandaba al Inicio (prueba de la persona 1, 31/10). Vale unos
 * segundos: un arranque de verdad, más tarde, empieza en el Inicio como siempre.
 */
export const VOLVER = 'paila.volverA'
export function recargarEn(page: PageKey, seccion?: string) {
  try { sessionStorage.setItem(VOLVER, JSON.stringify({ page, seccion, at: Date.now() })) } catch { /* sin almacenamiento: va al Inicio */ }
  location.reload()
}
/** La pantalla a la que hay que volver después de `recargarEn` (y lleva a la sección), o null. */
export function paginaAlRecargar(): PageKey | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(VOLVER) ?? 'null') as { page: PageKey; seccion?: string; at: number } | null
    if (!v || Date.now() - v.at > 15_000) return null
    if (v.seccion) irASeccion(v.seccion, () => {})
    return v.page
  } catch { return null }
}

/** Adónde lleva el cartelito de arriba de cada trabajo en curso (jobs.run en electron/ipc): a la pantalla donde se ve su avance.
 *  Faltaba 'covers' y el de «Buscando tapas» no llevaba a ningún lado (nota del autor, 05/12). */
/**
 * Adónde lleva «Volver» de la ficha y cerrar Escuchando: la pantalla desde la que entraste a cualquiera de las dos. Pasar de una
 * a la otra no cuenta: antes cada una anotaba a la otra y «Volver» iba y venía entre las dos sin salir (auditoría del 09/12).
 */
export const antesDe = (antes: PageKey, de: PageKey, a: PageKey): PageKey => {
  const encima = (p: PageKey) => p === 'escuchando' || p === 'ficha' || p === 'disco'
  return encima(a) && !encima(de) ? de : antes
}
/** Antes de ir a la pantalla de un trabajo: el de las tapas abre «Discos y tapas» en su pestaña (si no estabas ya ahí). */
export const alIrATrabajo = (trabajo: string, estasEn: PageKey) => {
  if (pestanaDe(trabajo) === 'tapas' && estasEn !== 'albums') pedirTapas()
  const nombres = pestanaNombresDe(trabajo)
  if (nombres && estasEn !== 'tidy') pedirPestanaNombres(nombres)
}
export const PAGINA_DE_TRABAJO: Record<string, PageKey> = {
  mb: 'tidy', names: 'tidy', genres: 'generos', isrc: 'requests', 'isrc-deezer': 'requests',
  covers: 'albums', albums: 'albums', gain: 'volumen', recortar: 'silencios', shrink: 'space', dups: 'dups', organize: 'organize',
  inbox: 'inbox', comprimidos: 'comprimidos', 'comprimidos-sacar': 'comprimidos',
  djconvert: 'rekordbox', djtags: 'rekordbox', grid: 'grilla', 'traer-huella': 'rekordbox', separar: 'separar', 'separar-modelo': 'separar',
  tracklist: 'tracklist', export: 'carry', 'carry-phone': 'carry', 'carry-server': 'servidor', 'estilo-modelo': 'setbuilder',
}
