// La caja de búsqueda de NAPIA y de PAILA (DECISIONES 09/12, «Buscar mejor en NAPIA»): los tipos que comparten la lógica
// (@paila/core/buscar, que le pregunta a Deezer) y la pantalla (@paila/diseno, BuscarMusica), y la cuenta de cuánto es una
// lista antes de bajarla (temas, espacio, tiempo) para avisar antes de algo grande.
import type { Calidad, NapiaList } from './napia'
import type { DiscografiaApi } from './discografia'

/** Un tema encontrado (en Deezer): lo justo para pedirlo en Soulseek o compararlo con la biblioteca. */
export interface TemaHallado {
  artist: string
  title: string
  /** El disco; null si es un compilado ("Lo esencial", "Grandes éxitos"): en Soulseek se busca mejor sin eso. */
  album: string | null
  /** En segundos. */
  duration: number | null
  /** El código único de la grabación, si Deezer lo dio. */
  isrc: string | null
  /** El número del tema en Deezer: con eso se escuchan sus 30 segundos de muestra (si `escucha`). */
  id?: string
  /** El número de su disco en Deezer: con eso se abre el disco al tocar su nombre (BuscarVista.tsx). */
  albumId?: string
  /** La tapa de su disco (una dirección de Deezer: la pantalla la pide por el programa, nunca directo a internet). */
  tapa?: string | null
  /** Deezer tiene una muestra de 30 segundos para escuchar antes de bajar. */
  escucha?: boolean
  /** Es otra versión (en vivo, remix, acapella, cover…): no se muestra salvo que se pida. */
  otraVersion?: boolean
}

export interface ArtistaHallado { id: string; nombre: string; fans: number; discos: number; foto: string | null }
export interface PlaylistHallada { id: string; titulo: string; temas: number; de: string | null; foto: string | null }
/** Un disco encontrado en Deezer: se abre como una lista. */
export interface DiscoHallado { id: string; titulo: string; artista: string; temas: number; tapa: string | null }

/** Una lista lista para usar: lo más escuchado de un artista, una playlist, un disco o un tema de un link. */
export interface ListaHallada {
  nombre: string
  /** De dónde viene, para mostrar ("Playlist de Deezer", "Lo más escuchado en Deezer"). */
  fuente: string
  temas: TemaHallado[]
  /** Era más larga que el tope y se trajo hasta ahí. */
  cortada?: boolean
  /** Es un disco entero de Deezer: al sumarlo a la tanda va como pedido de disco (carpeta entera primero), no tema por tema. */
  disco?: { id: string; artista: string; titulo: string }
}

/** Lo que devuelve la caja según lo que se escribió o pegó. */
export type Hallazgo =
  /** Texto: temas, artistas y playlists que coinciden. `versiones`: en vivo, remix… (se muestran solo si se piden). */
  | { tipo: 'resultados'; temas: TemaHallado[]; versiones: TemaHallado[]; artistas: ArtistaHallado[]; playlists: PlaylistHallada[]
    /** Lo escrito tenía un error y se corrigió solo («Te muestro Charly García»; core/quisiste.ts). */
    corregido?: string | null
    /** Discos que coinciden (si el programa los pide). */
    discos?: DiscoHallado[]
    /** Lo de la línea de arriba, lo que baja Enter (la versión de estudio u original); null: los catálogos no lo tienen y se
     *  baja tal como se escribió (`literal`). */
    mejor?: Mejor | null }
  /** Un link de Deezer: la lista directo. */
  | { tipo: 'lista'; lista: ListaHallada }
  /** Un link de Spotify: no se lee (DECISIONES 20/10 y 09/12); se baja el CSV en Chosic o Exportify. */
  | { tipo: 'spotify'; link: string }
  /** Un link de otro lado (YouTube, Bandcamp…): todavía no se lee. */
  | { tipo: 'otroLink'; sitio: string }
  /** No hay internet (o Deezer no contesta por la conexión): la caja lo dice en una línea; en PAILA, lo de tu música anda igual. */
  | { tipo: 'sinConexion' }

