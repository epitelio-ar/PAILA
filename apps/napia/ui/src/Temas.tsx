// Los temas de la lista que baja, en Bajando. El autor, 15/12, con la 1.1.5: «bajando ya no muestra como antes, solo desplegables
// que son feos»; «ordenar más similar a como estaba antes pero mejorado». Vuelven las cifras grandes y la lista entera a la vista,
// pero cada cifra es la pestaña: Todos · En curso · Por bajar · Llegaron · No se consiguieron (tocarla muestra esos; Todos, en el
// orden de la lista). La lista sigue sola lo que está pasando. Lo que no se consiguió tiene arriba su renglón con «Buscar de otra
// forma». El intento de la carpeta entera de un disco es un renglón arriba de la lista y no esconde los temas (en la 1.1.5 los
// metía todos en un desplegable cerrado: «dice bajando pero no me muestra las bajadas»). Lo que todavía no empezó a bajar se
// puede sacar de la lista con la X («sacar de los siguientes de la lista con una x»): no se busca más y deja de verse.
// Mientras baja la carpeta entera (E177, 22/12: «parece como si estuviera frenado») cada tema se ve llegar y hay una cifra más,
// «bajados sin revisar»: ya bajaron, pero se revisan y pasan a la lista cuando termina la carpeta; recién ahí cuentan en «llegaron».
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Boton, Caja, Cifra, FilaEstado, Icon, Info } from '@paila/diseno'
import type { IntentoCarpeta, RunStatus, TrackProgress } from '@paila/shared/napia'
import { cant, textos } from '@paila/shared/idioma'
import { escucharTip, faltaPasar } from '@paila/shared/napia-en-curso'
import { estadoDeTema, TIP, n } from './textos'
import { filaCalidad } from './Calidad'
import { subAnuncio } from './Fuentes'
import { useSeguirAvance } from './seguirAvance'
import { contar, enRevision, filtrar, haciendo, sinTerminar, truchoEsperando, ventana, grupoDe, type Filtro, type Haciendo } from './grupos'
import { fraseFase } from './fase'

