// Historial de NAPIA (rediseño del 14/12, el autor: «el historial me abruma»): arriba un resumen de todo (cuántas listas, cuántos
// temas bajaste, cuántos no se consiguieron), los filtros Todo / Bajados / No conseguidos y una búsqueda por nombre; abajo una tanda
// por renglón, plegada (la última, abierta): HistorialTanda.tsx. Lo guarda el proceso principal en historial.json
// (core/sockseek/tanda.ts); sacar una entrada, o borrar todo el historial (con confirmación, 15/12), no toca lo bajado.
import { useMemo, useState } from 'react'
import { Aviso, Boton, Info, PantallaVacia, Pestanas } from '@paila/diseno'
import type { EntradaHistorial, TandaEstado } from '@paila/shared/napia'
// la nariz sin el borde de figurita, con el brillo del puente que el recorte se había comido (rellenado del dibujo original, 08/12)
import nariz from './assets/nariz.png'
import type { ParaReintentar } from './Reintentar'
import { cant, num, textos } from '@paila/shared/idioma'
import { playlistsDelHistorial, quedoDelHistorial, type ListaQuedo } from '@paila/shared/napia-quedo'
import { contarTemas } from '@paila/shared/napia-cuantos'
import { TIP, n } from './textos'
import { HistorialTanda, type Filtro } from './HistorialTanda'

const T = textos({
  titulo: { es: 'Historial', en: 'History' },
  vacioTitulo: { es: 'Todavía no bajaste nada con NAPIA', en: "You haven't downloaded anything with NAPIA yet" },
  vacio: { es: 'Cuando termine cada lista, acá vas a ver qué llegó y qué no se consiguió, con formas de buscarlo.', en: "When each list finishes, you'll see here what arrived and what couldn't be obtained, with ways to search for it." },
  resumen: {
    es: (l: number, b: string, f: number) => `${cant(l, 'lista', 'listas')} · bajaste ${b}${f ? ` · ${num(f)} ${f === 1 ? 'no se consiguió' : 'no se consiguieron'}` : ''}`,
    en: (l: number, b: string, f: number) => `${l} ${l === 1 ? 'list' : 'lists'} · you downloaded ${b}${f ? ` · ${num(f)} couldn't be obtained` : ''}`,
  },
  temas: { es: (x: number) => cant(x, 'tema', 'temas'), en: (x: number) => cant(x, 'track', 'tracks') },
  filtro: { es: 'Qué mostrar', en: 'What to show' },
  todo: { es: 'Todo', en: 'All' },
  bajados: { es: 'Bajados', en: 'Downloaded' },
  faltan: { es: 'No conseguidos', en: 'Not found' },
  buscar: { es: 'Buscar un tema o una lista', en: 'Search a track or a list' },
  nada: { es: 'Nada con eso.', en: 'Nothing matches.' },
  borrar: { es: 'Borrar el historial', en: 'Clear the history' },
  seguro: {
    es: (l: number) => `¿Borrar el historial de ${cant(l, 'lista', 'listas')}? Lo que bajaste queda donde está; solo se borra esta lista de lo que pasó.`,
    en: (l: number) => `Clear the history of ${l} ${l === 1 ? 'list' : 'lists'}? What you downloaded stays where it is; only this record of what happened is cleared.`,
  },
  siBorrar: { es: 'Sí, borrar', en: 'Yes, clear it' },
  noBorrar: { es: 'No', en: 'No' },
})

interface Props {
  /** Con qué filtro abre. */
  de?: Filtro
  items: EntradaHistorial[]
  onCambio: (h: EntradaHistorial[]) => void
  onVerEnPaila: (folder: string) => void
  onReintentar: (p: ParaReintentar) => void
  /** La tanda de ahora: si la lista de una entrada sigue ahí cortada o frenada, «Seguir» la retoma. */
  tanda: TandaEstado
  running: boolean
  onSeguir: (tandaId: string) => void
  onVerRastro: (id: string) => void
  /** Le pide a PAILA la playlist de esa bajada (la misma que al terminar). */
  onArmar: (q: ListaQuedo) => void
}

