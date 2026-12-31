// La caja de búsqueda de NAPIA y de PAILA (DECISIONES 09/12, diseño final): una sola caja para un tema, un artista o una playlist
// de Deezer (por link o por nombre). Busca sola mientras escribís; arriba, en grande, lo mejor con su botón para bajar o sumar.
// Enter solo busca; nada se suma sin apretar un botón (salvo el link de una playlist, con `linkSuma`). Si escribiste mal, se corrige solo; si los catálogos no lo tienen, se ofrece buscarlo tal cual en Soulseek.
// Abajo, el resto (otros temas, versiones, artistas, playlists), por si no era ese. Lo que ya tenés sale marcado. De dónde baja
// solo se dice en la ⓘ. La búsqueda la hace el programa (`api`, con @paila/core/buscar). En PAILA, `antes` pone primero lo de
// tu música (al instante, sin internet); sin conexión, la caja lo dice en una línea y lo tuyo anda igual.
// Los resultados se dibujan en BuscarVista.tsx (tapas, el mejor resultado grande, escuchar 30 segundos) o, en NAPIA, como diga `dibujar`
// (su lista con casillas, apps/napia/ui/src/Resultados.tsx): ahí se elige sin bajar nada, y elegir no borra lo buscado.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { arribaDe, estimar, literal, pareceArtista, queBaja, type ArtistaHallado, type BuscarApi, type Estimacion, type Hallazgo, type ListaHallada, type Marca, type PlaylistHallada, type TemaHallado } from '@paila/shared/buscar'
import type { Calidad, NapiaList } from '@paila/shared/napia'
import { cant, num, textos } from '@paila/shared/idioma'
import { Boton } from './Boton'
import { BuscarDiscos } from './BuscarDiscos'
import { BuscarVista, type VistaBuscar } from './BuscarVista'
import { Aviso } from './Caja'
import { Icon } from './Icono'
import { Info } from './Info'
import { Pildora, type TonoPildora } from './Nota'