const T = textos({
  preparando: { es: 'Preparando…', en: 'Getting ready…' },
  todos: { es: 'todos', en: 'all' },
  enCurso: { es: 'en curso', en: 'in progress' },
  // en qué anda cada uno de los que están en curso, debajo del número (E208)
  haciendo: {
    es: (c: Record<Haciendo, number>) => [c.bajando && `${n(c.bajando)} bajando`, c.cola && `${n(c.cola)} en cola`, c.buscando && `${n(c.buscando)} buscando`, c.revisando && `${n(c.revisando)} revisando`, c.pasando && `${n(c.pasando)} sin pasar a tu carpeta`].filter(Boolean).join(' · '),
    en: (c: Record<Haciendo, number>) => [c.bajando && `${n(c.bajando)} downloading`, c.cola && `${n(c.cola)} queued`, c.buscando && `${n(c.buscando)} searching`, c.revisando && `${n(c.revisando)} checking`, c.pasando && `${n(c.pasando)} not in your folder yet`].filter(Boolean).join(' · '),
  },
  enEspera: { es: 'esperando para seguir', en: 'waiting to continue' },
  porBajar: { es: 'por bajar', en: 'to download' },
  sinTerminar: { es: 'sin terminar', en: 'unfinished' },
  llegaron: { es: (x: number): string => (x === 1 ? 'llegó' : 'llegaron'), en: (): string => 'arrived' },
  yaEstaban: { es: (x: string, k: number) => `${x} ${k === 1 ? 'ya estaba' : 'ya estaban'}`, en: (x: string) => `${x} already there` },
  yaEstabanTip: { es: 'Se bajaron antes con esta misma lista: sockseek los saltea.', en: 'They were downloaded before with this same list: sockseek skips them.' },
  noConseguidos: { es: (x: number): string => (x === 1 ? 'no se consiguió' : 'no se consiguieron'), en: (): string => "couldn't be obtained" },
  vuelven: { es: (x: string) => `${x} se buscan de nuevo al final`, en: (x: string) => `${x} searched again at the end` },
  todaviaTip: { es: 'Llegaron truchos (calidad falsa): NAPIA los vuelve a buscar con otra persona cuando termine lo demás.', en: 'They arrived bogus (fake quality): NAPIA looks for them again from someone else when the rest is done.' },
  verTip: { es: 'Tocá para ver solo esos', en: 'Click to see only those' },
  faltanBarra: {
    es: (k: number) => `${k === 1 ? 'Uno no llegó' : `${n(k)} no llegaron`}: en Soulseek casi nunca se llaman como en la lista. Probá otra búsqueda (sin el «feat.», solo el artista principal, la versión original…).`,
    en: (k: number) => `${n(k)} didn't arrive: on Soulseek they're rarely named like in the list. Try another search (without the “feat.”, only the main artist, the original version…).`,
  },
  faltanMientras: { es: ' Se buscan cuando termine lo que está bajando.', en: " They're searched for when what's downloading is done." },
  otraForma: { es: 'Buscar de otra forma…', en: 'Search another way…' },
  otraFormaTip: { es: 'Te propone búsquedas concretas para cada uno (sin paréntesis, solo el primer artista, palabras clave) o la escribís vos', en: 'It suggests concrete searches for each one (without brackets, only the first artist, keywords) or you type your own' },
  nadaParaMostrar: { es: 'Nada para mostrar acá.', en: 'Nothing to show here.' },
  seguir: { es: 'Seguir lo que pasa', en: 'Follow what is happening' },
  seguirTip: { es: 'La lista te muestra sola lo que está pasando. Subiste a mirar otra cosa y no te arrastra; tocá acá para que vuelva a seguir.', en: "The list shows you what's happening on its own. You scrolled up and it doesn't drag you; click here to follow again." },
  antes: { es: (x: string) => `${x} más arriba`, en: (x: string) => `${x} more above` },
  ymas: { es: (x: string) => `y ${x} más`, en: (x: string) => `and ${x} more` },
  // la carpeta entera: qué es (un disco pedido entero, o los discos de una lista de los que se piden varios temas) y en qué está
  disco: { es: 'Primero, el disco entero de una sola persona', en: 'First, the whole album from a single person' },
  discos: { es: 'Primero, la carpeta de cada disco del que pedís varios temas', en: 'First, the folder of each album you asked several tracks from' },
  carpetaTip: {
    es: 'Una sola persona con la carpeta completa: todos los temas de la misma edición y una búsqueda en vez de una por tema. Si en un par de minutos nadie empieza a mandarla, o empieza y después deja de avanzar, sigue tema por tema.',
    en: 'A single person with the complete folder: every track from the same edition and one search instead of one per track. If nobody starts sending it within a couple of minutes, or it starts and then stops moving, it goes track by track.',
  },
  carpetaVa: { es: (l: string, d: string) => ` · ${l} de ${d} llegaron`, en: (l: string, d: string) => ` · ${l} of ${d} arrived` },
  carpetaDespues: { es: ' · cuando termina de bajar, se revisa cada tema y pasa a la lista', en: ' · when it finishes downloading, each track is checked and moved to the list' },
  escuchar: { es: 'para que escuches', en: 'for you to listen to' },
  sinRevisar: { es: (x: number): string => (x === 1 ? 'bajado sin revisar' : 'bajados sin revisar'), en: (): string => 'downloaded, not checked' },
  sinRevisarTip: {
    es: 'Ya bajaron con la carpeta entera, pero todavía no se revisó su calidad ni pasaron a la lista: eso se hace cuando termina de bajar la carpeta. Recién ahí cuentan en «llegaron» (o se descartan, si eran truchos).',
    en: 'They were downloaded with the whole folder, but their quality has not been checked yet and they have not been moved to the list: that happens when the folder finishes downloading. Only then do they count as “arrived” (or get discarded, if they were bogus).',
  },
  filaSinRevisar: { es: 'Bajado, falta revisar', en: 'Downloaded, not checked' },
  // bajó y sirve, pero el archivo todavía no está en la carpeta de la lista (E211)
  filaSinPasar: { es: 'Bajado, falta pasarlo', en: 'Downloaded, not moved yet' },
  filaSinPasarSub: {
    es: 'No se pudo pasar a tu carpeta: el archivo está en uso, o el disco está lleno o desconectado. NAPIA sigue probando.',
    en: "It couldn't be moved to your folder: the file is in use, or the disk is full or disconnected. NAPIA keeps trying.",
  },
  sinPoderRevisar: { es: (x: string, k: number) => `${x} ${k === 1 ? 'llegó sin poder revisarse' : 'llegaron sin poder revisarse'}`, en: (x: string) => `${x} couldn't be checked` },
  sinPoderRevisarTip: {
    es: 'Llegaron, pero NAPIA no pudo revisar su calidad (el archivo no se dejó abrir o está dañado): cada uno dice por qué. Miralos en PAILA antes de usarlos.',
    en: "They arrived, but NAPIA couldn't check their quality (the file wouldn't open or is damaged): each one says why. Look at them in PAILA before using them.",
  },
  filaSinRevisarSub: { es: 'Se revisa y pasa a la lista cuando termina de bajar la carpeta', en: 'It is checked and moved to the list when the folder finishes downloading' },
  carpetaTrajo: { es: (l: string, d: string) => `La carpeta entera trajo ${l} de ${d}; lo demás va tema por tema.`, en: (l: string, d: string) => `The whole folder brought ${l} of ${d}; the rest goes track by track.` },
  // no queda nada de la lista para ir a buscar tema por tema
  carpetaTrajoTodo: { es: (l: string, d: string) => `La carpeta entera trajo ${l} de ${d}.`, en: (l: string, d: string) => `The whole folder brought ${l} of ${d}.` },
  carpetaSinNinguno: { es: 'De la carpeta entera no quedó ningún tema: va tema por tema.', en: 'No track from the whole folder could be kept: it goes track by track.' },
  carpetaNada: { es: 'Nadie mandó la carpeta entera: va tema por tema.', en: 'Nobody sent the whole folder: it goes track by track.' },
  // empezó a llegar y se frenó: no es que «nadie la mandó»
  carpetaFrenada: { es: 'La carpeta entera empezó a llegar pero dejó de avanzar: va tema por tema.', en: 'The whole folder started arriving but stopped moving: it goes track by track.' },
  // se rompió algo en el medio: tampoco es que «nadie la mandó»
  carpetaError: { es: 'La carpeta entera se cortó por un error: va tema por tema.', en: 'The whole folder stopped because of an error: it goes track by track.' },
  carpetaConError: { es: ' Se cortó por un error: quedó lo que ya se había guardado.', en: ' It stopped because of an error: what was already saved was kept.' },
  carpetaPerdidos: {
    es: (k: number) => ` ${k === 1 ? 'Un tema que había llegado no apareció al ir a guardarlo: se busca suelto.' : `${n(k)} temas que habían llegado no aparecieron al ir a guardarlos: se buscan sueltos.`}`,
    en: (k: number) => ` ${k === 1 ? "One track that had arrived wasn't there when saving it: it is searched for on its own." : `${n(k)} tracks that had arrived weren't there when saving them: they are searched for on their own.`}`,
  },
  carpetaSeFreno: {
    es: (k: number) => ` ${k === 1 ? 'Dejó de avanzar y NAPIA no la siguió esperando: quedó lo que ya había llegado entero.' : `${n(k)} carpetas dejaron de avanzar y NAPIA no las siguió esperando: quedó lo que ya había llegado entero.`}`,
    en: (k: number) => ` ${k === 1 ? 'It stopped moving and NAPIA stopped waiting for it: what had fully arrived was kept.' : `${n(k)} folders stopped moving and NAPIA stopped waiting for them: what had fully arrived was kept.`}`,
  },
  sacar: { es: 'Sacar de la lista', en: 'Take off the list' },
  sacarTip: { es: 'No se busca más en esta lista (lo que ya bajó queda).', en: "It isn't searched for anymore in this list (what already arrived stays)." },
  sacados: { es: (x: string, k: number) => `Sacaste ${k === 1 ? 'un tema' : `${x} temas`} de la lista.`, en: (x: string, k: number) => `You took ${k === 1 ? 'one track' : `${x} tracks`} off the list.` },
  carpetaSinReconocer: {
    es: (k: number) => ` ${k === 1 ? 'Un tema bajó con la carpeta pero no se pudo reconocer cuál de los archivos era: se busca suelto.' : `${n(k)} temas bajaron con la carpeta pero no se pudo reconocer cuáles de los archivos eran: se buscan sueltos.`}`,
    en: (k: number) => ` ${k === 1 ? 'One track was downloaded with the folder but its file could not be recognised: it is searched for on its own.' : `${n(k)} tracks were downloaded with the folder but their files could not be recognised: they are searched for on their own.`}`,
  },
  carpetaTruchos: { es: (t: number) => ` (${cant(t, 'llegó trucho', 'llegaron truchos')})`, en: (t: number) => ` (${t} arrived bogus)` },
})

