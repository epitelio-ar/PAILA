// Los temas de la lista que baja, en Bajando (rediseño del 30/12, D254): solapas redondas con su cuenta (Todos · Bajando · Llegaron ·
// Esperan · Para elegir, y las que hagan falta) y una sola lista, entera y a la vista. El autor, 15/12: «bajando ya no muestra como antes,
// solo desplegables que son feos»; por eso nada queda plegado. Lo que está pasando va siempre arriba (grupos.ts, enOrden): primero lo que
// espera que elijas, después lo que baja y, abajo, lo último que llegó; así se ve llegar cada tema (E177) sin perseguirlo con el scroll.
// Cada fila es FilaTema.tsx; el intento de la carpeta entera de un disco, un renglón arriba (RenglonCarpeta.tsx).
import { useRef, useState, type ReactNode } from 'react'
import { Info } from '@paila/diseno'
import type { IntentoCarpeta, RunStatus, TrackProgress } from '@paila/shared/napia'
import { textos } from '@paila/shared/idioma'
import { escucharTip } from '@paila/shared/napia-en-curso'
import { useVerMas } from './verMas'
import { n } from './textos'
import FilaTema from './FilaTema'
import RenglonCarpeta from './RenglonCarpeta'
import { claveFila, contar, enOrden, filtrar, grupoDe, haciendo, sinTerminar, truchoEsperando, type Filtro, type Haciendo } from './grupos'

export { sacable } from './FilaTema'

const T = textos({
  solapas: { es: 'Qué temas se ven', en: 'Which tracks to show' },
  todos: { es: 'Todos', en: 'All' },
  curso: { es: 'Bajando', en: 'Downloading' },
  listo: { es: 'Llegaron', en: 'Arrived' },
  espera: { es: 'Esperan', en: 'Waiting' },
  sinTerminar: { es: 'Sin terminar', en: 'Unfinished' },
  elegir: { es: 'Para elegir', en: 'To choose' },
  elegirTip: { es: 'Alguien los tiene, pero en otra calidad o con otra duración. Podés mirar qué versiones hay y elegir una.', en: 'Somebody has them, but in another quality or with another length. You can see which versions there are and pick one.' },
  revisar: { es: 'Sin revisar', en: 'Not checked' },
  revisarTip: {
    es: 'Ya bajaron con la carpeta entera, pero todavía no se revisó su calidad ni pasaron a la lista: eso se hace cuando termina de bajar la carpeta. Recién ahí cuentan en «Llegaron» (o se descartan, si eran truchos).',
    en: 'They were downloaded with the whole folder, but their quality has not been checked yet and they have not been moved to the list: that happens when the folder finishes downloading. Only then do they count as “Arrived” (or get discarded, if they were bogus).',
  },
  escuchar: { es: 'Para que escuches', en: 'For you to listen to' },
  falta: { es: 'No se consiguieron', en: "Couldn't be obtained" },
  // en qué anda cada uno de los que están bajando (E208)
  haciendo: {
    es: (c: Record<Haciendo, number>) => [c.bajando && `${n(c.bajando)} bajando`, c.cola && `${n(c.cola)} en cola`, c.buscando && `${n(c.buscando)} buscando`, c.revisando && `${n(c.revisando)} revisando`, c.pasando && `${n(c.pasando)} sin pasar a tu carpeta`].filter(Boolean).join(' · '),
    en: (c: Record<Haciendo, number>) => [c.bajando && `${n(c.bajando)} downloading`, c.cola && `${n(c.cola)} queued`, c.buscando && `${n(c.buscando)} searching`, c.revisando && `${n(c.revisando)} checking`, c.pasando && `${n(c.pasando)} not in your folder yet`].filter(Boolean).join(' · '),
  },
  enEspera: { es: 'Esperando para seguir', en: 'Waiting to continue' },
  yaEstaban: { es: (x: string, k: number) => `${x} ${k === 1 ? 'ya estaba' : 'ya estaban'}`, en: (x: string) => `${x} already there` },
  vuelven: { es: (x: string) => `${x} se buscan de nuevo al final`, en: (x: string) => `${x} searched again at the end` },
  vuelvenTip: { es: 'Llegaron truchos (calidad falsa): NAPIA los vuelve a buscar con otra persona cuando termine lo demás.', en: 'They arrived bogus (fake quality): NAPIA looks for them again from someone else when the rest is done.' },
  sinPoderRevisar: { es: (x: string, k: number) => `${x} ${k === 1 ? 'llegó sin poder revisarse' : 'llegaron sin poder revisarse'}`, en: (x: string) => `${x} couldn't be checked` },
  sinPoderRevisarTip: {
    es: 'Llegaron, pero NAPIA no pudo revisar su calidad (el archivo no se dejó abrir o está dañado): cada uno dice por qué. Miralos en PAILA antes de usarlos.',
    en: "They arrived, but NAPIA couldn't check their quality (the file wouldn't open or is damaged): each one says why. Look at them in PAILA before using them.",
  },
  verTip: { es: 'Tocá para ver solo esos', en: 'Click to see only those' },
  otraForma: { es: 'Buscar de otra forma', en: 'Search another way' },
  otraFormaTip: { es: 'Búsquedas concretas para cada uno (sin paréntesis, solo el primer artista, palabras clave), o la que escribas', en: 'Concrete searches for each one (without brackets, only the first artist, keywords), or the one you type' },
  sacados: { es: (x: string, k: number) => `Sacaste ${k === 1 ? 'un tema' : `${x} temas`} de la lista.`, en: (x: string, k: number) => `You took ${k === 1 ? 'one track' : `${x} tracks`} off the list.` },
  nada: { es: 'Nada para mostrar acá.', en: 'Nothing to show here.' },
})

