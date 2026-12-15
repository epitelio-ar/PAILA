// Los temas de la lista que baja, en Bajando (14/12, el autor: «los truchos o demás quedan en curso y hacen bulto»): a la vista
// solo lo que baja o espera (grupos.ts); lo que llegó, en un renglón plegado «N llegaron · ver»; lo que terminó mal (trucho, no
// mejor que el tuyo, nadie lo tiene, no se pudo), en otro: «N no se consiguieron · ver por qué · buscar de otra forma». Un disco
// pedido entero es un solo renglón plegable («bajando el disco entero · 3 de 12»), no doce filas sueltas.
import { useRef, type ReactNode } from 'react'
import { Boton, Caja, FilaEstado, Info } from '@paila/diseno'
import type { IntentoCarpeta, RunStatus, TrackProgress } from '@paila/shared/napia'
import { cant, textos } from '@paila/shared/idioma'
import { ESTADO, TIP, n } from './textos'
import { filaCalidad } from './Calidad'
import { subAnuncio } from './Fuentes'
import { useSeguirAvance } from './seguirAvance'
import { aLaVista, grupoDe, truchoEsperando } from './grupos'

const T = textos({
  preparando: { es: 'Preparando…', en: 'Getting ready…' },
  llegaron: { es: (x: number) => `${cant(x, 'llegó', 'llegaron')}`, en: (x: number) => `${x} arrived` },
  ver: { es: 'ver', en: 'see' },
  noConseguidos: { es: (x: number) => `${x} no se ${x === 1 ? 'consiguió' : 'consiguieron'}`, en: (x: number) => `${x} couldn't be found` },
  todavia: { es: (x: number) => ` (${x} se ${x === 1 ? 'vuelve' : 'vuelven'} a buscar al final)`, en: (x: number) => ` (${x} searched again at the end)` },
  todaviaTip: { es: 'Llegaron truchos (calidad falsa): NAPIA los vuelve a buscar con otra persona cuando termine lo demás.', en: 'They arrived bogus (fake quality): NAPIA looks for them again from someone else when the rest is done.' },
  verPorQue: { es: 'ver por qué', en: 'see why' },
  otraForma: { es: 'Buscar de otra forma…', en: 'Search another way…' },
  otraFormaTip: { es: 'Te propone búsquedas concretas para cada uno (sin paréntesis, solo el primer artista, palabras clave) o la escribís vos', en: 'It suggests concrete searches for each one (without brackets, only the first artist, keywords) or you type your own' },
  nadaBajando: { es: 'Nada bajando ni esperando en esta lista.', en: 'Nothing downloading or waiting in this list.' },
  seguir: { es: 'Seguir lo que pasa', en: 'Follow what is happening' },
  seguirTip: { es: 'La lista te muestra sola lo que está pasando. Subiste a mirar otra cosa y no te arrastra; tocá acá para que vuelva a seguir.', en: "The list shows you what's happening on its own. You scrolled up and it doesn't drag you; click here to follow again." },
  ymas: { es: (c: string) => `y ${c} más`, en: (c: string) => `and ${c} more` },
  disco: { es: (l: string) => `Disco entero: «${l}»`, en: (l: string) => `Whole album: “${l}”` },
  discoBajando: { es: (a: string, b: string) => `bajando la carpeta de una persona · ${a} de ${b}`, en: (a: string, b: string) => `downloading someone's folder · ${a} of ${b}` },
  discoFaltan: { es: (x: string) => `buscando los que faltan (${x})`, en: (x: string) => `searching for the missing ones (${x})` },
})

const MAX_FILAS = 400
const nombre = (t: TrackProgress) => (t.artist ? `${t.artist} - ${t.title}` : t.title)

interface Props {
  status: RunStatus
  running: boolean
  /** El intento de la carpeta entera de la lista que baja (un disco pedido entero). */
  carpeta?: IntentoCarpeta | null
  /** Lo que se puede hacer con cada tema (tu copia, buscarlo de otra forma, verlo en PAILA). */
  accionDe: (t: TrackProgress) => ReactNode
  onReintentar: (ts?: TrackProgress[]) => void
}

export default function Temas({ status, running, carpeta, accionDe, onReintentar }: Props) {
  const tracks = status.tracks
  const filas = aLaVista(tracks)
  const listos = tracks.filter((t) => grupoDe(t) === 'listo')
  const malos = tracks.filter((t) => grupoDe(t) === 'falta')
  const esperan = malos.filter(truchoEsperando).length
  const cajaRef = useRef<HTMLDivElement>(null)
  const primeraEnCurso = filas.findIndex((t) => grupoDe(t) === 'curso')
  const { sigue, seguir } = useSeguirAvance(cajaRef, primeraEnCurso, filas.length, running)
  const fila = (t: TrackProgress, i: number) => {
    const k = filaCalidad(t)
    return <FilaEstado key={i} tone={k?.tone ?? ESTADO[t.state].tone} estado={k?.label ?? (status.preparando && t.state === 'espera' ? T.preparando : ESTADO[t.state].label)} activo={k?.activo || t.state === 'buscando' || t.state === 'bajando'}
      titulo={nombre(t)} sub={t.detail ?? (k?.sub || subAnuncio(t) || t.format) ?? undefined} avance={t.state === 'bajando' ? t.percent : null} accion={accionDe(t)} />
  }
  const lista = (ts: TrackProgress[]) => <>{ts.slice(0, MAX_FILAS).map(fila)}{ts.length > MAX_FILAS && <div className="muted small" style={{ padding: 'var(--sp-2) var(--sp-4)' }}>{T.ymas(n(ts.length - MAX_FILAS))}</div>}</>
  // un disco pedido entero: un solo renglón (se despliega para ver sus temas)
  const disco = carpeta && filas.length > 0 && (
    <details className="temas-disco">
      <summary><b>{T.disco(status.listName ?? '')}</b> <span className="muted small">· {carpeta.fase ? T.discoBajando(n(carpeta.llegaron), n(carpeta.de)) : T.discoFaltan(n(filas.length))}</span></summary>
      <Caja className="filas">{lista(filas)}</Caja>
    </details>
  )
  return (
    <div className="temas" ref={cajaRef}>
      {running && !sigue && !disco && <div className="row" style={{ justifyContent: 'flex-end', margin: 'var(--sp-1) 0' }}><Boton variant="ghost" size="sm" onClick={seguir} title={T.seguirTip}>{T.seguir}</Boton></div>}
      {disco || (filas.length > 0
        ? <Caja className="filas">{lista(filas)}</Caja>
        : running && <p className="muted small">{T.nadaBajando}</p>)}
      {malos.length > 0 && (
        <details className="temas-plegado temas-malos">
          <summary><b>{T.noConseguidos(malos.length)}</b>{esperan > 0 && <span className="muted small">{T.todavia(esperan)}<Info tip={T.todaviaTip} /></span>} · <span className="link">{T.verPorQue}</span><Info tip={TIP.reintento} /></summary>
          <Caja className="filas">{lista(malos)}</Caja>
        </details>
      )}
      {malos.length - esperan > 0 && <div className="row temas-otra"><Boton size="sm" onClick={() => onReintentar()} title={T.otraFormaTip}>{T.otraForma}</Boton></div>}
      {listos.length > 0 && (
        <details className="temas-plegado temas-listos">
          <summary><b>{T.llegaron(listos.length)}</b> · <span className="link">{T.ver}</span></summary>
          <Caja className="filas">{lista(listos)}</Caja>
        </details>
      )}
    </div>
  )
}
