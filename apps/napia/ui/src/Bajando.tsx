// Sección Bajando de NAPIA (rediseño del 30/12, D254). Decide qué se ve: lo que baja o espera (Bajada.tsx: el recuadro con la cuenta, las
// listas de la tanda y los temas), lo que terminó (Termino.tsx) o, sin nada, una pantalla vacía que lleva a Buscar. También «¿Guardamos
// acá?» la primera vez (sin eso no se puede bajar), lo que ya tenés de la lista que espera y si ya se bajó antes.
import { useEffect, useState } from 'react'
import { Aviso, Boton, Info, PantallaVacia } from '@paila/diseno'
import type { Destino, EntradaHistorial, IndexSummary, NapiaList, NapiaOptions, TandaEstado, YaTenes } from '@paila/shared/napia'
import { comoQuedo, listasDeLaTanda, type ListaQuedo } from '@paila/shared/napia-quedo'
import { artistaYTitulo } from '@paila/shared/nombre-tema'
import { textos } from '@paila/shared/idioma'
import nariz from './assets/nariz.png'
import { CALIDAD, TIP, n } from './textos'
import Entrada from './Entrada'
import Bajada, { type PropsBajada } from './Bajada'
import PieBajada from './PieBajada'
import { estadoDeParada } from './parada'
import Termino, { vigila } from './Termino'

const T = textos({
  vacioTitulo: { es: 'No hay nada para bajar', en: 'Nothing to download' },
  vacio: { es: 'Buscá un tema, un artista o una playlist, o traé una lista: aparece acá, lista para bajar.', en: 'Search for a track, an artist or a playlist, or bring in a list: it shows up here, ready to download.' },
  irBuscar: { es: 'Ir a Buscar', en: 'Go to Search' },
  vaA: { es: 'Van a', en: 'They go to' },
  quedaronEn: { es: (c: string) => `Quedaron en ${c}`, en: (c: string) => `They ended up in ${c}` },
  guardarFaltan: { es: (c: string, k: number) => (k === 1 ? 'Guardar el que falta en un texto' : `Guardar los ${c} que faltan en un texto`), en: (c: string, k: number) => (k === 1 ? 'Save the missing one to a text file' : `Save the ${c} missing ones to a text file`) },
  otraVez: { es: 'Volver a bajar la lista', en: 'Download the list again' },
  otraVezTip: { es: 'Busca de nuevo lo que falta: lo que ya bajó no se baja otra vez', en: "Searches again for what's missing: what already arrived isn't downloaded again" },
  verHistorial: { es: 'Ver el historial', en: 'See the history' },
  cerrar: { es: 'Sacarla de acá', en: 'Clear this' },
  cerrarTip: { es: 'Deja Bajando vacío. Lo bajado queda donde está, y la lista en el Historial.', en: 'Leaves Downloading empty. What was downloaded stays where it is, and the list in the History.' },
  conCalidad: { es: (c: string) => ` · ${c}`, en: (c: string) => ` · ${c}` },
  cambiar: { es: 'Cambiar', en: 'Change' },
  cambiarTip: { es: 'La carpeta, la calidad y las opciones están en Ajustes', en: 'The folder, the quality and the options are in Settings' },
  guardamos: { es: '¿Guardamos acá?', en: 'Save here?' },
  primeraVez: { es: ' Es la primera vez: fijate si te sirve esta carpeta. Después la podés cambiar en Ajustes.', en: ' This is the first time: check that this folder works for you. You can change it later in Settings.' },
  siGuardar: { es: 'Sí, guardar acá', en: 'Yes, save here' },
  elegirOtra: { es: 'Elegir otra', en: 'Choose another' },
  mejorar: {
    es: (m: number) => `${n(m)} ${m === 1 ? 'lo tenés' : 'los tenés'} en mala calidad: se ${m === 1 ? 'baja' : 'bajan'} para reemplazar${m === 1 ? 'lo' : 'los'} (solo si llega uno claramente mejor).`,
    en: (m: number) => `You have ${n(m)} in poor quality: ${m === 1 ? 'it is' : 'they are'} downloaded to replace ${m === 1 ? 'it' : 'them'} (only if a clearly better one arrives).`,
  },
  yaTenes: {
    es: (t: number, f: number) => `${n(t)} ${t === 1 ? 'tema ya está' : 'temas ya están'} en PAILA y se ${t === 1 ? 'saltea' : 'saltean'}; se ${f === 1 ? 'baja' : 'bajan'} ${n(f)}.`,
    en: (t: number, f: number) => `${n(t)} ${t === 1 ? 'track is' : 'tracks are'} already in PAILA and ${t === 1 ? 'is' : 'are'} skipped; ${n(f)} will be downloaded.`,
  },
  verCuales: { es: 'Ver cuáles', en: 'See which' },
  notaDe: { es: (g: string) => `nota ${g}: se reemplaza`, en: (g: string) => `grade ${g}: gets replaced` },
  yaSeBajo: { es: 'Esta lista ya se bajó antes: ', en: 'This list was downloaded before: ' },
  yaEstan: { es: (k: number): string => (k === 1 ? ' ya está (se saltea), ' : ' ya están (se saltean), '), en: (k: number): string => (k === 1 ? ' is already there (skipped), ' : ' are already there (skipped), ') },
  noSeEncontraron: { es: (k: number): string => (k === 1 ? ' no se encontró (se vuelve a buscar)' : ' no se encontraron (se vuelven a buscar)'), en: (k: number): string => (k === 1 ? " wasn't found (it's searched for again)" : " weren't found (they're searched for again)") },
  noLlegaron: { es: (k: number): string => (k === 1 ? ' no llegó a terminar' : ' no llegaron a terminar'), en: (): string => " didn't finish" },
  aMedias: { es: (k: number): string => (k === 1 ? ' quedó a medio bajar' : ' quedaron a medio bajar'), en: (k: number): string => (k === 1 ? ' was left half-downloaded' : ' were left half-downloaded') },
})