/** El mejor resultado: un tema, o un artista escrito solo (se baja lo más escuchado). */
export type Mejor = { tipo: 'tema'; tema: TemaHallado } | { tipo: 'artista'; artista: ArtistaHallado }

/** Lo escrito, tal como se escribió, como un tema: "Artista - Tema" se separa por el guion; si no, todo es el tema (se busca con esas palabras). */
export function literal(texto: string): TemaHallado {
  const t = texto.trim().replace(/\s+/g, ' ')
  const g = t.match(/^(.+?)\s+[-–—]\s+(.+)$/)
  return { artist: g ? g[1].trim() : '', title: g ? g[2].trim() : t, album: null, duration: null, isrc: null }
}

/** Qué hay en la línea de arriba de la caja: un tema, el artista escrito solo, una lista (un link) o lo escrito tal cual. */
export type Arriba = { tipo: 'tema'; tema: TemaHallado } | { tipo: 'artista'; artista: ArtistaHallado; cuantos: number } | { tipo: 'lista'; lista: ListaHallada } | { tipo: 'literal'; texto: string }

/** La línea de arriba según lo encontrado; null si no hay nada que ofrecer (sin conexión, un link que no se lee). */
export function arribaDe(h: Hallazgo | null, q: string, cuantos: number): Arriba | null {
  if (h?.tipo === 'lista') return { tipo: 'lista', lista: h.lista }
  if (h?.tipo !== 'resultados' || !q) return null
  const m = h.mejor
  return m?.tipo === 'tema' ? { tipo: 'tema', tema: m.tema } : m?.tipo === 'artista' ? { tipo: 'artista', artista: m.artista, cuantos } : { tipo: 'literal', texto: q }
}

/** Para comparar lo escrito con un resultado: sin mayúsculas, tildes, signos ni espacios de más. */
const igual = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() // idioma-ok
/** Un disco por su nombre, para juntar el de MusicBrainz con la tapa de Deezer: sin lo que va entre paréntesis ni la edición ("Signos Remastered"). */
const EDICION = /\b(?:\d{4} )?(?:remaster(?:ed)?|remasterizad[oa]|deluxe|expanded|edition|edicion|version)\b(?: \d{4})?/g
export const claveDisco = (titulo: string) => igual(igual(titulo.replace(/[([][^)\]]*[)\]]/g, ' ')).replace(EDICION, ' ')) || igual(titulo)
/** Palabras de un edit, remix o versión: con ellas lo escrito es un tema que se pide tal cual, no un artista. */
const DE_VERSION = /\b(?:edit|remix|rmx|mix|bootleg|rework|version|live|vivo|cover|dub|vip|mashup|instrumental|acapella)\b/
/** ¿Lo escrito parece el nombre de un artista (y no un tema)? Sin guion, de una a tres palabras, sin números ni paréntesis ni palabras de versión. */
export const pareceArtista = (texto: string) => {
  const t = texto.trim(), w = igual(t).split(' ').filter(Boolean)
  return w.length >= 1 && w.length <= 3 && !/[-–—()[\]\d]/.test(t) && !DE_VERSION.test(igual(t))
}
/**
 * Si lo escrito ya es el mejor resultado ("Soda Stereo" y el artista Soda Stereo; "virus wadu wadu" y «Virus - Wadu Wadu»): ahí
 * «Tal como lo escribiste» sobra. Con algo distinto (un edit, un remix, un título más largo) no: sigue a la vista.
 */
export function escritoEsElMejor(a: Arriba | null, texto: string): boolean {
  const q = igual(texto)
  if (!a || !q) return false
  if (a.tipo === 'artista') return igual(a.artista.nombre) === q
  return a.tipo === 'tema' && igual(`${a.tema.artist} ${a.tema.title}`) === q
}