const T = textos({
  caja: { es: 'Buscar un tema, un artista o una playlist', en: 'Search for a track, an artist or a playlist' },
  ejemplo: { es: 'Soda Stereo, Virus Wadu Wadu o el link de una playlist de Deezer', en: 'Soda Stereo, Virus Wadu Wadu or a Deezer playlist link' },
  buscar: { es: 'Buscar', en: 'Search' },
  buscando: { es: 'Buscando…', en: 'Searching…' },
  cargando: { es: 'Trayendo la lista…', en: 'Fetching the list…' },
  cajaTip: {
    es: 'Escribí un tema, un artista o pegá el link de una playlist de Deezer: arriba aparece lo mejor, con su botón. Los nombres se buscan en Deezer y MusicBrainz, sin cuenta; lo que se baja sale de Soulseek, una red donde la gente comparte su música.',
    en: 'Type a track, an artist or paste a Deezer playlist link: the best match shows up on top, with its button. Names are looked up on Deezer and MusicBrainz, no account needed; downloads come from Soulseek, a network where people share their music.',
  },
  cajaTipTuya: {
    es: 'Primero busca en tu música, al instante y sin internet. Después en Deezer y MusicBrainz, sin cuenta: arriba, lo mejor, con si ya lo tenés. Si no, "Bajar con NAPIA" se lo manda a NAPIA, que lo baja de Soulseek (una red donde la gente comparte su música).',
    en: 'First it searches your music, instantly and without internet. Then Deezer and MusicBrainz, no account needed: the best match on top, saying if you have it. If not, "Download with NAPIA" sends it to NAPIA, which downloads it from Soulseek (a network where people share their music).',
  },
  tenes: { es: 'Ya lo tenés', en: 'You have it' },
  mejorar: { es: 'Lo tenés en mala calidad', en: 'You have it in low quality' },
  mejorarTip: { es: 'Se busca uno mejor para reemplazar tu copia.', en: 'A better one is searched for, to replace your copy.' },
  quizas: { es: 'Tenés uno parecido', en: 'You have a similar one' },
  resumen: { es: (n: number, ya: number) => `${cant(n, 'tema', 'temas')}${ya ? ` · ya tenés ${num(ya)}` : ''}`, en: (n: number, ya: number) => `${cant(n, 'track', 'tracks')}${ya ? ` · you already have ${num(ya)}` : ''}` },
  spotify: { es: 'Spotify no deja leer sus listas sin una cuenta paga. Bajá el CSV en Chosic o Exportify y traelo como archivo.', en: "Spotify doesn't let its lists be read without a paid account. Download the CSV from Chosic or Exportify and bring it in as a file." },
  otroLink: { es: (s: string) => `Los links de ${s} todavía no se leen. Escribí el nombre del artista, del tema o de la playlist.`, en: (s: string) => `${s} links can't be read yet. Type the name of the artist, track or playlist.` },
  grande: {
    es: (t: number, tam: string, tiempo: string) => `Son ${cant(t, 'tema', 'temas')}, unos ${tam}, ${tiempo} más o menos. ¿Seguro?`,
    en: (t: number, tam: string, tiempo: string) => `That's ${cant(t, 'track', 'tracks')}, about ${tam}, roughly ${tiempo}. Sure?`,
  },
  grandeTip: { es: 'Es una cuenta gruesa: depende de la calidad elegida, de cuánta gente lo comparte y de tu conexión. Soulseek deja hacer pocas búsquedas por minuto, así que una lista grande tarda.', en: 'A rough estimate: it depends on the chosen quality, how many people share it and your connection. Soulseek allows few searches per minute, so a big list takes a while.' },
  siSeguro: { es: 'Sí, sumarla', en: 'Yes, add it' },
  mejorNo: { es: 'Mejor no', en: 'Better not' },
  minutos: { es: (n: number) => (n <= 1 ? 'cerca de 1 minuto' : `unos ${cant(n, 'minuto', 'minutos')}`), en: (n: number) => `about ${cant(Math.max(1, n), 'minute', 'minutes')}` },
  horas: { es: (n: string) => `unas ${n} horas`, en: (n: string) => `about ${n} hours` },
  sinConexion: { es: 'Sin internet: lo de Deezer no está ahora. Probá de nuevo cuando vuelva la conexión.', en: "No internet: Deezer isn't available right now. Try again when the connection is back." },
  loTuyo: { es: 'Lo de tu música, arriba, anda igual.', en: 'Your music, above, works anyway.' },
  enInternet: { es: 'En internet', en: 'On the internet' },
  enInternetTip: { es: 'Lo que encontró Deezer, con lo que ya tenés marcado. Lo que te falta se puede pedir.', en: 'What Deezer found, with what you already have marked. What you are missing can be requested.' },
  escrito: { es: 'Escrito a mano', en: 'Typed by hand' },
  noEsta: { es: (q: string) => `No encontré a «${q}» en Deezer.`, en: (q: string) => `I didn't find "${q}" on Deezer.` },
  noEstaSub: {
    es: 'Mucha música está en Soulseek y no en Deezer: podés pedirla igual como búsqueda libre. Se baja lo que aparezca con ese nombre, y NAPIA revisa cada tema antes de dejártelo.',
    en: 'A lot of music is on Soulseek and not on Deezer: you can still request it as a free search. Whatever shows up under that name is downloaded, and NAPIA checks each track before handing it over.',
  },
  directo: { es: (q: string) => `Buscar «${q}» directo en Soulseek`, en: (q: string) => `Search "${q}" directly on Soulseek` },
})

// el nombre de la fuente no se traduce
// idioma-ok
const DEEZER = 'Deezer'
/** "600 MB", "5,2 GB". */
export const tamano = (b: number) => (b >= 1024 ** 3 ? `${num(b / 1024 ** 3, { maximumFractionDigits: 1 })} GB` : `${num(Math.max(1, Math.round(b / 1024 ** 2)))} MB`)
/** "unos 40 minutos", "unas 2 horas". */
export const tiempo = (s: number) => (s < 90 * 60 ? T.minutos(Math.max(1, Math.round(s / 60))) : T.horas(num(Math.round(s / 1800) / 2, { maximumFractionDigits: 1 })))
/** El aviso antes de algo grande ("Son 400 temas, unos 5 GB, unas 2 horas más o menos. ¿Seguro?"), también para PAILA. */
export const textoGrande = (e: Estimacion) => T.grande(e.temas, tamano(e.bytes), tiempo(e.segundos))
export const ayudaGrande = () => T.grandeTip

