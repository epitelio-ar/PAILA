// Pantalla «Track ID» (¿qué tema es?, el autor 12/12): un solo lugar para saber qué suena. Tres pestañas: «Un audio»
// (se elige cualquier archivo, esté o no en la biblioteca, y PAILA decide sola si es un set o un tema: core/trackid.ts),
// «Sets de tu biblioteca» (el tracklist de siempre, Tracklist.tsx) y «Sin nombre» (los temas de la biblioteca cuyo nombre
// no dice qué tema es, de a muchos; lo que se acepta va a Cambios pendientes).
import { useEffect, useState } from 'react'
import type { TrackIdGuess, TrackIdLote, TrackIdResult, TrackIdSinNombre } from '@paila/shared/types'
import { Aviso, Boton, Cabecera, Casilla, Info, PantallaVacia, Pestanas, Pildora, Rico, type TonoPildora } from '@paila/diseno'
import { cant, num, textos } from '@paila/shared/idioma'
import { JobPanel, useJob, CancelarTrabajo } from './jobs'
import { toast } from './toast'
import { TemaFicha } from './ficha'
import Tracklist from './Tracklist'
import { alPedirTrackId } from './temaAcciones'
import AvisoAcoustid from './AvisoAcoustid'

const T = textos({
  titulo: { es: 'Track ID', en: 'Track ID' },
  sub: { es: '¿Qué tema es?', en: 'What track is this?' },
  info: {
    es: 'Track ID es como le dicen los DJs a averiguar qué tema está sonando. PAILA escucha el audio y lo compara por cómo suena, primero con tu biblioteca y después, si querés, por internet. No cambia nada del archivo.',
    en: 'Track ID is what DJs call finding out which track is playing. PAILA listens to the audio and compares it by how it sounds, first with your library and then, if you want, on the internet. It changes nothing in the file.',
  },
  tabAudio: { es: 'Un audio', en: 'One audio' },
  tabAudioTip: { es: 'Un set entero, un tema o un audio suelto: de tu música o de cualquier carpeta', en: 'A whole set, a track or a loose audio: from your music or from any folder' },
  tabSets: { es: 'Sets de tu biblioteca', en: 'Sets in your library' },
  tabSetsTip: { es: 'Los sets, enganchados y recitales que ya tenés: armar su tracklist, corregirlo y sacarlo', en: 'The sets, mixes and concerts you already have: build their tracklist, fix it and export it' },
  tabSin: { es: 'Sin nombre', en: 'Unnamed' },
  tabSinTip: { es: 'Los temas de tu biblioteca cuyo nombre no dice qué tema es: sin artista o sin título, o con uno como «Track 05»', en: "The tracks in your library whose name doesn't say which track it is: no artist or no title, or one like \"Track 05\"" },
  audioIntro: {
    es: 'Elegí un audio que no sabés qué es: un tema bajado sin nombre, un audio que te mandaron, un set entero. PAILA lo escucha y decide sola si es un tema o un set.',
    en: "Pick an audio you can't name: a track downloaded without a name, an audio someone sent you, a whole set. PAILA listens to it and works out by itself whether it's a track or a set.",
  },
  elegir: { es: 'Elegir un audio…', en: 'Pick an audio…' },
  elegirOtro: { es: 'Elegir otro audio…', en: 'Pick another audio…' },
  internet: { es: 'Buscar también por internet', en: 'Also look it up on the internet' },
  internetDetalle: { es: (audd: boolean) => `AcoustID${audd ? ' y el reconocedor' : ''}`, en: (audd: boolean) => `AcoustID${audd ? ' and the recognizer' : ''}` },
  necesitaClave: { es: 'Necesita la clave de AcoustID (Configuración → Internet)', en: 'Needs the AcoustID key (Settings → Internet)' },
  internetTip: {
    es: 'Lo que no está en tu biblioteca se busca en AcoustID (una base abierta de huellas de sonido: se manda la huella, no el audio). Si prendiste el reconocedor en Configuración, y AcoustID no lo conoce, se le mandan 15 segundos de audio.',
    en: "What isn't in your library is looked up in AcoustID (an open database of sound fingerprints: the fingerprint is sent, not the audio). If you turned on the recognizer in Settings, and AcoustID doesn't know it, 15 seconds of audio are sent to it.",
  },
  esTema: { es: (archivo: string, reloj: string) => `**${archivo}** · ${reloj} · es un tema`, en: (archivo: string, reloj: string) => `**${archivo}** · ${reloj} · it's a track` },
  esSet: { es: (archivo: string, reloj: string, n: number) => `**${archivo}** · ${reloj} · es un set: ${cant(n, 'tema reconocido', 'temas reconocidos')}`, en: (archivo: string, reloj: string, n: number) => `**${archivo}** · ${reloj} · it's a set: ${cant(n, 'track recognized', 'tracks recognized')}` },
  nada: { es: 'No lo reconocí', en: "I couldn't recognize it" },
  nadaTexto: {
    es: 'No suena como nada de tu biblioteca ni lo conocen los servicios de internet que tenés prendidos. Pasa con grabaciones caseras, remixes raros y música muy nueva.',
    en: "It doesn't sound like anything in your library, and the internet services you have turned on don't know it. It happens with home recordings, rare remixes and very new music.",
  },
  biblioteca: { es: 'Ya lo tenés', en: 'You have it' },
  acoustid: { es: 'AcoustID', en: 'AcoustID' },
  audd: { es: 'Reconocedor', en: 'Recognizer' },
  alta: { es: 'seguro', en: 'sure' },
  media: { es: 'probable', en: 'likely' },
  baja: { es: 'dudoso', en: 'doubtful' },
  seguridadTip: {
    es: 'Seguro: más de un minuto suena igual y en el mismo orden. Probable: menos, o lo dijo un servicio de internet. Dudoso: solo un pedacito (puede ser otro tema con un loop parecido); escuchalo antes de creerle.',
    en: 'Sure: over a minute sounds the same, in the same order. Likely: less, or an internet service said so. Doubtful: just a small bit (it may be another track with a similar loop); listen before trusting it.',
  },
  copiar: { es: 'Copiar', en: 'Copy' },
  copiarLista: { es: 'Copiar el tracklist', en: 'Copy the tracklist' },
  copiado: { es: 'Copiado', en: 'Copied' },
  meFalta: { es: 'Me falta', en: "I'm missing it" },
  meFaltaTip: { es: 'Anotarlo para conseguir', en: 'Note it down to get' },
  anotado: { es: 'Anotado para conseguir', en: 'Noted down to get' },
  sinReconocer: { es: 'Sin reconocer', en: 'Not recognized' },
  setNota: {
    es: 'Para corregir este tracklist, guardarlo como .cue o pasarlo a Rekordbox, sumá el set a tu música: aparece en «Sets de tu biblioteca».',
    en: 'To fix this tracklist, save it as .cue or send it to Rekordbox, add the set to your music: it shows up in "Sets in your library".',
  },
  sinIntro: {
    es: (n: number) => `Tenés **${cant(n, 'tema', 'temas')}** sin un nombre que diga qué tema es (sin artista o sin título, o «Track 05»). PAILA los compara por cómo suenan con los que sí tienen nombre y, si hay clave, los busca por internet. Lo que aceptes va a lo que vas a aplicar: ves el antes y el después, y se puede deshacer.`,
    en: (n: number) => `You have **${cant(n, 'track', 'tracks')}** without a name that says which track it is (no artist or no title, or "Track 05"). PAILA compares them by how they sound with the ones that do have a name and, if there's a key, looks them up on the internet. What you accept is added to what you are going to apply: you see the before and after, and it can be undone.`,
  },
  sinVacio: { es: 'Todos tus temas tienen nombre', en: 'All your tracks have a name' },
  sinVacioTexto: { es: 'Acá aparecen los temas de tu biblioteca sin artista o sin título, o con uno como «Track 05».', en: 'Tracks in your library with no artist or no title, or one like "Track 05", show up here.' },
  sinRevisar: { es: (n: number) => ` De esos, ${num(n)} ${n === 1 ? 'está' : 'están'} en «Para revisar», no en tu Música.`, en: (n: number) => ` Of those, ${num(n)} ${n === 1 ? 'is' : 'are'} in “To review”, not in your Music.` },
  sinEspera: { es: (n: number) => ` ${n === 1 ? 'Falta escuchar 1' : `Falta escuchar ${num(n)}`} (o ${n === 1 ? 'dura' : 'duran'} muy poco): todavía no se ${n === 1 ? 'puede' : 'pueden'} identificar.`, en: (n: number) => ` ${num(n)} still ${n === 1 ? 'has' : 'have'} to be listened to (or ${n === 1 ? 'is' : 'are'} too short): ${n === 1 ? "it can't" : "they can't"} be identified yet.` },
  identificar: { es: (n: number) => `Identificar ${n === 1 ? 'el tema' : `los ${num(n)}`}`, en: (n: number) => `Identify ${n === 1 ? 'the track' : `all ${num(n)}`}` },
  identificarTip: {
    es: 'Unos segundos por tema. El reconocedor, si está prendido, se usa como mucho 25 veces por tanda porque cobra por pedido.',
    en: 'A few seconds per track. The recognizer, if turned on, is used at most 25 times per run because it charges per request.',
  },
  loteResumen: { es: (con: number, de: number) => `**${num(con)}** de ${num(de)} con propuesta`, en: (con: number, de: number) => `**${num(con)}** of ${num(de)} with a suggestion` },
  aceptar: { es: (n: number) => `Sumar ${cant(n, 'nombre', 'nombres')} a lo que vas a aplicar`, en: (n: number) => `Add ${cant(n, 'name', 'names')} to what you are going to apply` },
  aceptados: { es: 'Sumado a lo que vas a aplicar: revisalo y aplicalo cuando quieras', en: 'Added to what you are going to apply: review it and apply it whenever you like' },
  elegirNombre: { es: 'Usar este nombre', en: 'Use this name' },
})