/**
 * Qué baja Enter (o el botón de arriba): una lista lista para mandar, lo más escuchado de un artista (hay que traerlo) o nada (ya lo
 * tenés y el programa no baja lo que tenés: PAILA). `cambiado`: lo corregido a mano en la línea ("Artista - Tema"). `nombre`: el de la
 * lista de un tema suelto. `escrito`: la fuente de lo escrito a mano o tal cual.
 */
export function queBaja(a: Arriba | null, o: { cambiado?: TemaHallado; loTenes?: boolean; nombre: string; escrito: string }):
  { tipo: 'lista'; lista: ListaHallada } | { tipo: 'artista'; artista: ArtistaHallado; cuantos: number } | null {
  if (!a) return null
  const suelto = (t: TemaHallado, fuente: string) => ({ tipo: 'lista' as const, lista: { nombre: o.nombre, fuente, temas: [t] } })
  if (o.cambiado) return suelto(o.cambiado, o.escrito)
  if (a.tipo === 'tema') return o.loTenes ? null : suelto(a.tema, 'Deezer')
  if (a.tipo === 'literal') return suelto(literal(a.texto), o.escrito)
  if (a.tipo === 'lista') return { tipo: 'lista', lista: a.lista }
  return { tipo: 'artista', artista: a.artista, cuantos: a.cuantos }
}

/** Lo que ya tenés de cada tema: bien, en mala calidad (se baja para reemplazar), quizás (un parecido para confirmar) o falta. */
export type Marca = 'tenes' | 'mejorar' | 'quizas' | 'falta'

/** Lo que la caja le pide a su programa (NAPIA o PAILA). */
export interface BuscarApi {
  /** `talCual`: sin corregir lo escrito. */
  buscar: (texto: string, talCual?: boolean) => Promise<Hallazgo>
  masEscuchado: (artista: ArtistaHallado, cuantos: number) => Promise<ListaHallada>
  playlist: (p: PlaylistHallada) => Promise<ListaHallada>
  /** Qué tenés de cada tema, en el mismo orden (null: no se sabe). */
  marcar?: (temas: TemaHallado[]) => Promise<(Marca | null)[]>
  /** Lo mismo, con la nota de tu copia (NAPIA). */
  loTuyo?: (temas: TemaHallado[]) => Promise<({ marca: Marca; nota: string | null } | null)[]>
  /** Los discos de un artista y los temas de cada uno (MusicBrainz): con esto, cada artista tiene "Discos" (etapa 2). */
  discografia?: DiscografiaApi['discografia']
  temasDeDisco?: DiscografiaApi['temasDeDisco']
  /** Un disco de Deezer entero, como lista. */
  disco?: (d: DiscoHallado) => Promise<ListaHallada>
  /** Las tapas de los discos de un artista, por `claveDisco` del nombre (para «Un disco»). */
  tapasDeArtista?: (a: ArtistaHallado) => Promise<Record<string, string>>
  /** Cómo pide la pantalla una imagen de internet y la muestra de un tema: por el programa (`napia://img/…`, `paila://img/…`). */
  imagen?: (url: string) => string
  escucha?: (id: string) => string
  /** Solo NAPIA: «Ver qué hay en la red», quién comparte eso ahora en Soulseek, sin bajar nada. */
  red?: RedApi
}

/** «Ver qué hay en la red» (DECISIONES 12/12 L y 13/12). En qué calidades está algo, de mejor a peor. */
export type CalidadRed = 'flac24' | 'flac' | 'mp3320' | 'mp3' | 'otro'
/** Cuánta gente lo comparte (`nivel`: de 0, nadie, a 4, muchísima; el número solo va en la ⓘ), en qué calidades y cuándo se miró. */
export interface EnLaRed { personas: number; conLugar: number; nivel: 0 | 1 | 2 | 3 | 4; calidades: CalidadRed[]; cuando: number }
/** `ocupado`: NAPIA está bajando (dos sockseek con la misma cuenta se sacan entre sí; se puede pedir que espere). */
export type RespuestaRed = EnLaRed | { error: 'ocupado' | 'sinSockseek' | 'sinCuenta' | 'sinRespuesta' | 'cancelada' }
/** En qué anda una consulta: en fila detrás de otra, esperando que termine la bajada, la pausa entre consultas, sin búsquedas
 * disponibles (las 34 cada 220 s de Soulseek) o preguntando. */