interface Props extends PropsBajada {
  onTanda: (t: TandaEstado) => void
  options: NapiaOptions | null
  onDestino: (d: Destino) => void
  onIr: (s: 'buscar' | 'ajustes' | 'historial') => void
  /** Pone de nuevo en espera esas listas y arranca (lo ya bajado se saltea). */
  onDeNuevo: (ids: string[]) => void
  /** Abre la Bandeja de PAILA con lo que llegó a esa carpeta. */
  onVerEnPaila: (folder: string) => void
  /** «Armar la playlist» de una lista que terminó: se la pide a PAILA. */
  onArmar: (q: ListaQuedo) => void
  onOpenPaila: () => void
  /** De ahí sale cómo quedó cada lista, contando todas sus pasadas (packages/shared/napia-quedo.ts). */
  historial: EntradaHistorial[]
}

/** Lo que PAILA dice que ya tenés de esas listas terminadas (no se buscó: no es que falte). */
function useTenias(listas: { id: string; lista: NapiaList }[], saltea: boolean) {
  const [tenias, setTenias] = useState<Record<string, { artist: string; title: string }[]>>({})
  const cuales = listas.map((l) => l.id).join('|')
  useEffect(() => {
    let vivo = true
    if (saltea) for (const l of listas) void window.napia.yaTenes(l.lista).then((y) => { if (vivo && y) setTenias((x) => ({ ...x, [l.id]: y.tenes })) }, () => {})
    return () => { vivo = false }
  }, [cuales, saltea]) // eslint-disable-line react-hooks/exhaustive-deps
  return tenias
}

