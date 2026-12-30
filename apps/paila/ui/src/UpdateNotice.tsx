// Aviso de versión nueva (Fase H): aparece abajo a la derecha cuando hay una versión nueva de PAILA. Se puede actualizar,
// dejarlo para después ("Ahora no", vuelve a avisar la próxima vez) o no avisar más de esa versión. Nunca se instala sola
// sin que la persona lo pida. La portable no se reemplaza: abre la página para bajarla.
// El aviso flotante dice lo justo (el autor, 27/12): el número, tres renglones y los botones. Lo demás va en la «i»; la lista entera, con
// «Ver todo» o en Configuración → Actualizaciones, donde también está «No avisar de esta».
import { useEffect, useState } from 'react'
import type { UpdateState } from '@paila/shared/types'
import { Barra, Boton, Info } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'
import { enPocas } from '@paila/shared/novedades'
import { Icon } from './icons'
import { CuerpoNovedad } from '@paila/diseno'

const T = textos({
  hay: { es: (v: string) => `PAILA ${v}`, en: (v: string) => `PAILA ${v}` },
  info: {
    es: (actual: string) => `Tenés la ${actual}. Actualizar no toca tu música ni tus playlists: se reemplaza solo el programa y todo lo tuyo queda como está. Si preferís no actualizar, PAILA sigue andando igual.`,
    en: (actual: string) => `You have ${actual}. Updating doesn't touch your music or your playlists: only the program is replaced and everything of yours stays as it is. If you'd rather not update, PAILA keeps working the same.`,
  },
  portable: { es: 'Esta es la versión portable: se baja a mano de la página de PAILA y se reemplaza el archivo.', en: "This is the portable version: you download it by hand from PAILA's page and replace the file." },
  // en Mac (sin la firma de Apple) PAILA no se reemplaza sola: como la portable, se baja de la página
  mac: { es: 'En Mac se baja a mano de la página de PAILA: abrís el .dmg y la arrastrás a Aplicaciones (tu música y tus playlists quedan como están).', en: "On a Mac you download it from PAILA's page: open the .dmg and drag PAILA to Applications (your music and playlists stay as they are)." },
  trae: { es: 'Qué trae:', en: "What's new:" },
  unPaso: { es: 'Se baja mientras seguís usando PAILA; cuando termina, PAILA se cierra, se instala y se vuelve a abrir (menos de un minuto).', en: 'It downloads while you keep using PAILA; when it finishes, PAILA closes, installs and opens again (less than a minute).' },
  irPagina: { es: 'Ir a la página', en: 'Go to the page' },
  actualizar: { es: 'Descargar e instalar', en: 'Download and install' },
  ahoraNo: { es: 'Ahora no', en: 'Not now' },
  ahoraNoTip: { es: 'Vuelve a avisar la próxima vez que abras PAILA', en: 'It will tell you again next time you open PAILA' },
  noAvisar: { es: 'No avisar de esta', en: "Don't tell me about this one" },
  noAvisarTip: { es: 'No avisa más de esta versión; sí de la siguiente', en: "It won't mention this version again, but it will tell you about the next one" },
  bajando: { es: (p: number) => `Bajando… ${p} %`, en: (p: number) => `Downloading… ${p}%` },
  reinicia: { es: 'Al terminar, PAILA se reinicia sola.', en: 'When it finishes, PAILA restarts by itself.' },
  verTodo: { es: 'Ver todo', en: 'See all' },
  verMenos: { es: 'Ver menos', en: 'See less' },
  alCerrar: { es: 'Se instala sola cuando cierres PAILA.', en: 'It installs by itself when you close PAILA.' },
  lista: { es: 'Ya está bajada. Al instalarla, PAILA se reinicia sola.', en: 'It is already downloaded. When you install it, PAILA restarts by itself.' },
  instalarAhora: { es: 'Instalar ahora', en: 'Install now' },
  ocultar: { es: 'Ocultar', en: 'Hide' },
  reintentar: { es: 'Probar de nuevo', en: 'Try again' },
})

/** Cómo se instala según la copia: sola, a mano (portable) o arrastrándola (Mac). En el aviso flotante va en la «i». */
const comoSeInstala = (st: UpdateState) => (st.mac ? T.mac : st.portable ? T.portable : T.unPaso)

