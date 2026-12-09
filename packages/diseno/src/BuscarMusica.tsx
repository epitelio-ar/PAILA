// La caja de búsqueda de NAPIA y de PAILA (DECISIONES 09/12, diseño final): una sola caja para un tema, un artista o una playlist
// de Deezer (por link o por nombre). Busca sola mientras escribís; arriba, en grande, lo mejor con lo que se va a bajar, y Enter
// lo baja (BuscarArriba.tsx): si escribiste mal, se corrige solo; si los catálogos no lo tienen, se baja tal como lo escribiste.
// Abajo, el resto (otros temas, versiones, artistas, playlists), por si no era ese. Lo que ya tenés sale marcado. De dónde baja
// solo se dice en la ⓘ. La búsqueda la hace el programa (`api`, con @paila/core/buscar). En PAILA, `antes` pone primero lo de
// tu música (al instante, sin internet); sin conexión, la caja lo dice en una línea y lo tuyo anda igual.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { arribaDe, estimar, literal, queBaja, type ArtistaHallado, type BuscarApi, type Estimacion, type Hallazgo, type ListaHallada, type Marca, type PlaylistHallada, type TemaHallado } from '@paila/shared/buscar'
import type { Calidad, NapiaList } from '@paila/shared/napia'
import { cant, num, textos } from '@paila/shared/idioma'
import { Boton } from './Boton'
import { BuscarArriba } from './BuscarArriba'
import { BuscarDiscos } from './BuscarDiscos'
import { Aviso } from './Caja'
import { Info } from './Info'
import { Pildora, type TonoPildora } from './Nota'