export default function Bajando(p: Props) {
  const { tanda, status, onTanda, options, destino, onDestino, onIr, onReintentar, onDeNuevo, historial, arrancando, ready } = p
  const running = !!status?.running || !!arrancando
  const items = tanda.items, espera = items.filter((i) => i.estado === 'espera')
  // con una sola lista en espera se muestra todo de ella (lo que ya tenés, si ya se bajó antes); con varias, cada fila lo dice
  const sola = !running && items.length === 1 && espera.length === 1 ? espera[0].list : null
  const [previous, setPrevious] = useState<IndexSummary | null>(null)
  const [yaTenes, setYaTenes] = useState<YaTenes | null>(null)
  const listName = sola?.name ?? ''
  useEffect(() => { if (listName) void window.napia.previous(listName).then(setPrevious); else setPrevious(null) }, [listName, destino?.folder, status?.finished])
  useEffect(() => {
    let vivo = true
    if (sola && options?.saltearTenes) void window.napia.yaTenes(sola).then((y) => { if (vivo) setYaTenes(y) }); else setYaTenes(null)
    return () => { vivo = false }
  }, [sola, options?.saltearTenes])
  // terminó todo: ni baja, ni espera, ni quedó algo a medias
  const termino = !running && items.length > 0 && !espera.length && items.every((i) => i.estado === 'terminada')
  const listas = termino ? listasDeLaTanda(items) : []
  // una lista parada de cuando NAPIA estaba abierta antes: sus temas salen del Historial
  const parada = !running && !espera.length && !termino && items.length > 0 && !items.some((i) => i.id === status?.tandaId) ? listasDeLaTanda(items)[0] : null
  const tenias = useTenias(listas, termino && !!options?.saltearTenes)

  if (!items.length && !status?.tracks.length) {
    return <PantallaVacia imagen={nariz} titulo={T.vacioTitulo} accion={<Boton onClick={() => onIr('buscar')}>{T.irBuscar}</Boton>}>{T.vacio}</PantallaVacia>
  }
  const onElegida = (t: TandaEstado) => { onTanda(t); if (!running) p.onBajar?.() }
  const cambiar = <button type="button" className="link" title={T.cambiarTip} onClick={() => onIr('ajustes')}>{T.cambiar}</button>
  const vanA = destino && <><span className="van-a">{T.vaA} <bdi title={destino.folder}>{destino.folder}</bdi>{options && T.conCalidad(CALIDAD[options.calidad])}</span> · {cambiar}</>
  const lasListas = <Entrada tanda={tanda} running={running} status={status} onTanda={onTanda} onReintentar={onReintentar} />
  if (termino) {
    const quedaron = listas.map(({ id, lista, items: suyos }) => comoQuedo(lista, suyos, historial, tenias[id], status && suyos.some((i) => i.id === status.tandaId) ? status.tracks : []))
    const faltan = quedaron.flatMap((q) => q.temas.filter((t) => t.estado === 'falta' && !t.repite))
    return (
      <div className="napia-seccion napia-bajando">
        <Termino listas={quedaron} vigila={vigila(destino?.bandeja, quedaron[0]?.folder)} onVerEnPaila={p.onVerEnPaila} onOpenPaila={p.onOpenPaila} onArmar={p.onArmar} onReintentar={onReintentar} onElegida={onElegida}>{listas.length > 1 && lasListas}</Termino>
        <PieBajada status={status} running={false} puerto={p.puerto} onProbarPuerto={p.onProbarPuerto} onFirewall={p.onFirewall} vanA={quedaron.length === 1 && quedaron[0].folder ? T.quedaronEn(quedaron[0].folder) : null} folder={quedaron.length === 1 ? quedaron[0].folder : null}>
          {faltan.length > 0 && <button type="button" className="link" onClick={() => void window.napia.saveMissing(faltan, quedaron.length === 1 ? quedaron[0].nombre : undefined)}>{T.guardarFaltan(n(faltan.length), faltan.length)}</button>}
          {listas.length === 1 && <button type="button" className="link" disabled={!ready} title={T.otraVezTip} onClick={() => onDeNuevo(items.filter((i) => !i.reintento).map((i) => i.id))}>{T.otraVez}</button>}
          <button type="button" className="link" onClick={() => onIr('historial')}>{T.verHistorial}</button>
          <button type="button" className="link" title={T.cerrarTip} onClick={async () => onTanda(await window.napia.limpiarTanda())}>{T.cerrar}</button>
        </PieBajada>
      </div>
    )
  }
  return (
    <div className="napia-seccion napia-bajando">
      {destino && !destino.confirmado && <Aviso><b>{T.guardamos}</b> <bdi>{destino.folder}</bdi>{T.primeraVez}
        <div className="row" style={{ marginTop: 'var(--sp-2)' }}>
          <Boton size="sm" disabled={running} onClick={async () => onDestino(await window.napia.confirmDestino())}>{T.siGuardar}</Boton>
          <Boton size="sm" variant="ghost" disabled={running} onClick={async () => onDestino(await window.napia.chooseDestino())}>{T.elegirOtra}</Boton>
        </div></Aviso>}
      <Bajada {...p} onElegida={onElegida} status={parada ? estadoDeParada(comoQuedo(parada.lista, parada.items, historial)) : status} vanA={vanA} onBajar={espera.length ? p.onBajar : () => onDeNuevo(items.filter((i) => i.estado !== 'terminada').map((i) => i.id))}>
        {(items.length > 1 || sola) && lasListas}
        {yaTenes && (yaTenes.tenes.length > 0 || yaTenes.mejorar.length > 0) && (
          <Aviso className="napia-aviso-lista">
            {yaTenes.tenes.length > 0 && T.yaTenes(yaTenes.tenes.length, yaTenes.faltan.length)}
            {yaTenes.mejorar.length > 0 && <>{yaTenes.tenes.length > 0 ? ' ' : ''}{T.mejorar(yaTenes.mejorar.length)}</>}
            <details style={{ marginTop: 'var(--sp-2)' }}>
              <summary>{T.verCuales}</summary>
              <ul className="small" style={{ margin: 'var(--sp-2) 0 0', paddingLeft: 'var(--sp-4)', maxHeight: 180, overflow: 'auto' }}>
                {yaTenes.tenes.map((t, i) => <li key={i}>{artistaYTitulo(t.artist, t.title)} <span className="muted">({t.enPaila})</span></li>)}
                {yaTenes.mejorar.map((t, i) => <li key={`m${i}`}>{artistaYTitulo(t.artist, t.title)} <span className="muted">({T.notaDe(t.nota)} · {t.enPaila})</span></li>)}
              </ul>
            </details>
          </Aviso>
        )}
        {previous && previous.bajados + previous.noEncontrados + previous.pendientes > 0 && (
          <Aviso className="napia-aviso-lista">
            {T.yaSeBajo}{n(previous.bajados)}{T.yaEstan(previous.bajados)}{n(previous.noEncontrados)}{T.noSeEncontraron(previous.noEncontrados)}{previous.pendientes ? `, ${n(previous.pendientes)}${T.noLlegaron(previous.pendientes)}` : ''}{previous.aMedias ? <>, {n(previous.aMedias)}{T.aMedias(previous.aMedias)}<Info tip={TIP.aMedias} /></> : ''}.
          </Aviso>
        )}
      </Bajada>
    </div>
  )
}