export type FaseRed = { fase: 'cola' | 'bajando' } | { fase: 'pausa' | 'cupo'; hasta: number } | { fase: 'buscando'; desde: number }
const ORDEN_RED: CalidadRed[] = ['flac24', 'flac', 'mp3320', 'mp3', 'otro']
/** Lo que acepta cada calidad de NAPIA (core/sockseek/args.ts): «buena» pide 320 o sin pérdida; «sin pérdida», solo eso. */
const ACEPTA_RED: Record<Calidad, CalidadRed[]> = { cualquiera: ORDEN_RED, buena: ['flac24', 'flac', 'mp3320'], sinperdida: ['flac24', 'flac'] }
/** Con la calidad elegida, en qué va a bajar de lo que hay (lo mejor que la calidad acepta); null: lo que hay no alcanza. */
export const bajaEn = (exige: Calidad, hay: CalidadRed[]): CalidadRed | null => ORDEN_RED.find((c) => hay.includes(c) && ACEPTA_RED[exige].includes(c)) ?? null
export interface RedApi {
  /** `deNuevo`: aunque se haya mirado hace poco. `esperarBajada`: si NAPIA está bajando, espera a que termine en vez de contestar `ocupado`. */
  ver: (texto: string, o?: { deNuevo?: boolean; esperarBajada?: boolean }) => Promise<RespuestaRed>
  cancelar: (texto: string) => void
  onFase: (cb: (texto: string, fase: FaseRed) => void) => () => void
}

export const dirImagen = (esquema: string, url: string) => `${esquema}://img/?u=${encodeURIComponent(url)}`
/**
 * La muestra de 30 segundos de un tema: en el reproductor de Deezer (su widget), no el audio directo. Sus condiciones dicen
 * que el audio se escucha solo con su reproductor (revisión del 13/12/2026 y decisión del autor, docs/DECISIONES.md).
 */
export const WIDGET_DEEZER = 'https://widget.deezer.com'
export const widgetDeezer = (id: string) => `${WIDGET_DEEZER}/widget/auto/track/${encodeURIComponent(id)}?tracklist=false`
/** Un enlace que el reproductor de Deezer quiere abrir (su página del tema): va al navegador, nunca a una ventana del programa. */
export const esEnlaceDeDeezer = (url: string) => /^https:\/\/([a-z0-9-]+\.)*deezer\.(com|page\.link)\//i.test(url)

/** Lo que ponen NAPIA (`window.napia`) y PAILA (`window.paila`) para la caja: la búsqueda en Deezer, en su proceso principal. */
export interface BuscarEnDeezerApi {
  buscarMusica: (texto: string, talCual?: boolean) => Promise<Hallazgo>
  masEscuchado: (artista: ArtistaHallado, cuantos: number) => Promise<ListaHallada>
  playlistDeezer: (p: PlaylistHallada) => Promise<ListaHallada>
  discoDeezer: (d: DiscoHallado) => Promise<ListaHallada>
  tapasDeArtista: (a: ArtistaHallado) => Promise<Record<string, string>>
}

/** Lo de PAILA: además, qué tenés de cada tema (con el mismo emparejador de «Lista») y buscar en tu música, sin internet. */
export interface BuscarPailaApi extends BuscarEnDeezerApi, DiscografiaApi {
  marcarMusica: (temas: TemaHallado[]) => Promise<(Marca | null)[]>
  buscarLocal: (texto: string) => Promise<EnTuMusica>
  /** PAILA no baja: abre NAPIA con ese artista y tema para que lo baje (`bandeja`: si la Bandeja pasó a vigilar la de NAPIA). */
  temaConNapia: (c: { artist: string; title: string }) => Promise<{ bandeja: string | null }>
  /** Artista entero: lo que falta de los discos elegidos, a NAPIA (una lista "PAILA - Artista (discos)", con el disco de cada tema). */
  discosConNapia: (artista: string, listas: NapiaList[]) => Promise<{ count: number; bandeja: string | null }>
}