/** Cuántas filas se dibujan a la vez: con lo que pasa siempre arriba, alcanza. */
const FILAS = 500

/** En qué turno llegó cada tema mientras se mira la lista: lo último que llegó va primero. */
function useLlegadas(tracks: TrackProgress[]): ReadonlyMap<string, number> {
  const turnos = useRef<{ llegaron: Map<string, number>; primera: boolean }>({ llegaron: new Map(), primera: true })
  const { llegaron, primera } = turnos.current, turno = primera ? 0 : llegaron.size + 1
  for (const t of tracks) if (grupoDe(t) === 'listo' && !llegaron.has(claveFila(t))) llegaron.set(claveFila(t), turno)
  turnos.current.primera = false
  return llegaron
}

interface Props {
  status: RunStatus
  running: boolean
  /** El intento de la carpeta entera de la lista que baja. */
  carpeta?: IntentoCarpeta | null
  /** La lista es un disco pedido entero (si no, la carpeta es la de cada disco del que se piden varios temas). */
  esDisco?: boolean
  tapa?: (t: TrackProgress) => string | null
  /** Lo que se puede hacer con cada tema (elegir cuál, tu copia, buscarlo de otra forma, verlo en PAILA). */
  accionDe: (t: TrackProgress) => ReactNode
  /** Abajo de la fila: las versiones para elegir. */
  abiertoDe?: (t: TrackProgress) => ReactNode
  /** «Buscar de otra forma» con todos los que no se consiguieron. */
  onReintentar: () => void
  /** La ⓘ de «No se consiguieron»: cuántos no se encontraron y cuántos no se pudieron bajar. */
  faltaInfo?: string
  /** La X: sacar de la lista un tema que todavía no empezó a bajar (solo mientras baja y si se puede sin cortarla). */
  onSacar?: (t: TrackProgress) => void
}