/** Cuántas filas se dibujan a la vez (alrededor de lo que está pasando). */
const MAX_FILAS = 500
const nombre = (t: TrackProgress) => (t.artist ? `${t.artist} - ${t.title}` : t.title)

interface Props {
  status: RunStatus
  running: boolean
  /** El intento de la carpeta entera de la lista que baja. */
  carpeta?: IntentoCarpeta | null
  /** La lista es un disco pedido entero (si no, la carpeta es la de cada disco del que se piden varios temas). */
  esDisco?: boolean
  /** Lo que se puede hacer con cada tema (tu copia, buscarlo de otra forma, verlo en PAILA). */
  accionDe: (t: TrackProgress) => ReactNode
  onReintentar: (ts?: TrackProgress[]) => void
  /** La ⓘ de «no se consiguieron»: cuántos no se encontraron y cuántos no se pudieron bajar. */
  faltaInfo?: string
  /** Lo que va entre las cifras y la lista (la calidad real, de quién se bajó, el festejo). */
  children?: ReactNode
  /** La X: sacar de la lista un tema que todavía no empezó a bajar (solo mientras baja y si se puede sin cortarla). */
  onSacar?: (t: TrackProgress) => void
}

/** ¿Se puede sacar con la X? Lo que todavía no empezó a llegar: espera, se busca, espera su turno en la cola de alguien, o llegó trucho y espera otra fuente. */
export const sacable = (t: TrackProgress) => !t.sacado && (t.state === 'espera' || t.state === 'buscando' || (t.state === 'bajando' && !t.bytes) || truchoEsperando(t))