/** Un tema de tu música que coincide con lo escrito (se abre su ficha con `id`). */
export interface TemaLocal { id: number; artist: string; title: string; album: string | null; duration: number | null }
/** Un artista o un disco de tu música, con cuántos temas tenés. */
export interface GrupoLocal { nombre: string; artista: string | null; temas: number }
/** Lo que la caja de PAILA encuentra en tu música, al instante y sin internet (core/buscar-local.ts). */
export interface EnTuMusica { temas: TemaLocal[]; artistas: GrupoLocal[]; discos: GrupoLocal[]; total: number
  /** Con lo escrito no había nada y se buscó así, con el artista bien escrito ("charly garsia" → "Charly García"). */
  corregido?: string }

/** Los temas como un CSV que lee el lector de listas (título, artista, disco, duración en segundos, ISRC): así entran a «Lista» de PAILA. */
export function aCsv(temas: TemaHallado[]): string {
  const c = (v: string | number | null) => { const s = v == null ? '' : String(v); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  return ['Title,Artist,Album,Duration,ISRC', ...temas.map((t) => [t.title, t.artist, t.album, t.duration, t.isrc].map(c).join(','))].join('\n')
}

export interface Estimacion { temas: number; bytes: number; segundos: number; grande: boolean }

/** Bytes por segundo de música según la calidad pedida: MP3 de 256 o así, MP3 de 320, FLAC. */
const POR_SEGUNDO: Record<Calidad, number> = { cualquiera: 32_000, buena: 40_000, sinperdida: 110_000 }
/** Lo que dura un tema del que no se sabe la duración. */
const DURACION = 240
/**
 * Cuánto tarda cada tema, de punta a punta, contando las búsquedas (Soulseek deja 34 cada 220 s), las vueltas y la bajada. Es
 * una cuenta gruesa: el ejemplo del autor (400 temas, unas 2 horas) da 18 s.
 */
const POR_TEMA = 18
/** Desde acá se avisa antes de sumar (DECISIONES 09/12, pregunta 3): más de 100 temas o más de 2 GB. */
export const GRANDE = { temas: 100, bytes: 2 * 1024 ** 3 }

/** Cuánto es una lista antes de bajarla. */
export function estimar(temas: { duration: number | null }[], calidad: Calidad = 'buena'): Estimacion {
  const seg = temas.reduce((a, t) => a + (t.duration && t.duration > 0 ? t.duration : DURACION), 0)
  const bytes = Math.round(seg * POR_SEGUNDO[calidad])
  return { temas: temas.length, bytes, segundos: temas.length * POR_TEMA, grande: temas.length > GRANDE.temas || bytes > GRANDE.bytes }
}

/**
 * Lo elegido en la caja, como lista de la tanda de NAPIA. Un disco entero de Deezer entra como pedido de disco (`disco`): primero la carpeta
 * entera de una persona, con la cantidad exacta de temas, y recién si no llega, tema por tema (core/sockseek/disco-correr.ts). Sumarlo como
 * temas sueltos hacía una búsqueda por tema (el autor, 14/12: «Sumar este disco» quedó tema por tema).
 */
export function listaDeHallada(l: ListaHallada): NapiaList {
  const tracks = l.temas.map((t) => ({ artist: t.artist, title: t.title, album: t.album, duration: t.duration, ...(t.tapa ? { tapa: t.tapa } : {}) }))
  const lista: NapiaList = { name: l.nombre, source: l.fuente, skipped: [], tracks }
  const d = l.disco
  if (!d || tracks.length < 2) return lista
  return { ...lista, disco: { artista: d.artista, titulo: d.titulo, edicion: { fuente: 'deezer', id: d.id, artista: d.artista, titulo: d.titulo, anio: null, pais: null, formato: null, temas: tracks.length, tipo: 'Album' } } }
}