export default function Temas({ status, running, carpeta, esDisco, tapa, accionDe, abiertoDe, onReintentar, faltaInfo, onSacar }: Props) {
  const [elegido, setFiltro] = useState<Filtro>('todos')
  const tracks = status.tracks.filter((t) => !t.sacado), sacados = status.tracks.length - tracks.length
  const conX = running && !!status.sacar && !!onSacar
  const c = contar(tracks), llegadas = useLlegadas(tracks)
  // una solapa que quedó en 0 (se vació, o terminó la lista) vuelve a Todos: no «Nada para mostrar» con la lista llena (15/12)
  const filtro: Filtro = elegido !== 'todos' && c[elegido] === 0 ? 'todos' : elegido
  const todas = enOrden(filtrar(tracks, filtro), llegadas), { tope, mas } = useVerMas(todas.length, FILAS), filas = todas.slice(0, tope)
  const solapa = (k: Filtro, label: string, tip?: string) => {
    const cuantos = k === 'todos' ? tracks.length : c[k]
    return <button type="button" className={`filtro${filtro === k ? ' on' : ''}${k === 'elegir' ? ' filtro-elegir' : ''}`} aria-pressed={filtro === k} title={tip ?? T.verTip} disabled={k !== 'todos' && !cuantos} onClick={() => setFiltro(filtro === k ? 'todos' : k)}>{label} <b className="num">{n(cuantos)}</b></button>
  }
  // al lado de las solapas, lo que el número solo no dice: en qué andan los que bajan o, si no baja ninguno, que está esperando
  const yaEstaban = tracks.filter((t) => t.state === 'yaEstaba' && grupoDe(t) === 'listo').length
  const sinPoder = tracks.filter((t) => grupoDe(t) === 'listo' && t.calidad?.estado === 'sinRevisar').length
  const esperan = tracks.filter(truchoEsperando).length
  const dice: ReactNode = running && !c.curso && c.espera && !status.preparando ? T.enEspera
    : c.curso && (filtro === 'curso' || filtro === 'todos') ? T.haciendo(haciendo(tracks))
      : filtro === 'listo' && (yaEstaban || sinPoder) ? <>{!!yaEstaban && T.yaEstaban(n(yaEstaban), yaEstaban)}{!!yaEstaban && !!sinPoder && ' · '}{!!sinPoder && <>{T.sinPoderRevisar(n(sinPoder), sinPoder)}<Info tip={T.sinPoderRevisarTip} /></>}</>
        : null
  return (
    <div className="temas">
      <div className="filtros-temas" role="group" aria-label={T.solapas}>
        {solapa('todos', T.todos)}{solapa('curso', T.curso)}{solapa('listo', T.listo)}{solapa('espera', running ? T.espera : T.sinTerminar)}
        {c.elegir > 0 && solapa('elegir', T.elegir, T.elegirTip)}
        {c.revisar > 0 && solapa('revisar', T.revisar, T.revisarTip)}
        {c.escuchar > 0 && solapa('escuchar', T.escuchar, escucharTip())}
        {c.falta > 0 && solapa('falta', T.falta, faltaInfo)}
        {dice && <span className="muted filtros-dice">{dice}</span>}
      </div>
      {filtro === 'falta' && (
        <div className="muted small faltan-barra">
          {esperan > 0 && <span>{T.vuelven(n(esperan))}<Info tip={T.vuelvenTip} /></span>}
          {c.falta > esperan && <button type="button" className="link" onClick={onReintentar} title={T.otraFormaTip}>{T.otraForma}</button>}
        </div>
      )}
      {sacados > 0 && <div className="muted small">{T.sacados(n(sacados), sacados)}</div>}
      {carpeta && <RenglonCarpeta carpeta={carpeta} esDisco={!!esDisco} quedan={status.tracks.length ? tracks.some(sinTerminar) : carpeta.de > carpeta.llegaron} />}
      <div className="caja-temas">
        {filas.map((t, i) => <FilaTema key={`${claveFila(t)}|${status.tracks.indexOf(t)}`} t={t} tapa={tapa?.(t) ?? null} preparando={status.preparando} accion={accionDe(t)} onSacar={conX ? () => onSacar!(t) : undefined}>{i < 200 ? abiertoDe?.(t) : null}</FilaTema>)}
        {!todas.length && <p className="muted small">{T.nada}</p>}
        {mas}
      </div>
    </div>
  )
}