export default function Temas({ status, running, carpeta, esDisco, accionDe, onReintentar, faltaInfo, children, onSacar }: Props) {
  const [elegido, setFiltro] = useState<Filtro>('todos')
  const tracks = status.tracks.filter((t) => !t.sacado)
  const sacados = status.tracks.length - tracks.length
  const conX = running && !!status.sacar && !!onSacar
  const c = contar(tracks)
  // terminada la lista, una cifra que quedó en 0 («en curso») vuelve a Todos: no «Nada para mostrar» con la lista llena (15/12)
  const vacia = elegido !== 'todos' && c[elegido] === 0 && !running
  const filtro: Filtro = vacia ? 'todos' : elegido
  useEffect(() => { if (vacia) setFiltro('todos') }, [vacia])
  const yaEstaban = tracks.filter((t) => t.state === 'yaEstaba' && grupoDe(t) === 'listo').length
  const esperan = tracks.filter(truchoEsperando).length
  const sinRevisar = tracks.filter((t) => grupoDe(t) === 'listo' && t.calidad?.estado === 'sinRevisar').length
  const todas = filtrar(tracks, filtro)
  const { desde, filas, foco } = ventana(todas, MAX_FILAS)
  const cajaRef = useRef<HTMLDivElement>(null)
  // la primera fila es «N más arriba» cuando la ventana no empieza en el primero
  const { sigue, seguir } = useSeguirAvance(cajaRef, foco < 0 ? -1 : foco + (desde > 0 ? 1 : 0), filas.length, running)
  const cifra = (k: Filtro, valor: number, label: string, tone: Parameters<typeof Cifra>[0]['tone'], extra?: { info?: string; sub?: ReactNode }) => (
    <Cifra valor={n(valor)} label={label} tone={tone} {...extra} activo={filtro === k} onClick={() => setFiltro(filtro === k || !valor ? 'todos' : k)} />
  )
  // la cifra de lo bajado sin revisar: desde que la carpeta entera empieza a llegar (y mientras quede alguno)
  const conRevisar = c.revisar > 0 || carpeta?.fase?.tipo === 'bajando' || carpeta?.fase?.tipo === 'revisando'
  const fila = (t: TrackProgress, i: number) => {
    // bajó con la carpeta entera y falta revisarlo: no dice «Llegó»
    if (t.faltaRevisar && !enRevision(t)) return <FilaEstado key={desde + i} tone="info" estado={T.filaSinRevisar} titulo={nombre(t)} sub={T.filaSinRevisarSub} accion={accionDe(t)} />
    if (faltaPasar(t)) return <FilaEstado key={desde + i} tone="atencion" estado={T.filaSinPasar} titulo={nombre(t)} sub={T.filaSinPasarSub} accion={accionDe(t)} />
    const k = filaCalidad(t), e = estadoDeTema(t)
    return <FilaEstado key={desde + i} tone={k?.tone ?? e.tone} estado={k?.label ?? (status.preparando && t.state === 'espera' ? T.preparando : e.label)} activo={k?.activo || t.state === 'buscando' || t.state === 'bajando'}
      titulo={nombre(t)} sub={t.detail ?? (k?.sub || subAnuncio(t) || e.sub || t.format) ?? undefined} avance={e.llegando ? t.percent : null}
      accion={<>{accionDe(t)}{conX && sacable(t) && <Boton size="sm" variant="ghost" onClick={() => onSacar!(t)} title={`${T.sacar}: ${T.sacarTip}`} aria-label={T.sacar}><Icon name="close" size={14} /></Boton>}</>} />
  }
  // lo que no se consiguió y ya no se vuelve a buscar solo: se puede buscar de otra forma (también mientras baja: entra a la tanda)
  const paraOtraForma = c.falta - esperan
  const barraFaltan = paraOtraForma > 0 && (filtro === 'todos' || filtro === 'falta') && (
    <div className="faltan-barra">
      <span className="small">{T.faltanBarra(paraOtraForma)}{running ? T.faltanMientras : ''}<Info tip={TIP.reintento} /></span>
      <Boton size="sm" variant="ghost" onClick={() => onReintentar()} title={T.otraFormaTip}>{T.otraForma}</Boton>
    </div>
  )
  return (
    <div className="temas">
      <div className={`cifras${conRevisar || c.escuchar ? ' cifras-seis' : ''}`} role="group">
        {cifra('todos', tracks.length, T.todos, 'neutro')}
        {cifra('curso', c.curso, T.enCurso, c.curso ? 'acento' : 'neutro', { sub: c.curso ? T.haciendo(haciendo(tracks)) : running && !status.preparando && c.espera ? T.enEspera : undefined })}
        {cifra('espera', c.espera, running ? T.porBajar : T.sinTerminar, 'neutro')}
        {conRevisar && cifra('revisar', c.revisar, T.sinRevisar(c.revisar), c.revisar ? 'info' : 'neutro', { info: T.sinRevisarTip })}
        {cifra('listo', c.listo, T.llegaron(c.listo), 'ok', yaEstaban || sinRevisar ? { sub: <>{!!yaEstaban && <>{T.yaEstaban(n(yaEstaban), yaEstaban)}<Info tip={T.yaEstabanTip} /></>}{!!yaEstaban && !!sinRevisar && ' · '}{!!sinRevisar && <>{T.sinPoderRevisar(n(sinRevisar), sinRevisar)}<Info tip={T.sinPoderRevisarTip} /></>}</> } : undefined)}
        {c.escuchar > 0 && cifra('escuchar', c.escuchar, T.escuchar, 'info', { info: escucharTip() })}
        {cifra('falta', c.falta, T.noConseguidos(c.falta), c.falta ? 'atencion' : 'neutro', { info: c.falta ? faltaInfo : undefined, sub: esperan ? <>{T.vuelven(n(esperan))}<Info tip={T.todaviaTip} /></> : undefined })}
      </div>
      {sacados > 0 && <div className="muted small" style={{ margin: 'var(--sp-1) 0' }}>{T.sacados(n(sacados), sacados)}</div>}
      {carpeta && <RenglonCarpeta carpeta={carpeta} esDisco={!!esDisco} quedan={status.tracks.length ? tracks.some(sinTerminar) : carpeta.de > carpeta.llegaron} />}
      {children}
      {barraFaltan}
      {running && !sigue && <div className="row" style={{ justifyContent: 'flex-end', margin: 'var(--sp-1) 0' }}><Boton variant="ghost" size="sm" onClick={seguir} title={T.seguirTip}>{T.seguir}</Boton></div>}
      <div ref={cajaRef}><Caja className="filas">
        {desde > 0 && <div className="muted small" style={{ padding: 'var(--sp-2) var(--sp-4)' }}>{T.antes(n(desde))}</div>}
        {filas.map(fila)}
        {!todas.length && <div className="muted small" style={{ padding: 'var(--sp-3) var(--sp-4)' }}>{T.nadaParaMostrar}</div>}
        {desde + filas.length < todas.length && <div className="muted small" style={{ padding: 'var(--sp-2) var(--sp-4)' }}>{T.ymas(n(todas.length - desde - filas.length))}</div>}
      </Caja></div>
    </div>
  )
}

