// La página con todas las herramientas: cada una con una frase de qué hace. Arriba las tres que también están en el costado; abajo las
// demás. Lo de DJ y lo avanzado se ve cuando está prendido; apagado, un renglón dice qué hay y lleva a donde se prende.
import { Cabecera } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'
import { useAvanzado } from './avanzado'
import { Icon, type IconName } from './icons'
import { AVANZADAS, HERRAMIENTAS, HERRAMIENTAS_A_MANO, SOLO_DJ } from './marco'
import { NAV_AVANZADO, NAV_GROUPS, NAV_HERRAMIENTAS, NAV_TOP, irASeccion, type PageKey } from './nav'
import { useProfile } from './profile'

const QUE = textos({
  carry: { es: 'Una playlist a un pendrive, al auto, al celular o a otro programa.', en: 'A playlist to a USB stick, the car, your phone or another program.' },
  tracklist: { es: 'Qué temas suenan en un audio o en un set.', en: 'Which tracks play in a recording or a set.' },
  volumen: { es: 'Que todos los temas suenen al mismo volumen, sin tocar el sonido.', en: 'Every track at the same volume, without touching the sound.' },
  requests: { es: 'De Spotify, YouTube o un archivo: qué temas ya tenés y cuáles faltan.', en: 'From Spotify, YouTube or a file: which tracks you have and which are missing.' },
  folderpl: { es: 'Las carpetas que usás como playlist, convertidas en playlists.', en: 'The folders you use as playlists, turned into playlists.' },
  separar: { es: 'La voz sola y la base sola de un tema.', en: 'Just the vocals and just the backing of a track.' },
  stats: { es: 'Cuánto hay de cada género, formato y año.', en: 'How much there is of each genre, format and year.' },
  rekordbox: { es: 'Tus playlists a Rekordbox, Serato o Traktor, con sus cues.', en: 'Your playlists to Rekordbox, Serato or Traktor, with their cues.' },
  grilla: { es: 'Las marcas de cada golpe y los cues de un tema.', en: 'The mark of every beat and the cues of a track.' },
  setbuilder: { es: 'La energía de una playlist y cómo pega cada tema con el siguiente.', en: 'The energy of a playlist and how each track flows into the next.' },
  inspector: { es: 'Todo lo que PAILA sabe de un tema, con los datos crudos.', en: 'Everything PAILA knows about a track, with the raw data.' },
  cola: { es: 'Qué temas esperan el análisis y cuáles no se pudieron leer.', en: "Which tracks wait for the analysis and which couldn't be read." },
  registro: { es: 'Lo que PAILA hizo en tus archivos y los últimos errores.', en: 'What PAILA did to your files and the latest errors.' },
}) as Partial<Record<PageKey, string>>

const T = textos({
  dj: { es: 'Vista de DJ', en: 'DJ view' },
  djQue: { es: 'Rekordbox y otros programas, grilla y cues, y armar un set. Se prende en Configuración.', en: 'Rekordbox and other programs, beat grid and cues, and building a set. You turn it on in Settings.' },
  avanzado: { es: 'Lo avanzado', en: 'Advanced' },
  avanzadoQue: { es: 'Inspector de un tema, cola del análisis y registro. Se prende en Configuración.', en: 'Track inspector, analysis queue and log. You turn it on in Settings.' },
})

const ITEM = new Map([...NAV_TOP, ...NAV_GROUPS.flatMap((g) => g.items), ...NAV_AVANZADO].map((it) => [it.page, it]))

function Renglon({ id, icon, nombre, que, onClick }: { id: string; icon: IconName; nombre: string; que?: string; onClick: () => void }) {
  return (
    <button type="button" className="herr" data-herramienta={id} onClick={onClick}>
      <Icon name={icon} size={20} /><span className="herr-que"><b>{nombre}</b><span>{que}</span></span><Icon name="chevron" size={14} />
    </button>
  )
}

export default function Herramientas({ onGo }: { onGo: (p: PageKey) => void }) {
  const { djTools } = useProfile()
  const [avanzado] = useAvanzado()
  const una = (page: PageKey) => { const it = ITEM.get(page)!; return <Renglon key={page} id={page} icon={it.icon} nombre={it.label} que={QUE[page]} onClick={() => onGo(page)} /> }
  const prender = (id: string) => irASeccion(id, () => onGo('settings'))
  return (
    <div className="page herramientas">
      <Cabecera nivel={2} titulo={NAV_HERRAMIENTAS.label} />
      <div className="herr-caja">{HERRAMIENTAS_A_MANO.map(una)}</div>
      <div className="herr-caja">
        {HERRAMIENTAS.filter((p) => djTools || !SOLO_DJ.has(p)).map(una)}
        {!djTools && <Renglon id="vista-dj" icon="headphones" nombre={T.dj} que={T.djQue} onClick={() => prender('cfg-dj')} />}
        {avanzado ? AVANZADAS.map(una) : <Renglon id="avanzado" icon="gear" nombre={T.avanzado} que={T.avanzadoQue} onClick={() => prender('cfg-avanzado')} />}
      </div>
    </div>
  )
}