export function useUpdates() {
  const [st, setSt] = useState<UpdateState | null>(null)
  useEffect(() => { window.paila.updates().then(setSt); return window.paila.onUpdates(setSt) }, [])
  return [st, setSt] as const
}

/**
 * Lo que va adentro del aviso: qué trae la versión nueva y **un solo botón** que la baja y la instala (antes eran dos pasos, «Actualizar»
 * y después «Instalar ahora», y el aviso del Inicio mandaba a otra pantalla que mostraba la versión instalada; el autor, 09/12).
 * Lo usan el aviso flotante y Configuración → Actualizaciones. `onOcultar`: solo en el flotante, que va corto.
 */
export function VersionNueva({ st, setSt, onOcultar }: { st: UpdateState; setSt: (s: UpdateState) => void; onOcultar?: () => void }) {
  const nov = st.available?.novedad
  const corto = !!onOcultar
  const [todo, setTodo] = useState(false)
  const act = async (p: Promise<UpdateState>) => setSt(await p)
  return (<>
    {st.phase === 'hay' && (<>
      {nov && (corto && !todo
        ? <ul className="update-pocas">{enPocas(nov).map((r) => <li key={r}>{r}</li>)}</ul>
        : <div className="novedades update-trae">{!corto && <p className="small muted">{T.trae}</p>}<CuerpoNovedad n={nov} /></div>)}
      {!corto && <p className="small muted">{comoSeInstala(st)}</p>}
      <div className="row">
        <Boton size="sm" onClick={() => act(window.paila.updatesActualizar())}>{st.portable || st.mac ? T.irPagina : T.actualizar}</Boton>
        {onOcultar && <Boton size="sm" variant="ghost" onClick={onOcultar} title={T.ahoraNoTip}>{T.ahoraNo}</Boton>}
        {corto && nov && <Boton size="sm" variant="ghost" onClick={() => setTodo(!todo)} aria-expanded={todo}>{todo ? T.verMenos : T.verTodo}</Boton>}
        {!corto && <Boton size="sm" variant="ghost" onClick={() => act(window.paila.updatesSkip())} title={T.noAvisarTip}>{T.noAvisar}</Boton>}
      </div>
    </>)}
    {st.phase === 'bajando' && (<><Barra value={(st.progress ?? 0) * 100} /><p className="small muted">{T.bajando(Math.round((st.progress ?? 0) * 100))}</p><p className="small muted">{T.reinicia}</p></>)}
    {/* solo se llega acá si al terminar de bajar PAILA estaba escribiendo archivos: queda lista, con un botón */}
    {st.phase === 'lista' && (<>
      <p className="small muted">{st.onQuit ? T.alCerrar : T.lista}</p>
      {st.error && <p className="small hint hint-warn">{st.error}</p>}
      <div className="row">
        <Boton size="sm" onClick={() => act(window.paila.updatesInstall('ahora'))}>{T.instalarAhora}</Boton>
        {onOcultar && <Boton size="sm" variant="ghost" onClick={onOcultar}>{T.ocultar}</Boton>}
      </div>
    </>)}
    {st.phase === 'error' && (<>
      <p className="small hint hint-warn">{st.error}</p>
      <div className="row">
        <Boton size="sm" variant="ghost" onClick={() => act(window.paila.updatesActualizar())}>{T.reintentar}</Boton>
        {onOcultar && <Boton size="sm" variant="ghost" onClick={onOcultar}>{T.ahoraNo}</Boton>}
      </div>
    </>)}
  </>)
}

export default function UpdateNotice() {
  const [st, setSt] = useUpdates()
  const [hidden, setHidden] = useState<string | null>(null)
  const v = st?.available?.version
  if (!st || !v || hidden === v || !['hay', 'bajando', 'lista', 'error'].includes(st.phase)) return null // idioma-ok
  return (
    <div className="update-notice" role="status">
      <div className="update-head">
        <Icon name="sparkle" size={16} />
        <b>{T.hay(v)}</b>
        <Info tip={`${T.info(st.current)} ${st.phase === 'hay' ? comoSeInstala(st) : ''}`.trim()} />
      </div>
      <VersionNueva st={st} setSt={setSt} onOcultar={() => setHidden(v)} />
    </div>
  )
}