const coincide = (e: EntradaHistorial, b: string) => !b || e.lista.toLowerCase().includes(b) || [...e.llegaron, ...(e.deAntes ?? []), ...e.faltan, ...(e.paraEscuchar ?? [])].some((t) => `${t.artist} ${t.title}`.toLowerCase().includes(b))

export default function Historial({ items, tanda, running, de = 'todo', onArmar, ...p }: Props) {
  const playlists = useMemo(() => playlistsDelHistorial(items), [items])
  const [filtro, setFiltro] = useState<Filtro>(de)
  const [texto, setTexto] = useState('')
  const [seguro, setSeguro] = useState(false)
  if (!items.length) return <PantallaVacia imagen={nariz} titulo={T.vacioTitulo}>{T.vacio}</PantallaVacia>
  const busca = texto.trim().toLowerCase()
  // temas, no renglones: el mismo pedido dos veces, cortado o buscado de otra forma cuenta una (napia-cuantos.ts)
  const { bajados: totalBajados, noConseguidos: totalFaltan, pendientes, deAntes } = contarTemas(items)
  const visibles = items.filter((e) => coincide(e, busca) && (filtro === 'todo' || (filtro === 'bajados' ? e.llegaron.length > 0 || deAntes.has(e.id) : pendientes.has(e.id))))
  return (
    <div className="napia-seccion historial">
      <h2 className="napia-seccion-titulo">{T.titulo}<Info tip={TIP.historial} /></h2>
      <div className="row hist-cabeza">
        <p className="hist-resumen">{T.resumen(items.length, T.temas(totalBajados), totalFaltan)}</p>
        {!seguro && <Boton size="sm" variant="ghost" className="push-right" onClick={() => setSeguro(true)}>{T.borrar}</Boton>}
      </div>
      {seguro && <Aviso tone="atencion" style={{ marginBottom: 'var(--sp-3)' }}>{T.seguro(items.length)}
        <div className="row" style={{ marginTop: 'var(--sp-2)' }}>
          <Boton size="sm" variant="danger" onClick={async () => { setSeguro(false); p.onCambio(await window.napia.vaciarHistorial()) }}>{T.siBorrar}</Boton>
          <Boton size="sm" variant="ghost" onClick={() => setSeguro(false)}>{T.noBorrar}</Boton>
        </div></Aviso>}
      <div className="row hist-filtros">
        <Pestanas label={T.filtro} value={filtro} onChange={setFiltro} items={[
          { key: 'todo', label: T.todo },
          { key: 'bajados', label: T.bajados, count: n(totalBajados) },
          { key: 'faltan', label: T.faltan, count: totalFaltan ? n(totalFaltan) : undefined },
        ]} />
        <input type="search" className="hist-buscar push-right" placeholder={T.buscar} aria-label={T.buscar} value={texto} onChange={(x) => setTexto(x.target.value)} />
      </div>
      {!visibles.length && <p className="muted small">{T.nada}</p>}
      {visibles.map((e, i) => {
        // «Seguir» solo en la entrada más nueva de esa lista, si sigue en la tanda sin terminar
        const it = e.tandaId && items.findIndex((x) => x.tandaId === e.tandaId) === items.indexOf(e) ? tanda.items.find((x) => x.id === e.tandaId) : undefined
        const seguir = !!it && (it.estado === 'cortada' || it.estado === 'frenada') && !running
        // con búsqueda o filtro se abren las que coinciden; si no, solo la última
        return <HistorialTanda key={e.id} e={e} abierta={i === 0 || !!busca} filtro={filtro} busca={busca} seguir={seguir} pendientes={pendientes.get(e.id) ?? []} deAntes={deAntes.get(e.id) ?? []} onArmar={playlists.has(e.id) ? () => onArmar(quedoDelHistorial(playlists.get(e.id)!)) : undefined} {...p} />
      })}
    </div>
  )
}