const T = textos({
  caja: { es: 'Buscar un tema, un artista o una playlist', en: 'Search for a track, an artist or a playlist' },
  ejemplo: { es: 'Soda Stereo, Virus Wadu Wadu o el link de una playlist de Deezer', en: 'Soda Stereo, Virus Wadu Wadu or a Deezer playlist link' },
  buscando: { es: 'Buscando…', en: 'Searching…' },
  cargando: { es: 'Trayendo la lista…', en: 'Fetching the list…' },
  cajaTip: {
    es: 'Escribí un tema, un artista o pegá el link de una playlist de Deezer: arriba aparece lo mejor y Enter lo baja. Los nombres se buscan en Deezer y MusicBrainz, sin cuenta; lo que se baja sale de Soulseek, una red donde la gente comparte su música.',
    en: 'Type a track, an artist or paste a Deezer playlist link: the best match shows up on top and Enter downloads it. Names are looked up on Deezer and MusicBrainz, no account needed; downloads come from Soulseek, a network where people share their music.',
  },
  cajaTipTuya: {
    es: 'Primero busca en tu música, al instante y sin internet. Después en Deezer y MusicBrainz, sin cuenta: arriba, lo mejor, con si ya lo tenés. Si no, "Bajar con NAPIA" se lo manda a NAPIA, que lo baja de Soulseek (una red donde la gente comparte su música).',
    en: 'First it searches your music, instantly and without internet. Then Deezer and MusicBrainz, no account needed: the best match on top, saying if you have it. If not, "Download with NAPIA" sends it to NAPIA, which downloads it from Soulseek (a network where people share their music).',
  },
  artistas: { es: 'Artistas', en: 'Artists' },
  temas: { es: 'Temas', en: 'Tracks' },
  playlists: { es: 'Playlists', en: 'Playlists' },
  fans: { es: (f: string, d: number) => `${f} fans · ${cant(d, 'disco', 'discos')}`, en: (f: string, d: number) => `${f} fans · ${cant(d, 'album', 'albums')}` },
  masEscuchado: { es: 'Lo más escuchado', en: 'Most played' },
  discos: { es: 'Discos', en: 'Albums' },
  discosTip: { es: 'Sus discos, para elegir cuáles: los de estudio vienen tildados. Cada uno queda en su carpeta.', en: 'Their albums, to pick which ones: studio albums come ticked. Each one goes in its own folder.' },
  masEscuchadoTip: { es: 'Los temas más escuchados del artista en Deezer, en la versión de estudio (sin en vivo ni remixes). Cada uno se pide con su disco original, no con el compilado.', en: "The artist's most played tracks on Deezer, in the studio version (no live or remixes). Each is requested with its original album, not the compilation." },
  cuantos: { es: 'Cuántos temas', en: 'How many tracks' },
  ver: { es: 'Ver', en: 'View' },
  dePl: { es: (n: number, de: string | null) => `${cant(n, 'tema', 'temas')}${de ? ` · de ${de}` : ''}`, en: (n: number, de: string | null) => `${cant(n, 'track', 'tracks')}${de ? ` · by ${de}` : ''}` },
  playlistsTip: { es: 'Playlists públicas de Deezer, de cualquier persona: mirá la lista antes de sumarla.', en: "Public Deezer playlists, made by anyone: check the list before adding it." },
  versiones: { es: (n: number) => `${cant(n, 'versión en vivo o remix, oculta', 'versiones en vivo o remix, ocultas')}`, en: (n: number) => `${cant(n, 'live or remix version, hidden', 'live or remix versions, hidden')}` },
  versionesTip: { es: 'De fábrica se muestra la versión de estudio. Si querés la en vivo o un remix, mostralas, o escribí "en vivo" en la búsqueda.', en: 'The studio version is shown by default. If you want the live one or a remix, show them, or type "live" in the search.' },
  mostrar: { es: 'Mostrar', en: 'Show' },
  sumarSueltos: { es: (n: number) => cant(n, 'tema elegido', 'temas elegidos'), en: (n: number) => cant(n, 'track chosen', 'tracks chosen') },
  tenes: { es: 'Ya lo tenés', en: 'You have it' },
  mejorar: { es: 'Lo tenés en mala calidad', en: 'You have it in low quality' },
  mejorarTip: { es: 'Se busca uno mejor para reemplazar tu copia.', en: 'A better one is searched for, to replace your copy.' },
  quizas: { es: 'Tenés uno parecido', en: 'You have a similar one' },
  yMas: { es: (k: string) => `y ${k} más`, en: (k: string) => `and ${k} more` },
  resumen: { es: (n: number, ya: number) => `${cant(n, 'tema', 'temas')}${ya ? ` · ya tenés ${num(ya)}` : ''}`, en: (n: number, ya: number) => `${cant(n, 'track', 'tracks')}${ya ? ` · you already have ${num(ya)}` : ''}` },
  cortada: { es: (n: string) => `La playlist es más larga: se traen los primeros ${n} temas.`, en: (n: string) => `The playlist is longer: the first ${n} tracks are fetched.` },
  volver: { es: 'Volver a los resultados', en: 'Back to results' },
  otraBusqueda: { es: 'Otra búsqueda', en: 'Another search' },
  spotify: { es: 'Spotify no deja leer sus listas sin una cuenta paga. Bajá el CSV en Chosic o Exportify y traelo como archivo.', en: "Spotify doesn't let its lists be read without a paid account. Download the CSV from Chosic or Exportify and bring it in as a file." },
  otroLink: { es: (s: string) => `Los links de ${s} todavía no se leen. Escribí el nombre del artista, del tema o de la playlist.`, en: (s: string) => `${s} links can't be read yet. Type the name of the artist, track or playlist.` },
  grande: {
    es: (t: number, tam: string, tiempo: string) => `Son ${cant(t, 'tema', 'temas')}, unos ${tam}, ${tiempo} más o menos. ¿Seguro?`,
    en: (t: number, tam: string, tiempo: string) => `That's ${cant(t, 'track', 'tracks')}, about ${tam}, roughly ${tiempo}. Sure?`,
  },
  grandeTip: { es: 'Es una cuenta gruesa: depende de la calidad elegida, de cuánta gente lo comparte y de tu conexión. Soulseek deja hacer pocas búsquedas por minuto, así que una lista grande tarda.', en: 'A rough estimate: it depends on the chosen quality, how many people share it and your connection. Soulseek allows few searches per minute, so a big list takes a while.' },
  siSeguro: { es: 'Sí, sumarla', en: 'Yes, add it' },
  mejorNo: { es: 'Mejor no', en: 'Better not' },
  minutos: { es: (n: number) => `unos ${cant(n, 'minuto', 'minutos')}`, en: (n: number) => `about ${cant(n, 'minute', 'minutes')}` },
  horas: { es: (n: string) => `unas ${n} horas`, en: (n: string) => `about ${n} hours` },
  sinConexion: { es: 'Sin internet: lo de Deezer no está ahora. Probá de nuevo cuando vuelva la conexión.', en: "No internet: Deezer isn't available right now. Try again when the connection is back." },
  loTuyo: { es: 'Lo de tu música, arriba, anda igual.', en: 'Your music, above, works anyway.' },
  enInternet: { es: 'En internet', en: 'On the internet' },
  enInternetTip: { es: 'Lo que encontró Deezer, con lo que ya tenés marcado. Lo que te falta se puede pedir.', en: 'What Deezer found, with what you already have marked. What you are missing can be requested.' },
  noEsta: { es: '¿No está lo que buscás?', en: "Not what you're looking for?" },
  igual: { es: 'Bajarlo igual tal como lo escribiste', en: 'Download it anyway just as you typed it' },
  escrito: { es: 'Escrito a mano', en: 'Typed by hand' },
  otros: { es: 'Otros temas', en: 'Other tracks' },
})

