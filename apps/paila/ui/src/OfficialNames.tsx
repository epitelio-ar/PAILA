// Los nombres oficiales desde internet, arriba de Nombres y tags (D189, 13/12): de dónde salen (MusicBrainz, Deezer, Discogs,
// AcoustID, AudD), cuánto falta, buscar y cancelar ahí mismo. Lo encontrado se revisa en la misma pantalla, en el nivel «Oficial».
import { useCallback, useEffect, useRef, useState } from 'react'
import type { NameSource, NamesStatus } from '@paila/shared/types'
import type { PageKey } from './nav'
import { useAlCambiarCambios } from './hooks/useChanges'
import { useJob } from './jobs'
import { n } from './format'
import { Aviso, Boton, Rico } from '@paila/diseno'
import { num, textos } from '@paila/shared/idioma'
import { LARGO_MIN, ritmoDe } from '@paila/shared/ritmo-fuentes'
import { FranjaInternet, type FuenteFranja } from './FranjaInternet'
import AvisoAcoustid from './AvisoAcoustid'
import Atribucion from './Atribucion'

const T = textos({
  helpMb: { es: 'Nombres oficiales y alias de cada artista. Sin clave; un pedido por segundo.', en: 'Official names and aliases for each artist. No key needed; one request per second.' },
  helpDeezer: { es: 'Confirma artista y título como los cargan los sellos. Sin clave.', en: 'Confirms artist and title the way labels enter them. No key needed.' },
  helpDiscogs: { es: 'Lo mejor para electrónica, cumbia y vinilos. Necesita clave (Configuración).', en: 'Best for electronic music, cumbia and vinyl. Needs a key (Settings).' },
  helpAcoustid: { es: 'Reconoce los temas por su sonido (huella acústica): les pone nombre a los que no tienen y corrige los que están mal, cuando lo que suena también está en lo que el tema dice (título y artista al revés, el nombre adentro del título, un título mal escrito). Necesita clave (Configuración).', en: 'Recognizes tracks by their sound (acoustic fingerprint): names the ones with no name and fixes wrong ones, when what it hears is also in what the track says (artist and title swapped, the name inside the title, a misspelled title). Needs a key (Settings).' },
  helpAudd: { es: 'Reconocedor tipo Shazam, para lo que nada más reconoció: manda 15 s de audio. Viene apagado; se prende con tu clave en Configuración.', en: 'A Shazam-style recognizer for whatever nothing else recognized: it sends 15 s of audio. It is off by default; turn it on with your key in Settings.' },
  info: {
    es: "Solo se envía el artista, el título y la duración (o la huella acústica de los temas sin nombre). De paso trae de dónde es cada artista (MusicBrainz). El nombre del artista y del tema tal como figuran en las bases de datos de música: 'Balvin' → 'J Balvin', 'Los Redondos' → 'Patricio Rey y sus Redonditos de Ricota', 'The Weekend' → 'The Weeknd', acentos que faltan, títulos cortados en 30 letras. Un tema cuenta como confirmado si la fuente lo tiene con la misma duración.",
    en: "Only the artist, the title and the length are sent (or the acoustic fingerprint of tracks with no name). It also brings where each artist is from (MusicBrainz). The name of the artist and the track the way music databases list them: 'Balvin' → 'J Balvin', 'Los Redondos' → 'Patricio Rey y sus Redonditos de Ricota', 'The Weekend' → 'The Weeknd', missing accents, titles cut off at 30 letters. A track counts as confirmed if the source has it with the same length.",
  },
  que: { es: 'Nombres oficiales', en: 'Official names' },
  temasBuscar: { es: (t: string, a: string) => `${t} temas de ${a} artistas`, en: (t: string, a: string) => `${t} tracks by ${a} artists` },
  sinNombre: { es: (k: string) => ` y ${k} sin nombre`, en: (k: string) => ` and ${k} with no name` },
  encontrados: { es: (k: string) => `${k} ${k === '1' ? 'tema tiene' : 'temas tienen'} un nombre oficial distinto del tuyo.`, en: (k: string) => `${k} ${k === '1' ? 'track has' : 'tracks have'} an official name different from yours.` },
  verlos: { es: 'Verlos abajo, en el nivel «Oficial»', en: 'See them below, in the "Official" level' },
  yaBuscado: { es: ' · búsquedas hechas: ', en: ' · searches done: ' },
  conError: { es: (k: string) => ` (${k} con error)`, en: (k: string) => ` (${k} with errors)` },
  sinBuscar: { es: (k: number) => ` · **${num(k)}** sin buscar`, en: (k: number) => ` · **${num(k)}** not looked up` },
  falta: { es: ' · búsquedas que faltan: ', en: ' · searches left: ' },
  unos: { es: (m: number) => ` (unos ${m} min; las fuentes buscan a la vez y podés cambiar de pantalla)`, en: (m: number) => ` (about ${m} min; the sources search at the same time and you can switch screens)` },
  unosPor: { es: (m: number, ritmo: string) => ` (unos ${m} min: ${ritmo}; las demás buscan a la vez y podés cambiar de pantalla)`, en: (m: number, ritmo: string) => ` (about ${m} min: ${ritmo}; the others search at the same time and you can switch screens)` },
  apagado: { es: 'apagado', en: 'off' },
  nadaReconocer: { es: 'nada que reconocer', en: 'nothing to recognize' },
  apagadoSinClave: { es: 'apagado o sin clave', en: 'off or no key' },
  sinClave: { es: 'sin clave', en: 'no key' },
  faltan: { es: (k: string) => `faltan ${k}`, en: (k: string) => `${k} left` },
  listo: { es: 'listo', en: 'done' },
  busquedas: { es: 'búsquedas', en: 'searches' },
  buscando: { es: 'Buscando…', en: 'Searching…' },
  seguir: { es: (k: string) => `Seguir buscando (${k})`, en: (k: string) => `Keep searching (${k})` },
  nadaPorBuscar: { es: 'No queda nada por buscar', en: 'Nothing left to search' },
  buscar: { es: 'Buscar nombres oficiales', en: 'Look up official names' },
})