const MARCA: Record<Exclude<Marca, 'falta'>, { label: () => string; tone: TonoPildora; tip?: () => string }> = {
  tenes: { label: () => T.tenes, tone: 'ok' },
  mejorar: { label: () => T.mejorar, tone: 'atencion', tip: () => T.mejorarTip },
  quizas: { label: () => T.quizas, tone: 'info' },
}
function PildoraMarca({ m }: { m: Marca | null | undefined }) {
  if (!m || m === 'falta') return null
  const x = MARCA[m]
  return <Pildora tone={x.tone} title={x.tip?.()}>{x.label()}</Pildora>
}
const clave = (t: TemaHallado) => `${t.artist}\u0000${t.title}\u0000${t.album ?? ''}`
/** La lista de los temas sueltos: su nombre es el de su carpeta, y se escribe siempre igual, en cualquier idioma. */
export const nombreSueltos = () => `Temas sueltos ${new Date().toLocaleDateString('es-AR').replace(/\//g, '-')}` // idioma-ok

/** Cuánto se espera después de la última tecla para buscar. */
const ESPERA = 450
type Bajar = (l: ListaHallada) => void | Promise<void>

export interface BuscarMusicaProps {
  api: BuscarApi
  /** El botón de lo elegido abajo: "Sumar a la tanda" (NAPIA), "Ver qué tengo" (PAILA). */
  accion: string
  onElegir: Bajar
  /** La línea de arriba: "Sumar" (NAPIA: suma y arranca) o "Bajar con NAPIA" (PAILA). `noSiLoTenes`: lo que ya tenés no se ofrece. */
  bajar: { etiqueta: string; fn: Bajar; noSiLoTenes?: boolean }
  /** Avisar antes de algo grande (NAPIA, que baja). */
  avisarGrande?: boolean
  calidad?: Calidad
  /** Qué ofrecer con un link de Spotify (por ejemplo los botones de Chosic y Exportify). */
  spotify?: (link: string) => ReactNode
  /** Lo que va antes de lo de internet, con lo que se está escribiendo (PAILA: lo de tu música, al instante y sin internet). */
  antes?: (texto: string) => ReactNode
  /** Artista entero, por discos (con `api.discografia`): el botón y qué hacer con las listas, una por disco. */
  discos?: { accion: string; onListas: (ls: NapiaList[]) => void | Promise<void> }
  /** NAPIA: la calidad que se exige al bajar (con la nota mínima), para «Ver qué hay en la red». */
  exige?: Calidad
  /** Pegar el link de una playlist de Deezer la suma sola (es una lista explícita; NAPIA, con «Deshacer»). */
  linkSuma?: boolean
  /** La caja arranca con el cursor adentro (NAPIA: se puede escribir o pegar apenas se entra). */
  foco?: boolean
  /** Lo que se ve con la caja vacía (NAPIA: su portada), y el título de arriba, solo ahí. Con esto la caja es la grande, con su botón. */
  portada?: ReactNode
  titulo?: string
  /** Lo que dice la caja vacía. */
  ejemplo?: string
  /** Cómo se dibujan los resultados, si no es como siempre (NAPIA: Resultados.tsx). */
  dibujar?: (v: VistaBuscar) => ReactNode
  /** Busca esto apenas llega (NAPIA: «Buscar el disco entero» desde «Buscar de otra forma»); `n` distinto busca de nuevo. */
  inicial?: { texto: string; n: number }
}

