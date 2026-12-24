// La tarjeta del Inicio con el estado de la colección (MASTERPLAN-5, 2.3 y etapa 1): cómo está tu música, contado de la música
// (no de marcas), con un solo botón para lo que sigue. "Ver cuáles" abre los temas de cada parte y deja marcar "Dejar como está".
// Qué dice cada renglón: Estado.lista.ts. Reemplaza a los "Primeros pasos" (02/11). Desde el 12/12 es el único lugar que dice qué
// anda mal (D190): cada renglón se abre y muestra sus problemas (ProblemCenter.tsx, antes una pantalla aparte), y «Duplicados»
// cuenta también la colección «Para revisar» con el mismo número que la barra. Al final, «Espacio» (D191): un dato, no un pendiente.
import { useEffect, useState } from 'react'
import type { LibraryStats } from '@paila/shared/tableview'
import { Boton, Caja, Info } from '@paila/diseno'
import { cant, num, textos } from '@paila/shared/idioma'
import type { EstadoColeccion, GrupoEstado, ScanStatus } from '@paila/shared/types'
import { Icon } from './icons'
import type { PageKey } from './nav'
import { alDia, juntarNombres, renglones, renglonEspacio, siguiente, type ClaveEstado, type Renglon, type Trabajando } from './Estado.lista'
import { useJob } from './jobs'
import Problemas, { problemasDe, type FilaInicio } from './ProblemCenter'
import type { ProblemKey } from './problems'
import { espacioEn } from './Space'
import { useLibrePapelera, usePapelera } from './papelera'
import { useProfile } from './profile'
import { bytes } from './format'
import { dejarComoEsta } from './hooks/useEstado'
import { TemaFicha } from './ficha'
import { pedirTapas, pestanaDe } from './albumsPestana'

const T = textos({
  titulo: { es: 'Cómo está tu colección', en: 'How your collection is doing' },
  sub: { es: 'Contado de tu música: si deshacés algo, el número vuelve. Hecho es 0.', en: 'Counted from your music: if you undo something, the number comes back. Done means 0.' },
  seguir: { es: (x: string) => `Seguir: ${x}`, en: (x: string) => `Next: ${x}` },
  alDia: { es: 'Está todo al día.', en: 'Everything is up to date.' },
  verCuales: { es: 'Ver cuáles', en: 'See which' },
  ocultar: { es: 'Ocultar', en: 'Hide' },
  dejar: { es: 'Dejar como está', en: 'Leave as it is' },
  dejarTip: {
    es: 'Este no se toca: deja de contar y no vuelve a aparecer acá. Queda guardado en PAILA (viaja con "Pasar a otra compu") y se puede volver a contar.',
    en: 'This one stays untouched: it stops counting and won\'t show up here again. It is saved in PAILA (it travels with "Move to another computer") and you can count it again.',
  },
  volver: { es: 'Volver a contar todos los dejados', en: 'Count all the ones left again' },
  verDejados: { es: (k: number) => `Ver los dejados como están (${num(k)})`, en: (k: number) => `See the ones left as they are (${num(k)})` },
  ocultarDejados: { es: 'Ocultar los dejados', en: 'Hide the ones left' },
  volverUno: { es: 'Volver a contarlo', en: 'Count it again' },
  volverUnoTip: { es: 'Vuelve a aparecer en esta parte (y en Ordenar todo, si le falta algo). No cambia nada en el archivo.', en: 'It shows up again in this part (and in Organize all, if something is missing). Nothing changes in the file.' },
  nuevos: {
    es: (k: number) => `${k === 1 ? 'Llegó 1 tema nuevo' : `Llegaron ${num(k)} temas nuevos`} desde la última vez que ordenaste.`,
    en: (k: number) => `${k === 1 ? '1 new track arrived' : `${num(k)} new tracks arrived`} since you last organized.`,
  },
  ordenarlos: { es: (k: number): string => (k === 1 ? 'Ordenarlo' : 'Ordenarlos'), en: (k: number): string => (k === 1 ? 'Organize it' : 'Organize them') },
  hayMas: { es: (k: number) => `y ${num(k)} más`, en: (k: number) => `and ${num(k)} more` },
  sonidoNota: {
    es: 'El número de arriba es lo que conviene conseguir mejor (lo mismo que dice «Mejorar calidad»). Acá abajo está todo lo que PAILA notó al escuchar: un tema puede estar en más de un grupo, y algunos grupos son solo para saber.',
    en: 'The number above is what is worth getting in a better version (the same one "Improve quality" shows). Below is everything PAILA noticed while listening: a track can be in more than one group, and some groups are just for your information.',
  },
  revisar: { es: (k: number) => `${cant(k, 'tema', 'temas')} en «Para revisar»`, en: (k: number) => `${cant(k, 'track', 'tracks')} in "To review"` },
  revisarTip: {
    es: 'Carpetas que parecen una copia de otra (por ejemplo, un pendrive de Rekordbox guardado en el disco). Es la colección «Para revisar» de Tu música: el mismo número. Duplicados también busca ahí.',
    en: 'Folders that look like a copy of another one (for example, a Rekordbox USB stick saved on the disk). It is the "To review" collection in Your music: the same number. Duplicates also looks there.',
  },
  verPapelera: { es: 'Ver la papelera', en: 'See the trash' },
  verTemas: { es: 'Ver los temas', en: 'See the tracks' },
  // lo que se dice en un renglón mientras un trabajo de PAILA le está cambiando el número (no «todas puestas» buscando tapas)
  buscandoTapas: { es: 'buscando tapas…', en: 'looking for covers…' },
  buscandoInternet: { es: 'buscando en internet…', en: 'looking it up on the internet…' },
  buscandoRepetidos: { es: 'buscando duplicados…', en: 'looking for duplicates…' },
  aplicando: { es: 'aplicando cambios…', en: 'applying changes…' },
  espacioTip: {
    es: 'Cuánto lugar se puede hacer sin perder calidad: pasar los WAV y AIFF a FLAC (el mismo sonido, alrededor de 45 % menos) y borrar de la papelera lo que tiene otra copia en tu música o no es música. No es un pendiente: lo hacés si te hace falta el lugar.',
    en: 'How much room you can make without losing quality: turning WAV and AIFF into FLAC (the same sound, about 45% smaller) and deleting from the trash what has another copy in your music or is not music. It is not a to-do: you do it if you need the room.',
  },
})