const clean = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')
const SRC: { key: NameSource; label: string; help: string }[] = [
  { key: 'musicbrainz', label: 'MusicBrainz', help: T.helpMb },
  { key: 'deezer', label: 'Deezer', help: T.helpDeezer },
  { key: 'discogs', label: 'Discogs', help: T.helpDiscogs },
  { key: 'acoustid', label: 'AcoustID', help: T.helpAcoustid },
  { key: 'audd', label: 'AudD', help: T.helpAudd },
]

/** `onVer`: elige el nivel «Oficial» de abajo, donde se revisa lo encontrado. */
export default function OfficialNames({ onGo, onVer }: { onGo: (p: PageKey) => void; onVer: () => void }) {
  const job = useJob('names')
  const [st, setSt] = useState<NamesStatus | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const refresh = useCallback(() => { window.paila.namesStatus().then(setSt).catch((e) => setMsg(clean(e))) }, [])
  useEffect(() => { refresh() }, [refresh])
  // la cuenta se calcula por detrás (ipc/online.ts): lo nuevo llega solo
  useEffect(() => window.paila.onNamesStatus(setSt), [])
  useAlCambiarCambios(refresh)
  const was = useRef(false)
  useEffect(() => { if (was.current && !job?.running) refresh(); was.current = !!job?.running }, [job?.running, refresh])
  const run = (retry = false) => { setMsg(null); window.paila.namesRun(retry).catch((e) => setMsg(clean(e))) }
  const left = st ? Object.values(st.left).reduce((a, b) => a + b, 0) : 0
  const asked = st ? Object.values(st.done).reduce((a, b) => a + (b?.ok ?? 0), 0) : 0
  const errors = st ? Object.values(st.done).reduce((a, b) => a + (b?.error ?? 0), 0) : 0
  const fuentes: FuenteFranja[] = st ? SRC.map((s) => {
    const off = st.left[s.key] === 0 && !st.done[s.key]
    const texto = off ? (s.key === 'deezer' ? T.apagado : (s.key === 'acoustid' || s.key === 'audd') && !st.reconocer ? T.nadaReconocer : s.key === 'audd' ? T.apagadoSinClave : T.sinClave) : st.left[s.key] ? T.faltan(n(st.left[s.key])) : T.listo
    return { nombre: s.label, texto, como: off ? 'apagada' : st.left[s.key] ? 'falta' : 'listo', tip: s.help }
  }) : []

  return (<>
    {msg && <Aviso>{msg}</Aviso>}
    <AvisoAcoustid />
    <FranjaInternet id="internet-nombres" que={T.que} info={T.info} job={job ?? undefined} jobKey="names" unidad={T.busquedas} fuentes={fuentes}
      resumen={st && <><b>{T.temasBuscar(n(st.tracks), n(st.artists))}</b>{st.unnamed ? T.sinNombre(n(st.unnamed)) : ''}{T.yaBuscado}<b>{n(asked)}</b>{errors ? T.conError(n(errors)) : ''}<Rico texto={T.sinBuscar(st.temas)} />{T.falta}<b>{n(left)}</b>{left > 0 ? (st.limita && st.minutes >= LARGO_MIN && ritmoDe(st.limita) ? T.unosPor(st.minutes, ritmoDe(st.limita)!) : T.unos(st.minutes)) : ''}</>}
      buscar={{ texto: job?.running ? T.buscando : st && left === 0 ? T.nadaPorBuscar : asked ? T.seguir(n(left)) : T.buscar, deshabilitado: !st || left === 0, onClick: () => run(false) }}
      errores={errors} onReintentar={() => run(true)} onClaves={() => onGo('settings')}>
      {st && st.proposals > 0 && asked > 0 && !job?.running && (
        <><span className="small">{T.encontrados(n(st.proposals))}</span><Boton onClick={onVer}>{T.verlos}</Boton></>
      )}
    </FranjaInternet>
    <Atribucion discogs={!!st?.done.discogs?.ok} />
  </>)
}
