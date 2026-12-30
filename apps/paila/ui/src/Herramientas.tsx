// La página con todas las herramientas: cada una con una frase de qué hace. Arriba las tres que también están en el costado; abajo las
// demás. Lo avanzado se ve cuando está prendido y lo de DJ tiene su grupo en el costado; apagados, un renglón dice qué hay y lleva a donde se prenden.
import { Cabecera } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'
import { useAvanzado } from './avanzado'
import { Icon, type IconName } from './icons'
import { AVANZADAS, HERRAMIENTAS, HERRAMIENTAS_A_MANO } from './marco'
import { NAV_AVANZADO, NAV_GROUPS, NAV_HERRAMIENTAS, NAV_TOP, irASeccion, type PageKey } from './nav'
import { useProfile } from './profile'

const QUE = textos({
  carry: { es: 'Copiar tu música a un pendrive, al auto o al celular.', en: 'Copy your music to a USB stick, the car or your phone.' },
  tracklist: { es: 'Qué temas suenan en un audio o en un set.', en: 'Which tracks play in a recording or a set.' },
  volumen: { es: 'Que todos los temas suenen al mismo volumen, sin tocar el sonido.', en: 'Every track at the same volume, without touching the sound.' },
  requests: { es: 'De Spotify, YouTube o un archivo: qué temas ya tenés y cuáles faltan.', en: 'From Spotify, YouTube or a file: which tracks you have and which are missing.' },
  folderpl: { es: 'Las carpetas que usás como playlist, convertidas en playlists.', en: 'The folders you use as playlists, turned into playlists.' },
  separar: { es: 'La voz sola y la base sola de un tema.', en: 'Just the vocals and just the backing of a track.' },
  stats: { es: 'Cuánto hay de cada género, formato y año.', en: 'How much there is of each genre, format and year.' },
  inspector: { es: 'Todo lo que PAILA sabe de un tema, con los datos crudos.', en: 'Everything PAILA knows about a track, with the raw data.' },
  cola: { es: 'Qué temas esperan el análisis y cuáles no se pudieron leer.', en: "Which tracks wait for the analysis and which couldn't be read." },
  registro: { es: 'Lo que PAILA hizo en tus archivos y los últimos errores.', en: 'What PAILA did to your files and the latest errors.' },
}) as Partial<Record<PageKey, string>>

const T = textos({
  dj: { es: 'Vista de DJ', en: 'DJ view' },
  djQue: { es: 'Analizar la grilla, Rekordbox y otros programas, y armar un set. Se prende en Configuración.', en: 'Analyze the beat grid, Rekordbox and other programs, and build a set. You turn it on in Settings.' },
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
        {HERRAMIENTAS.map(una)}
        {!djTools && <Renglon id="vista-dj" icon="headphones" nombre={T.dj} que={T.djQue} onClick={() => prender('cfg-dj')} />}
        {avanzado ? AVANZADAS.map(una) : <Renglon id="avanzado" icon="gear" nombre={T.avanzado} que={T.avanzadoQue} onClick={() => prender('cfg-avanzado')} />}
      </div>
    </div>
  )
}