/** Los temas de una parte, con "Dejar como está" en cada uno. */
function Cuales({ e, grupo }: { e: EstadoColeccion; grupo: GrupoEstado }) {
  const c = e.grupos[grupo]
  const [ocupado, setOcupado] = useState(false)
  const dejar = async (ids: number[] | 'todos', si = true) => { setOcupado(true); try { await dejarComoEsta(grupo, ids, si) } finally { setOcupado(false) } }
  const [verDejadas, setVerDejadas] = useState(false)
  const lista = verDejadas ? c.dejadas ?? [] : null
  return (
    <div className="estado-cuales">
      <ul>
        {c.filas.map((f) => (
          <li key={f.ids.join()}>
            <span className="estado-cual" title={f.detalle}><TemaFicha id={f.ids.length === 1 ? f.ids[0] : null}>{f.texto}</TemaFicha>{f.detalle && <span className="muted small"> · {f.detalle}</span>}</span>
            <Boton size="sm" variant="ghost" disabled={ocupado} title={T.dejarTip} onClick={() => dejar(f.ids)}>{T.dejar}</Boton>
          </li>
        ))}
      </ul>
      {(c.n ?? 0) > c.filas.length && <p className="muted small">{T.hayMas((c.n ?? 0) - c.filas.length)}</p>}
      {/* lo dejado como está se ve y vuelve de a uno: antes solo se podía volver todo junto sin saber qué era (E49, 15/12) */}
      {c.dejados > 0 && <p className="small"><button className="link small" onClick={() => setVerDejadas(!verDejadas)}>{verDejadas ? T.ocultarDejados : T.verDejados(c.dejados)}</button> · <button className="link small" disabled={ocupado} onClick={() => { setVerDejadas(false); void dejar('todos', false) }}>{T.volver}</button></p>}
      {lista && lista.length > 0 && <ul>
        {lista.map((f) => (
          <li key={f.ids.join()}>
            <span className="estado-cual muted" title={f.detalle}><TemaFicha id={f.ids.length === 1 ? f.ids[0] : null}>{f.texto}</TemaFicha>{f.detalle && <span className="small"> · {f.detalle}</span>}</span>
            <Boton size="sm" variant="ghost" disabled={ocupado} title={T.volverUnoTip} onClick={() => void dejar(f.ids, false)}>{T.volverUno}</Boton>
          </li>
        ))}
      </ul>}
    </div>
  )
}