const VISTA = 12
// el nombre de la fuente no se traduce
// idioma-ok
const DEEZER = 'Deezer'
const mmss = (s: number | null) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '')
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

/** Cuánto se espera después de la última tecla para buscar. */
const ESPERA = 450
type Bajar = (l: ListaHallada) => void | Promise<void>

export interface BuscarMusicaProps {
  api: BuscarApi
  /** El botón de lo elegido abajo: "Sumar a la tanda" (NAPIA), "Ver qué tengo" (PAILA). */
  accion: string
  onElegir: Bajar
  /** La línea de arriba (y Enter): "Bajar" (NAPIA: suma y arranca) o "Bajar con NAPIA" (PAILA). `noSiLoTenes`: lo que ya tenés no se ofrece. */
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
}

export function BuscarMusica({ api, accion, onElegir, bajar, avisarGrande, calidad, spotify, antes, discos }: BuscarMusicaProps) {
  const [discosDe, setDiscosDe] = useState<ArtistaHallado | null>(null)
  const [texto, setTexto] = useState('')
  const [buscado, setBuscado] = useState('')
  const [ocupado, setOcupado] = useState<'buscando' | 'cargando' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [hallazgo, setHallazgo] = useState<Hallazgo | null>(null)
  const [marcas, setMarcas] = useState<Map<string, Marca | null>>(new Map())
  const [elegida, setElegida] = useState<ListaHallada | null>(null)
  const [sueltos, setSueltos] = useState<Set<string>>(new Set())
  const [verVersiones, setVerVersiones] = useState(false)
  const [cuantos, setCuantos] = useState(10)
  const [confirmar, setConfirmar] = useState<{ e: Estimacion; l: ListaHallada; fn: Bajar } | null>(null)
  // la búsqueda que vale es la última; Enter antes de que llegue baja apenas llega
  const vuelta = useRef(0), enCurso = useRef(''), enterCon = useRef<string | null>(null), marcasYa = useRef(marcas)
  marcasYa.current = marcas
  const limpio = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')

  const marcar = async (ts: TemaHallado[]) => {
    if (!api.marcar || !ts.length) return
    // sin marcas (falló la base) cuenta como "no lo tenés": el botón de arriba aparece igual
    const m = await api.marcar(ts).catch(() => [] as (Marca | null)[])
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
  // el nombre de una lista de temas sueltos es el de su carpeta: se escribe siempre igual, en cualquier idioma
  // idioma-ok
  const nombreSueltos = () => `Temas sueltos ${new Date().toLocaleDateString('es-AR').replace(/\//g, '-')}`
  /** La línea de arriba: lo que baja Enter (o lo cambiado a mano). */
  const bajarArriba = async (h: Hallazgo | null, q: string, cambiado?: TemaHallado) => {
    const a = arribaDe(h, q, cuantos)
    const loTenes = !!bajar.noSiLoTenes && a?.tipo === 'tema' && marcasYa.current.get(clave(a.tema)) === 'tenes'
    const x = queBaja(a, { cambiado, loTenes, nombre: nombreSueltos(), escrito: T.escrito })
    if (x?.tipo === 'lista') return elegir(x.lista, bajar.fn)
    if (x?.tipo === 'artista') await trabajar('cargando', async () => elegir(await api.masEscuchado(x.artista, x.cuantos), bajar.fn))
  }
  const buscar = async (q: string) => {
    const n = ++vuelta.current
    enCurso.current = q
    setOcupado('buscando'); setError(null); setConfirmar(null)
    try {
      // sin red ni se intenta: se dice enseguida (el resto de los cortes los detecta core/buscar.ts)
      const h: Hallazgo = typeof navigator !== 'undefined' && navigator.onLine === false ? { tipo: 'sinConexion' } : await api.buscar(q)
      if (n !== vuelta.current) return
      setHallazgo(h); setBuscado(q); setDiscosDe(null); setElegida(h.tipo === 'lista' ? h.lista : null); setSueltos(new Set()); setVerVersiones(false)
      if (h.tipo === 'resultados') await marcar([...h.temas, ...h.versiones])
      if (n === vuelta.current && enterCon.current === q) { enterCon.current = null; await bajarArriba(h, q) }
    } catch (e) { if (n === vuelta.current) setError(limpio(e)) } finally { if (n === vuelta.current) { setOcupado(null); enCurso.current = '' } }
  }
  // busca sola un rato después de la última tecla
  useEffect(() => {
    const q = texto.trim()
    if (q.length < 2 || q === buscado || q === enCurso.current) return
    const t = setTimeout(() => void buscar(q), ESPERA)
    return () => clearTimeout(t)
  }, [texto]) // eslint-disable-line react-hooks/exhaustive-deps
  const enter = () => {
    const q = texto.trim()
    if (!q) return
    if (hallazgo && buscado === q && !ocupado) { void bajarArriba(hallazgo, q); return }
    enterCon.current = q
    if (enCurso.current !== q) void buscar(q)
  }
  const verArtista = (a: ArtistaHallado) => trabajar('cargando', async () => { setElegida(await api.masEscuchado(a, cuantos)) })
  const verPlaylist = (p: PlaylistHallada) => trabajar('cargando', async () => { setElegida(await api.playlist(p)) })
  useEffect(() => { if (elegida) void marcar(elegida.temas) }, [elegida]) // eslint-disable-line react-hooks/exhaustive-deps

  const r = hallazgo?.tipo === 'resultados' ? hallazgo : null
  const arriba = arribaDe(hallazgo, buscado, cuantos)
  const delMejor = r?.mejor?.tipo === 'tema' ? clave(r.mejor.tema) : null
  const temasVisibles = r ? [...r.temas, ...(verVersiones ? r.versiones : [])].filter((t) => clave(t) !== delMejor) : []
  const elegidosSueltos = temasVisibles.filter((t) => sueltos.has(clave(t)))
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
  const tenes = arriba?.tipo === 'tema' && (marcas.get(clave(arriba.tema)) === 'tenes' || (!!api.marcar && !marcas.has(clave(arriba.tema))))

  return (
    <div className="buscar">
      <div className="row buscar-caja">
        <input type="search" aria-label={T.caja} value={texto} placeholder={T.ejemplo} onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') enter() }} />
        <Info tip={antes ? T.cajaTipTuya : T.cajaTip} />
      </div>
      {antes?.(texto)}
      {hallazgo?.tipo === 'sinConexion' && <Aviso tone="atencion">{T.sinConexion}{antes ? ` ${T.loTuyo}` : ''}</Aviso>}
      {ocupado && <p className="muted small">{ocupado === 'buscando' ? T.buscando : T.cargando}</p>}
      {error && <Aviso tone="error">{error}</Aviso>}
      {hallazgo?.tipo === 'spotify' && <Aviso tone="info">{T.spotify}{spotify && <div className="row" style={{ marginTop: 'var(--sp-2)' }}>{spotify(hallazgo.link)}</div>}</Aviso>}
      {hallazgo?.tipo === 'otroLink' && <Aviso tone="info">{T.otroLink(hallazgo.sitio)}</Aviso>}
      {arriba && antes && <h3>{T.enInternet}<Info tip={T.enInternetTip} /></h3>}
      {arriba && <BuscarArriba key={buscado} arriba={arriba} corregido={r?.corregido} etiqueta={bajar.etiqueta} ocupado={!!ocupado || !!confirmar}
        marca={arriba.tipo === 'tema' ? <PildoraMarca m={marcas.get(clave(arriba.tema))} /> : null} sinBoton={bajar.noSiLoTenes && tenes}
        onBajar={(t) => void bajarArriba(hallazgo, buscado, t)} />}
      {aviso('arriba')}

      {discosDe && discos && api.discografia && api.temasDeDisco ? (
        <BuscarDiscos artista={discosDe} api={{ discografia: api.discografia, temasDeDisco: api.temasDeDisco, marcar: api.marcar }} accion={discos.accion} avisarGrande={avisarGrande} calidad={calidad}
          grande={textoGrande} grandeTip={T.grandeTip} tamano={tamano} onVolver={() => setDiscosDe(null)} onListas={async (ls) => { await discos.onListas(ls); limpiar() }} />
      ) : elegida ? (
        <div className="buscar-elegida">
          <div className="row"><b>{elegida.nombre}</b><Pildora>{elegida.fuente}</Pildora>
            <span className="muted small">{T.resumen(elegida.temas.length, elegida.temas.filter((t) => marcas.get(clave(t)) === 'tenes').length)}</span></div>
          {elegida.cortada && <Aviso tone="atencion">{T.cortada(num(elegida.temas.length))}</Aviso>}
          <div className="buscar-lista">
            {elegida.temas.slice(0, VISTA).map((t, i) => (
              <div key={i} className="buscar-fila"><span className="num muted">{i + 1}</span><span className="ellipsis">{t.artist ? `${t.artist} - ` : ''}{t.title}</span><PildoraMarca m={marcas.get(clave(t))} /><span className="num muted">{mmss(t.duration)}</span></div>
            ))}
            {elegida.temas.length > VISTA && <div className="buscar-fila muted"><span /><span>{T.yMas(num(elegida.temas.length - VISTA))}</span><span /><span /></div>}
          </div>
          {aviso('abajo')}
          <div className="row">
            <Boton disabled={!elegida.temas.length || !!confirmar} onClick={() => void elegir(elegida, onElegir)}>{accion}</Boton>
            {hallazgo?.tipo !== 'lista' && <Boton variant="ghost" onClick={() => { setElegida(null); setConfirmar(null) }}>{T.volver}</Boton>}
          </div>
        </div>
      ) : r && (
        <div className="buscar-resultados">
          {r.artistas.length > 0 && <section><h4>{T.artistas}</h4>
            {r.artistas.map((a) => (
              <div key={a.id} className="row buscar-item">
                <b>{a.nombre}</b><span className="muted small">{T.fans(num(a.fans), a.discos)}</span>
                <span className="push-right row">
                  <select aria-label={T.cuantos} value={cuantos} onChange={(e) => setCuantos(Number(e.target.value))}>{[10, 25, 50].map((k) => <option key={k} value={k}>{k}</option>)}</select>
                  <Boton size="sm" variant="ghost" disabled={!!ocupado} onClick={() => void verArtista(a)}>{T.masEscuchado}</Boton><Info tip={T.masEscuchadoTip} />
                  {discos && api.discografia && <><Boton size="sm" variant="ghost" disabled={!!ocupado} onClick={() => setDiscosDe(a)}>{T.discos}</Boton><Info tip={T.discosTip} /></>}
                </span>
              </div>
            ))}
          </section>}
          {(temasVisibles.length > 0 || r.versiones.length > 0) && <section><h4>{T.otros}</h4>
            {temasVisibles.map((t) => (
              <label key={clave(t)} className="row buscar-item">
                <input type="checkbox" checked={sueltos.has(clave(t))} onChange={(e) => setSueltos((s) => { const x = new Set(s); if (e.target.checked) x.add(clave(t)); else x.delete(clave(t)); return x })} />
                <span className="ellipsis">{t.artist} - {t.title}</span><span className="muted small ellipsis">{[mmss(t.duration), t.album].filter(Boolean).join(' · ')}</span>
                <PildoraMarca m={marcas.get(clave(t))} />
              </label>
            ))}
            {!verVersiones && r.versiones.length > 0 && <div className="row muted small">{T.versiones(r.versiones.length)}<Info tip={T.versionesTip} /><button className="link" onClick={() => setVerVersiones(true)}>{T.mostrar}</button></div>}
            {elegidosSueltos.length > 0 && <>
              {aviso('abajo')}
              <div className="row"><span className="small">{T.sumarSueltos(elegidosSueltos.length)}</span><Boton disabled={!!confirmar} onClick={() => void elegir({ nombre: nombreSueltos(), fuente: DEEZER, temas: elegidosSueltos }, onElegir)}>{accion}</Boton></div>
            </>}
          </section>}
          {r.playlists.length > 0 && <section><h4>{T.playlists}<Info tip={T.playlistsTip} /></h4>
            {r.playlists.map((p) => (
              <div key={p.id} className="row buscar-item">
                <b className="ellipsis">{p.titulo}</b><span className="muted small">{T.dePl(p.temas, p.de)}</span>
                <Boton size="sm" variant="ghost" className="push-right" disabled={!!ocupado} onClick={() => void verPlaylist(p)}>{T.ver}</Boton>
              </div>
            ))}
          </section>}
          {arriba?.tipo !== 'literal' && <p className="muted small">{T.noEsta} <button className="link" disabled={!!ocupado} onClick={() => void bajarArriba(hallazgo, buscado, literal(buscado))}>{T.igual}</button></p>}
        </div>
      )}
    </div>
  )
}
