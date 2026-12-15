// Sección Bajando de NAPIA (14/12): lo que baja o espera, siempre en el mismo lugar. Arriba, adónde va y con qué calidad en un
// renglón (cambiarlo es en Ajustes; la primera vez, «¿Guardamos acá?» acá mismo, porque sin eso no se puede bajar); lo que ya
// tenés de la lista y si ya se bajó antes; la tanda (Entrada.tsx); la bajada con su botón, el avance y los temas (Bajada.tsx).
// Sin nada en la tanda, una pantalla vacía que lleva a Buscar.
import { useEffect, useState, type ComponentProps } from 'react'
import { Aviso, Boton, Info, PantallaVacia } from '@paila/diseno'
import type { Destino, IndexSummary, NapiaOptions, TandaEstado, YaTenes } from '@paila/shared/napia'
import { artistaYTitulo } from '@paila/shared/nombre-tema'
import { textos } from '@paila/shared/idioma'
import nariz from './assets/nariz.png'
import { TIP, n } from './textos'
import Entrada from './Entrada'
import Bajada from './Bajada'

const T = textos({
  vacioTitulo: { es: 'No hay nada para bajar', en: 'Nothing to download' },
  vacio: { es: 'Buscá un tema, un artista o una playlist, o traé una lista: aparece acá, lista para bajar.', en: 'Search for a track, an artist or a playlist, or bring in a list: it shows up here, ready to download.' },
  irBuscar: { es: 'Ir a Buscar', en: 'Go to Search' },
  vaA: { es: 'Va a', en: 'Goes to' },
  conCalidad: { es: (c: string) => ` · ${c}`, en: (c: string) => ` · ${c}` },
  cambiar: { es: 'Cambiar', en: 'Change' },
  cambiarTip: { es: 'La carpeta, la calidad y las opciones están en Ajustes', en: 'The folder, the quality and the options are in Settings' },
  buena: { es: 'buena calidad', en: 'good quality' },
  sinperdida: { es: 'solo sin pérdida', en: 'lossless only' },
  cualquiera: { es: 'la calidad que haya', en: 'whatever quality there is' },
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

type PropsBajada = ComponentProps<typeof Bajada>
interface Props extends Omit<PropsBajada, 'tanda'> {
  tanda: TandaEstado
  onTanda: (t: TandaEstado) => void
  options: NapiaOptions | null
  onDestino: (d: Destino) => void
  onIr: (s: 'buscar' | 'ajustes') => void
}

export default function Bajando(p: Props) {
  const { tanda, status, onTanda, options, destino, onDestino, onIr, onReintentar } = p
  const running = !!status?.running
  const espera = tanda.items.filter((i) => i.estado === 'espera')
  // con una sola lista en espera se muestra todo de ella (lo que ya tenés, si ya se bajó antes); con varias, cada fila lo dice
  const sola = !running && tanda.items.length === 1 && espera.length === 1 ? espera[0].list : null
  const [previous, setPrevious] = useState<IndexSummary | null>(null)
  const [yaTenes, setYaTenes] = useState<YaTenes | null>(null)
  const listName = sola?.name ?? ''
  useEffect(() => { if (listName) void window.napia.previous(listName).then(setPrevious); else setPrevious(null) }, [listName, destino?.folder, status?.finished])
  useEffect(() => {
    let vivo = true
    if (sola && options?.saltearTenes) void window.napia.yaTenes(sola).then((y) => { if (vivo) setYaTenes(y) }); else setYaTenes(null)
    return () => { vivo = false }
  }, [sola, options?.saltearTenes])

  if (!tanda.items.length && !status?.tracks.length) {
    return <PantallaVacia imagen={nariz} titulo={T.vacioTitulo} accion={<Boton onClick={() => onIr('buscar')}>{T.irBuscar}</Boton>}>{T.vacio}</PantallaVacia>
  }
  const calidad = options ? T[options.calidad] : ''
  return (
    <div className="napia-seccion napia-bajando">
      {destino && (destino.confirmado
        ? <div className="napia-destino-corto small"><span className="muted">{T.vaA}</span> <bdi className="ellipsis" title={destino.folder}>{destino.folder}</bdi><span className="muted">{T.conCalidad(calidad)}</span><Info tip={TIP.carpeta} />
          <button className="link small push-right" title={T.cambiarTip} onClick={() => onIr('ajustes')}>{T.cambiar}</button></div>
        : <Aviso className="napia-destino-corto"><b>{T.guardamos}</b> <bdi>{destino.folder}</bdi>{T.primeraVez}
          <div className="row" style={{ marginTop: 'var(--sp-2)' }}>
            <Boton size="sm" disabled={running} onClick={async () => onDestino(await window.napia.confirmDestino())}>{T.siGuardar}</Boton>
            <Boton size="sm" variant="ghost" disabled={running} onClick={async () => onDestino(await window.napia.chooseDestino())}>{T.elegirOtra}</Boton>
          </div></Aviso>)}
      <Entrada tanda={tanda} running={running} status={status} onTanda={onTanda} onReintentar={onReintentar} />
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
      <Bajada {...p} />
    </div>
  )
}