/** Pedir desde afuera que se abra un renglón (el botón «Ver los problemas» del Inicio). */
export interface AbrirFila { fila: FilaInicio; at: number }

interface Props {
  e: EstadoColeccion; stats: LibraryStats; onGo: (p: PageKey) => void
  /** Ver en Tu música los temas de un problema. */
  onProblem: (k: ProblemKey) => void
  /** Abrir la colección «Para revisar» de Tu música. */
  onRevisar: () => void
  abrir?: AbrirFila | null
  /** La barra de arriba: con el análisis andando, «Análisis» dice cuántos le faltan (no «listo»). */
  scan?: ScanStatus | null
}

/** Lo que PAILA está haciendo ahora y cambia algún renglón (el análisis de la barra de arriba y los trabajos en curso). */
function useTrabajando(scan: ScanStatus | null | undefined): Trabajando {
  // un useJob por tipo, siempre en el mismo orden (son hooks)
  const tapas = useJob('covers')?.running
  const names = useJob('names')?.running, mb = useJob('mb')?.running
  const dups = useJob('dups')?.running
  const apply = useJob('apply')?.running, inbox = useJob('inbox')?.running
  const analizando = scan?.running && scan.job === 'analysis' && !scan.paused ? Math.max(0, scan.toProbe - scan.probed) : null
  const grupos: Trabajando['grupos'] = {}
  if (tapas) grupos.tapas = T.buscandoTapas
  if (names || mb) grupos.internet = T.buscandoInternet
  if (dups) grupos.repetidos = T.buscandoRepetidos
  if (apply || inbox) grupos.carpetas = T.aplicando
  return { analizando, grupos }
}