export function BuscarMusica({ api, accion, onElegir, bajar, avisarGrande, calidad, spotify, antes, discos, exige, foco, linkSuma, inicial, portada, titulo, ejemplo, dibujar }: BuscarMusicaProps) {
  const [discosDe, setDiscosDe] = useState<ArtistaHallado | null>(null)
  const [texto, setTexto] = useState('')
  const [buscado, setBuscado] = useState('')
  const [ocupado, setOcupado] = useState<'buscando' | 'cargando' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [hallazgo, setHallazgo] = useState<Hallazgo | null>(null)
  const [marcas, setMarcas] = useState<Map<string, Marca | null>>(new Map())
  const [notas, setNotas] = useState<Map<string, string | null>>(new Map())
  const [elegida, setElegida] = useState<ListaHallada | null>(null)
  const [sueltos, setSueltos] = useState<Set<string>>(new Set())
  const [verVersiones, setVerVersiones] = useState(false)
  const [cuantos, setCuantos] = useState(10)
  const [confirmar, setConfirmar] = useState<{ e: Estimacion; l: ListaHallada; fn: Bajar } | null>(null)
  // la búsqueda que vale es la última
  const vuelta = useRef(0), enCurso = useRef(''), marcasYa = useRef(marcas)
  marcasYa.current = marcas
  const limpio = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')

  const marcar = async (ts: TemaHallado[]) => {
    if (!api.marcar || !ts.length) return
    // sin marcas (falló la base) cuenta como "no lo tenés": el botón de arriba aparece igual
    const tuyo = await api.loTuyo?.(ts).catch(() => null)
    if (tuyo) setNotas((x) => { const y = new Map(x); ts.forEach((t, i) => y.set(clave(t), tuyo[i]?.nota ?? null)); return y })
    const m = tuyo ? tuyo.map((x) => x?.marca ?? null) : await api.marcar(ts).catch(() => [] as (Marca | null)[])
    const y = new Map(marcasYa.current); ts.forEach((t, i) => y.set(clave(t), m[i] ?? null))
    marcasYa.current = y; setMarcas(y)
  }
  const trabajar = async (que: 'buscando' | 'cargando', fn: () => Promise<void>) => {
    setOcupado(que); setError(null); setConfirmar(null)
    try { await fn() } catch (e) { setError(limpio(e)) } finally { setOcupado(null) }
  }
  const limpiar = () => { setDiscosDe(null); setElegida(null); setSueltos(new Set()); setHallazgo(null); setTexto(''); setBuscado(''); enCurso.current = '' }
  const elegir = async (l: ListaHallada, fn: Bajar, seguro = false) => {
    const e = estimar(l.temas.filter((t) => marcasYa.current.get(clave(t)) !== 'tenes'), calidad)
    if (avisarGrande && e.grande && !seguro) { setConfirmar({ e, l, fn }); return }
    setConfirmar(null)
    try { await fn(l) } catch (x) { setError(limpio(x)); return }
    limpiar()
  }
  /** La línea de arriba: lo que baja su botón (o lo cambiado a mano). */
  const bajarArriba = async (h: Hallazgo | null, q: string, cambiado?: TemaHallado) => {
    const a = arribaDe(h, q, cuantos)
    const loTenes = !!bajar.noSiLoTenes && a?.tipo === 'tema' && marcasYa.current.get(clave(a.tema)) === 'tenes'
    const x = queBaja(a, { cambiado, loTenes, nombre: nombreSueltos(), escrito: T.escrito })
    if (x?.tipo === 'lista') return elegir(x.lista, bajar.fn)
    if (x?.tipo === 'artista') await trabajar('cargando', async () => elegir(await api.masEscuchado(x.artista, x.cuantos), bajar.fn))
  }
  const buscar = async (q: string, talCual = false) => {
    const n = ++vuelta.current
    enCurso.current = q
    setOcupado('buscando'); setError(null); setConfirmar(null)
    try {
      // sin red ni se intenta: se dice enseguida (el resto de los cortes los detecta core/buscar.ts)
      const h: Hallazgo = typeof navigator !== 'undefined' && navigator.onLine === false ? { tipo: 'sinConexion' } : await api.buscar(q, talCual)
      if (n !== vuelta.current) return
      setHallazgo(h); setBuscado(q); setDiscosDe(null); setElegida(h.tipo === 'lista' ? h.lista : null); setSueltos(new Set()); setVerVersiones(false)
      if (h.tipo === 'resultados') await marcar([...h.temas, ...h.versiones])
      // el link de una playlist es una lista explícita: se suma sola (con «Deshacer» en el programa)
      if (n === vuelta.current && h.tipo === 'lista' && linkSuma) await elegir(h.lista, bajar.fn)
    } catch (e) { if (n === vuelta.current) setError(limpio(e)) } finally { if (n === vuelta.current) { setOcupado(null); enCurso.current = '' } }
  }
  useEffect(() => { if (inicial?.texto) { setTexto(inicial.texto); void buscar(inicial.texto) } }, [inicial?.n]) // eslint-disable-line react-hooks/exhaustive-deps
  // busca sola un rato después de la última tecla
  useEffect(() => {
    const q = texto.trim()
    if (!q && portada && buscado) { vuelta.current++; limpiar(); setOcupado(null); return } // borraron la caja: vuelve la portada
    if (q.length < 2 || q === buscado || q === enCurso.current) return
    const t = setTimeout(() => void buscar(q), ESPERA)
    return () => clearTimeout(t)
  }, [texto]) // eslint-disable-line react-hooks/exhaustive-deps
  // Enter solo busca (el autor, 14/12): sumar a la tanda es siempre un botón de un resultado
  const enter = () => {
    const q = texto.trim()
    if (q && q !== buscado && enCurso.current !== q) void buscar(q)
  }
  const verArtista = (a: ArtistaHallado, k = cuantos) => trabajar('cargando', async () => { setElegida(await api.masEscuchado(a, k)) })
  const verPlaylist = (p: PlaylistHallada) => trabajar('cargando', async () => { setElegida(await api.playlist(p)) })
  useEffect(() => { if (elegida) void marcar(elegida.temas) }, [elegida]) // eslint-disable-line react-hooks/exhaustive-deps

  const r = hallazgo?.tipo === 'resultados' ? hallazgo : null
  const arriba = arribaDe(hallazgo, buscado, cuantos)
  // lo escrito parece un artista y Deezer no lo tiene: se dice, con la salida directa a Soulseek
  const sinArtista = !ocupado && !elegida && arriba?.tipo === 'literal' && pareceArtista(buscado)
  const delMejor = r?.mejor?.tipo === 'tema' ? clave(r.mejor.tema) : null
  const temasVisibles = r ? [...r.temas, ...(verVersiones ? r.versiones : [])].filter((t) => clave(t) !== delMejor) : []
  const aviso = (de: 'arriba' | 'abajo') => confirmar && (confirmar.fn === bajar.fn) === (de === 'arriba') && (
    <Aviso tone="atencion" className="buscar-grande">
      {textoGrande(confirmar.e)} <Info tip={T.grandeTip} />
      <div className="row" style={{ marginTop: 'var(--sp-2)' }}>
        <Boton size="sm" onClick={() => void elegir(confirmar.l, confirmar.fn, true)}>{T.siSeguro}</Boton>
        <Boton size="sm" variant="ghost" onClick={() => setConfirmar(null)}>{T.mejorNo}</Boton>
      </div>
    </Aviso>
  )
  // PAILA: el botón espera a saber si ya lo tenés (y si lo tenés, no va)
  const loTenes = (t: TemaHallado) => marcas.get(clave(t)) === 'tenes' || (!!api.marcar && !marcas.has(clave(t)))
  // lo que dibuja BuscarVista: la lógica queda acá
  const vista: VistaBuscar = {
    api, exige, arriba, buscado, corregido: r?.corregido, onTalCual: () => void buscar(buscado, true), tuya: (t) => { const m = marcas.get(clave(t)); return m ? { marca: m, nota: notas.get(clave(t)) ?? null } : null }, ocupado: !!ocupado || !!confirmar, temas: temasVisibles, versionesOcultas: !verVersiones && r ? r.versiones.length : 0, onVerVersiones: () => setVerVersiones(true),
    artistas: r?.artistas ?? [], discos: r?.discos ?? [], playlists: r?.playlists ?? [], pildora: (t) => <PildoraMarca m={marcas.get(clave(t))} />, sinBoton: (t) => !!bajar.noSiLoTenes && loTenes(t), aviso,
    etiqueta: bajar.etiqueta, accion, onBajarArriba: () => void bajarArriba(hallazgo, buscado), onBajarEscrito: (t) => void bajarArriba(hallazgo, buscado, t),
    onBajarTema: (t) => void elegir({ nombre: nombreSueltos(), fuente: DEEZER, temas: [t] }, bajar.fn), onSumar: (l) => void elegir(l, onElegir), clave, sueltos, nombreSueltos, cuantos, onCuantos: setCuantos,
    onSuelto: (t) => setSueltos((x) => { const y = new Set(x); if (!y.delete(clave(t))) y.add(clave(t)); return y }),
    onArtista: (a, k) => { if (k) setCuantos(k); void verArtista(a, k) }, onDiscografia: discos && api.discografia ? setDiscosDe : undefined, onPlaylist: (p) => void verPlaylist(p),
    onDisco: api.disco ? (d) => void trabajar('cargando', async () => { setElegida(await api.disco!(d)) }) : undefined,
    elegida, elegidaResumen: elegida ? T.resumen(elegida.temas.length, elegida.temas.filter((t) => marcas.get(clave(t)) === 'tenes').length) : '',
    onVolver: hallazgo?.tipo !== 'lista' ? () => { setElegida(null); setConfirmar(null) } : undefined,
  }

  const vacia = !!portada && !texto.trim() && !hallazgo && !ocupado && !error
  return (
    <div className={`buscar buscar-nueva buscar-tarjetas${portada ? ' con-portada' : ''}`}>
      {vacia && titulo && <h1 className="titulo">{titulo}</h1>}
      <div className="row buscar-caja">
        {!portada && <span className="buscar-lupa" aria-hidden><Icon name="search" size={18} /></span>}
        <input type="search" autoFocus={foco} aria-label={T.caja} value={texto} placeholder={ejemplo ?? T.ejemplo} onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') enter() }} />
        {!portada && <Info tip={antes ? T.cajaTipTuya : T.cajaTip} />}
        {ocupado && <span className="muted small buscar-ocupado">{ocupado === 'buscando' ? T.buscando : T.cargando}</span>}
        {vacia && <Boton className="buscar-boton" title={T.cajaTip} onClick={enter}>{T.buscar}</Boton>}
      </div>
      {vacia && portada}
      {antes?.(texto)}
      {hallazgo?.tipo === 'sinConexion' && <Aviso tone="atencion">{T.sinConexion}{antes ? ` ${T.loTuyo}` : ''}</Aviso>}
      {error && <Aviso tone="error">{error}</Aviso>}
      {sinArtista && (
        <Aviso tone="atencion"><b>{T.noEsta(buscado)}</b> <span className="small">{T.noEstaSub}</span>
          {!dibujar && <div className="row" style={{ marginTop: 'var(--sp-2)' }}><Boton size="sm" disabled={!!ocupado} onClick={() => void bajarArriba(hallazgo, buscado, literal(buscado))}>{T.directo(buscado)}</Boton></div>}
        </Aviso>
      )}
      {hallazgo?.tipo === 'spotify' && <Aviso tone="info">{T.spotify}{spotify && <div className="row" style={{ marginTop: 'var(--sp-2)' }}>{spotify(hallazgo.link)}</div>}</Aviso>}
      {hallazgo?.tipo === 'otroLink' && <Aviso tone="info">{T.otroLink(hallazgo.sitio)}</Aviso>}
      {arriba && antes && <h3>{T.enInternet}<Info tip={T.enInternetTip} /></h3>}

      {discosDe && discos && api.discografia && api.temasDeDisco ? (
        <BuscarDiscos artista={discosDe} api={{ discografia: api.discografia, temasDeDisco: api.temasDeDisco, marcar: api.marcar, tapasDeArtista: api.tapasDeArtista, imagen: api.imagen }} accion={discos.accion} avisarGrande={avisarGrande && !dibujar} calidad={calidad}
          grande={textoGrande} grandeTip={T.grandeTip} tamano={tamano} onVolver={() => setDiscosDe(null)} onListas={async (ls) => { await discos.onListas(ls); if (dibujar) setDiscosDe(null); else limpiar() }} />
      ) : dibujar ? !vacia && dibujar(vista) : <BuscarVista v={vista} />}
    </div>
  )
}