/**
 * El intento de la carpeta entera: en qué está mientras corre; al terminar, qué trajo (los temas siguen a la vista abajo). `quedan`:
 * hay temas de la lista sin terminar. Se mira cada tema y no los totales: `llegaron` y `de` cuentan el disco entero, y la lista puede
 * tener menos (lo que ya tenías se saltea) o más (una lista común, con temas sueltos).
 */
function RenglonCarpeta({ carpeta, esDisco, quedan }: { carpeta: IntentoCarpeta; esDisco: boolean; quedan: boolean }) {
  if (!carpeta.de) return null // todos los discos ya estaban de una vez anterior: no hubo carpeta que pedir
  const truchos = carpeta.truchos ? T.carpetaTruchos(carpeta.truchos) : ''
  if (!carpeta.fase) {
    return <p className="small muted temas-carpeta">{carpeta.llegaron ? (quedan ? T.carpetaTrajo : T.carpetaTrajoTodo)(n(carpeta.llegaron), n(carpeta.de)) : carpeta.error ? T.carpetaError : carpeta.frenadas ? T.carpetaFrenada : carpeta.truchos || carpeta.sinReconocer || carpeta.perdidos ? T.carpetaSinNinguno : T.carpetaNada}{truchos}{carpeta.llegaron && carpeta.error ? T.carpetaConError : ''}{carpeta.llegaron && carpeta.frenadas ? T.carpetaSeFreno(carpeta.frenadas) : ''}{carpeta.sinReconocer ? T.carpetaSinReconocer(carpeta.sinReconocer) : ''}{carpeta.perdidos ? T.carpetaPerdidos(carpeta.perdidos) : ''}</p>
  }
  // mientras baja todavía no «llegó» ninguno de esta carpeta (se revisan al final): se dice eso, y lo que ya llegó de otras, si hay
  const bajando = carpeta.fase.tipo === 'bajando'
  // en la cola con los archivos ya pedidos, la frase ya dice que no llegó ninguno
  const sinCuenta = (bajando || (carpeta.fase.tipo === 'enCola' && !!carpeta.fase.archivos)) && !carpeta.llegaron
  return (
    <p className="small temas-carpeta">
      <b>{esDisco ? T.disco : T.discos}</b><Info tip={T.carpetaTip} />
      <span className="muted">{fraseFase(carpeta.fase)}{sinCuenta ? '' : T.carpetaVa(n(carpeta.llegaron), n(carpeta.de))}{bajando ? T.carpetaDespues : ''}{truchos}</span>
    </p>
  )
}