export default function Estado({ e, stats, onGo, onProblem, onRevisar, abrir, scan }: Props) {
  const { djTools } = useProfile()
  const [abierto, setAbierto] = useState<FilaInicio | null>(null)
  useEffect(() => { if (abrir) setAbierto(abrir.fila) }, [abrir])
  const trabajando = useTrabajando(scan)
  const todas = renglones(e, trabajando)
  const sig0 = siguiente(todas)
  // en el Inicio, «Nombres oficiales» y «Nombres» van juntos (P3): «Seguir» y la marca de lo que toca apuntan al renglón junto
  const lista = juntarNombres(todas)
  const sig = sig0 && (lista.find((x) => x.clave === sig0.clave || x.tambien === sig0.clave) ?? sig0)
  // Espacio: las mismas cuentas que su pantalla y que la Papelera (no es un grupo del estado: no hay nada que «dejar como está»)
  const [ahorro, setAhorro] = useState<{ count: number; saving: number } | null>(null)
  useEffect(() => { let vivo = true; void window.paila.spaceSavings().then((r) => { if (vivo) setAhorro(r.wavAiff) }, () => { if (vivo) setAhorro({ count: 0, saving: 0 }) }); return () => { vivo = false } }, [e.total])
  const pap = usePapelera(e.total)
  const libre = useLibrePapelera(pap) // la misma cuenta que «Para hacer» (una sola vez por estado de la papelera)
  const esp = renglonEspacio(ahorro, pap ? pap.bytes : null, bytes, libre)
  const revisar = stats.counts.revisar?.n ?? 0
  // «Tapas» abre Discos y tapas en la pestaña de las tapas (no en «Discos completos»)
  const ir = (r: Renglon) => { if (pestanaDe(r.clave) === 'tapas') pedirTapas(); onGo(r.page) }
  /** Lo que se ve al abrir un renglón: sus problemas, «Para revisar» (en Duplicados) y sus temas. */
  const seAbre = (clave: FilaInicio, conLista: boolean) => conLista || problemasDe(clave, stats, djTools).length > 0 || (clave === 'repetidos' && revisar > 0)
  const boton = (clave: FilaInicio) => <button className="link small" aria-expanded={abierto === clave} onClick={() => setAbierto(abierto === clave ? null : clave)}>{abierto === clave ? T.ocultar : T.verCuales}</button>
  const adentro = (clave: FilaInicio, conLista: boolean, tambien?: ClaveEstado) => abierto === clave && (
    <li key={`${clave}-cuales`} className="estado-abierto">
      {clave === 'sonido' && problemasDe(clave, stats, djTools).length > 0 && <p className="muted small estado-nota">{T.sonidoNota}</p>}
      <Problemas fila={clave} stats={stats} onProblem={onProblem} onGo={onGo} />
      {clave === 'repetidos' && revisar > 0 && (
        <div className="estado-revisar"><span><b>{T.revisar(revisar)}</b> <Info tip={T.revisarTip} /></span><Boton size="sm" variant="ghost" onClick={onRevisar}>{T.verTemas}</Boton></div>
      )}
      {conLista && clave !== 'espacio' && clave !== 'escuchar' && <Cuales e={e} grupo={clave} />}
      {conLista && tambien && tambien !== 'escuchar' && <Cuales e={e} grupo={tambien} />}
    </li>
  )
  const fila = (r: Renglon & { tambien?: ClaveEstado }) => (
    <li key={r.clave} data-fila={r.clave} className={`${r.como === 'hecho' ? 'hecho' : ''}${r === sig ? ' toca' : ''}`}>
      <button className="pasos-fila" onClick={() => ir(r)}>
        <span className="pasos-n num">{r.como === 'hecho' ? <Icon name="check" size={13} /> : r.como === 'espera' ? '…' : '•'}</span>
        <b>{r.titulo}</b><span className="muted small">{r.texto}</span>
      </button>
      {seAbre(r.clave, r.lista && r.clave !== 'escuchar') && boton(r.clave)}
    </li>
  )
  return (
    <Caja className="pasos estado" head={<>
      <span className="rotulo">{T.titulo} <Info tip={T.sub} /></span>
      {/* el paso que sigue va arriba: al pie de la lista no se veía sin bajar en una notebook (recorrido del 11/12) */}
      {sig && <span className="push-right"><Boton size="sm" onClick={() => ir(sig)}>{T.seguir(sig.titulo)}</Boton></span>}
    </>}>
      {/* lo que llegó (Bandeja, NAPIA, carpetas copiadas) desde la última vez que ordenaste: el mismo número que dice Ordenar (M11) */}
      {(e.nuevos ?? 0) > 0 && (
        <div className="estado-nuevos"><span>{T.nuevos(e.nuevos ?? 0)}</span><button className="link small" onClick={() => onGo('ordenar')}>{T.ordenarlos(e.nuevos ?? 0)}</button></div>
      )}
      <ul className="pasos-lista">
        {lista.map((r) => [fila(r), adentro(r.clave, r.lista, r.tambien)])}
        {/* Espacio: un dato, no un pendiente (no cambia «Seguir» ni «Está todo al día») */}
        <li data-fila="espacio" className="dato">
          <button className="pasos-fila" onClick={() => { if (ahorro?.count) espacioEn('ahorro'); onGo('space') }}>
            <span className="pasos-n num"><Icon name="pie" size={12} /></span>
            <b>{esp.titulo}</b><span className="muted small">{esp.texto}</span>
          </button>
          <Info tip={T.espacioTip} />
          {/* la papelera vive acá (P4): «Para hacer» la repite solo si ya es mucho */}
          {(pap?.bytes ?? 0) > 0 && <button className="link small" onClick={() => onGo('trash')}>{T.verPapelera}</button>}
          {seAbre('espacio', false) && boton('espacio')}
        </li>
        {adentro('espacio', false)}
      </ul>
      {!sig && alDia(lista) && <div className="estado-pie"><span className="muted">{T.alDia}</span></div>}
    </Caja>
  )
}