type Tab = 'audio' | 'sets' | 'sin'
const TONO: Record<TrackIdGuess['confidence'], TonoPildora> = { alta: 'ok', media: 'info', baja: 'atencion' }
const reloj = (s: number) => { const t = Math.max(0, Math.round(s)), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = t % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}` }
const nombre = (g: { artist: string | null; title: string | null }) => [g.artist, g.title].filter(Boolean).join(' – ')
const copiar = (texto: string) => navigator.clipboard.writeText(texto).then(() => toast(T.copiado, 'ok'))
const falla = (e: unknown) => toast((e as Error).message, 'error')

/** Una propuesta: de dónde salió, qué tan segura, el nombre y lo que se puede hacer con ella. */
function Propuesta({ g, extra }: { g: TrackIdGuess; extra?: React.ReactNode }) {
  return (
    <div className="box-row trackid-fila">
      <Pildora tone={g.source === 'biblioteca' ? 'acento' : 'info'}>{T[g.source]}</Pildora>
      <span className="ellipsis" title={g.rel ?? undefined}><TemaFicha id={g.fileId}>{g.artist ? <span className="muted">{g.artist} – </span> : null}{g.title}</TemaFicha>{g.album ? <span className="muted"> · {g.album}</span> : null}</span>
      <Pildora tone={TONO[g.confidence]}>{T[g.confidence]}</Pildora>
      <span className="row" style={{ gap: 4, justifyContent: 'flex-end' }}>
        {extra}
        <Boton size="sm" variant="ghost" onClick={() => void copiar(nombre(g))}>{T.copiar}</Boton>
        {g.source !== 'biblioteca' && g.artist && <Boton size="sm" variant="ghost" title={T.meFaltaTip} onClick={() => window.paila.addMissingWanted(g.artist!, g.title, null).then(() => toast(T.anotado, 'ok')).catch(falla)}>{T.meFalta}</Boton>}
      </span>
    </div>
  )
}

function UnAudio({ can }: { can: { acoustid: boolean; audd: boolean } }) {
  const [internet, setInternet] = useState(true)
  const [r, setR] = useState<TrackIdResult | null>(null)
  const job = useJob('tracklist')
  const elegir = () => window.paila.trackidArchivo(internet && can.acoustid).then((x) => { if (x) setR(x) }).catch(falla)
  const vistos = r?.entries.filter((e) => e.source) ?? []
  return (
    <>
      <p className="muted small">{T.audioIntro}</p>
      <AvisoAcoustid />
      <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
        <Boton variant={r ? 'ghost' : undefined} disabled={!!job?.running} onClick={elegir}>{r ? T.elegirOtro : T.elegir}</Boton>
        <Casilla checked={internet && can.acoustid} disabled={!can.acoustid} onChange={setInternet} label={T.internet} detail={can.acoustid ? T.internetDetalle(can.audd) : T.necesitaClave} info={T.internetTip} />
      </div>
      {job?.running && <JobPanel job={job} unit="%"><CancelarTrabajo job={job} tipo="tracklist" /></JobPanel>}
      {r && !job?.running && (
        <>
          <p className="small"><Rico texto={r.tipo === 'set' ? T.esSet(r.archivo, reloj(r.seconds), vistos.length) : T.esTema(r.archivo, reloj(r.seconds))} /> <Info tip={T.seguridadTip} /></p>
          {r.note && <Aviso tone="info">{r.note}</Aviso>}
          {r.tipo === 'tema' && (r.guesses.length
            ? <div className="box">{r.guesses.map((g, i) => <Propuesta key={i} g={g} />)}</div>
            : !r.note && <PantallaVacia titulo={T.nada}>{T.nadaTexto}</PantallaVacia>)}
          {r.tipo === 'set' && (
            <>
              <div className="box">
                {r.entries.map((e, i) => (
                  <div key={i} className="box-row trackid-fila set">
                    <span className="num">{reloj(e.start)}</span>
                    {e.source ? <span className="ellipsis" title={e.rel ?? undefined}><TemaFicha id={e.fileId}>{e.artist ? <span className="muted">{e.artist} – </span> : null}{e.title}</TemaFicha></span> : <span className="muted">{T.sinReconocer}</span>}
                    <span>{e.source && e.source !== 'mano' ? <Pildora tone={e.source === 'biblioteca' ? 'acento' : 'info'}>{T[e.source]}</Pildora> : null}</span>
                    <span>{e.source ? <Pildora tone={TONO[e.confidence]}>{T[e.confidence]}</Pildora> : null}</span>
                  </div>
                ))}
              </div>
              <div className="row">
                <Boton disabled={!vistos.length} onClick={() => void copiar(vistos.map((e) => `${reloj(e.start)} ${nombre(e)}`).join('\n'))}>{T.copiarLista}</Boton>
                <span className="muted small">{T.setNota}</span>
              </div>
            </>
          )}
        </>
      )}
    </>
  )
}

/** `ids`: en vez de los sin nombre, los temas que se mandaron con «¿Qué tema es?» (se identifican apenas llegan). */
function SinNombre({ onStaged, onCuenta, ids }: { onStaged: () => void; onCuenta?: (n: number) => void; ids?: number[] }) {
  const [lista, setLista] = useState<TrackIdSinNombre[] | null>(null)
  const [lote, setLote] = useState<TrackIdLote | null>(null)
  // de cada tema, cuál propuesta se acepta (-1: ninguna); por defecto la primera si es segura o probable
  const [elegida, setElegida] = useState<Record<number, number>>({})
  const job = useJob('tracklist')
  const cargar = () => (ids ? Promise.resolve() : window.paila.trackidSinNombre().then((l) => { setLista(l); onCuenta?.(l.length) }))
  useEffect(() => { if (ids) void correr(ids); else void cargar() }, [ids]) // eslint-disable-line react-hooks/exhaustive-deps
  // los que ya se pueden comparar por cómo suenan; el número de arriba es el de todos, igual que en el Inicio
  const listos = lista?.filter((x) => !x.espera), espera = (lista?.length ?? 0) - (listos?.length ?? 0), revisar = lista?.filter((x) => x.revisar).length ?? 0
  const correr = (cuales = listos?.map((x) => x.fileId)) => cuales && window.paila.trackidVarios(cuales).then((l) => {
    setLote(l)
    setElegida(Object.fromEntries(l.temas.map((t) => [t.fileId, t.guesses.length && t.guesses[0].confidence !== 'baja' ? 0 : -1])))
  }).catch(falla)
  const aceptadas = lote?.temas.filter((t) => (elegida[t.fileId] ?? -1) >= 0) ?? []
  const aceptar = () => window.paila.trackidAceptar(aceptadas.map((t) => { const g = t.guesses[elegida[t.fileId]]; return { fileId: t.fileId, artist: g.artist, title: g.title, album: g.album ?? null } }))
    .then(() => { toast(T.aceptados, 'ok'); onStaged(); setLote(null); void cargar() }).catch(falla)

  if (!ids && lista && !lista.length) return <PantallaVacia titulo={T.sinVacio}>{T.sinVacioTexto}</PantallaVacia>
  const con = lote?.temas.filter((t) => t.guesses.length).length ?? 0
  return (
    <>
      {lista && <p className="small"><Rico texto={T.sinIntro(lista.length)} />{revisar > 0 && T.sinRevisar(revisar)}{espera > 0 && T.sinEspera(espera)}</p>}
      <div className="row">
        {!ids && !!listos?.length && <><Boton variant={lote ? 'ghost' : undefined} disabled={!!job?.running} onClick={() => void correr()}>{T.identificar(listos.length)}</Boton>
        <Info tip={T.identificarTip} /></>}
        {lote && <Boton disabled={!aceptadas.length} onClick={() => void aceptar()}>{T.aceptar(aceptadas.length)}</Boton>}
      </div>
      {job?.running && <JobPanel job={job}><CancelarTrabajo job={job} tipo="tracklist" /></JobPanel>}
      {lote && !job?.running && (
        <>
          <p className="small"><Rico texto={T.loteResumen(con, lote.temas.length)} /> <Info tip={T.seguridadTip} /></p>
          {lote.note && <Aviso tone="info">{lote.note}</Aviso>}
          {ids && !con && <PantallaVacia titulo={T.nada}>{T.nadaTexto}</PantallaVacia>}
          {lote.temas.filter((t) => t.guesses.length).map((t) => (
            <div key={t.fileId} className="box">
              <div className="box-head ellipsis" title={t.rel}><TemaFicha id={t.fileId}>{t.rel.split('/').pop()}</TemaFicha> <span className="muted">· {reloj(t.seconds)}</span></div>
              {t.guesses.map((g, i) => (
                <Propuesta key={i} g={g} extra={<Casilla checked={elegida[t.fileId] === i} onChange={(on) => setElegida({ ...elegida, [t.fileId]: on ? i : -1 })} label={T.elegirNombre} />} />
              ))}
            </div>
          ))}
        </>
      )}
    </>
  )
}

export default function TrackId({ onStaged }: { onStaged: () => void }) {
  const [tab, setTab] = useState<Tab>('audio')
  const [can, setCan] = useState<{ acoustid: boolean; audd: boolean }>({ acoustid: false, audd: false })
  const [sin, setSin] = useState<number | undefined>(undefined)
  // los temas que llegan del clic derecho o de la ficha («¿Qué tema es?»): se identifican en «Un audio»
  const [pedidos, setPedidos] = useState<number[] | null>(null)
  useEffect(() => alPedirTrackId((ids) => { setPedidos(ids); setTab('audio') }), [])
  useEffect(() => {
    void window.paila.tracklistInternet().then(setCan)
    void window.paila.trackidSinNombre().then((l) => setSin(l.length))
  }, [])
  return (
    <div className="page trackid">
      <Cabecera nivel={2} titulo={T.titulo} sub={T.sub} info={T.info} />
      <Pestanas value={tab} onChange={setTab} items={[
        { key: 'audio' as Tab, label: T.tabAudio, title: T.tabAudioTip },
        { key: 'sets' as Tab, label: T.tabSets, title: T.tabSetsTip },
        { key: 'sin' as Tab, label: T.tabSin, title: T.tabSinTip, count: sin == null ? undefined : num(sin) },
      ]} />
      {tab === 'audio' && pedidos && <><SinNombre ids={pedidos} onStaged={onStaged} /><div className="row"><Boton variant="ghost" onClick={() => setPedidos(null)}>{T.elegirOtro}</Boton></div></>}
      {tab === 'audio' && !pedidos && <UnAudio can={can} />}
      {tab === 'sets' && <Tracklist onStaged={onStaged} embebido />}
      {tab === 'sin' && <SinNombre onStaged={onStaged} onCuenta={setSin} />}
    </div>
  )
}
