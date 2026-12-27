// Tabla de temas (Temas y una playlist): columnas, orden, el play de cada renglón, selección múltiple, edición en la celda y arrastre
// hacia playlists. Cómo se ve (densidad, tapas, columnas) se elige en el «⋯» de arriba: MenuTabla.tsx.
import { Icon } from './icons'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import type { EditableField, Track } from '@paila/shared/types'
import type { SortKey } from '@paila/shared/trackinfo'
import { display } from './format'
import { DRAG_TYPE } from './Playlists'
import EmptyState from './EmptyState'
import { SinMusica } from './escanear'
import type { TableRows } from './hooks/useBigTable'
import { alDobleClic, filaAlto, useCabina } from '@paila/diseno'
import { useProfile } from './profile'
import { abrirMenuTema, menuDebajo } from './pedidosTema'
import type { VerTabla } from './MenuTabla'
import { colorDe, iniciales, useThumb } from './thumbs'
import { useEstilo } from '@paila/diseno'
import { T } from './TrackTable.textos'
import { COLUMNS, TEMA, columnasDeFabrica, temaUnido } from './columnasTabla'
import { useAnchoColumnas } from './columnasMedir'
import { CLAVES_CABINA, CLAVES_NORMAL } from './columnasReparto'

export { COLUMNS, useColumns } from './columnasTabla'
export type { SortKey }

/** Columnas que se editan en la celda: clic en la fila ya elegida (como renombrar en el Explorador). */
const CELL_FIELD: Partial<Record<SortKey, [EditableField, keyof Track]>> = {
  // idioma-ok (nombres de campos)
  artist: ['artist', 'artist'], title: ['title', 'title'], album: ['album', 'album'], year: ['year', 'year'], genre: ['genre', 'genre'],
}

/** La tapita de la fila (se pide si la fila queda a la vista un momento: al scrollear rápido no se piden todas). */
function TapaFila({ t }: { t: Track }) {
  const src = useThumb(t.id, 180)
  const name = display(t).artist || display(t).title
  return <div className="tapa-fila">{src ? <img src={src} alt="" /> : <span style={{ background: colorDe(name) }}>{iniciales(name)}</span>}</div>
}
/** El lugar del número (o el play) de cada renglón, en px. */
const NUMERO_W = 40

/** Filas de más que se piden arriba y abajo de lo visible (biblioteca grande). */
const PREFETCH = 60

interface Props {
  /** Los temas a la vista (de la lista completa o, en una biblioteca grande, pedidos de a poco al proceso principal). */
  rows: TableRows
  sort: { key: SortKey; dir: 1 | -1 }
  onSort: (key: SortKey) => void
  selected: number | null
  multi: Set<number>
  /** Temas que se arrastran al soltar una fila sobre una playlist. */
  dragIds: (id: number) => number[]
  /** Cambios pendientes de tags, por "id:campo" (valor nuevo). */
  pending: Map<string, string | null>
  onEdit: (id: number, field: EditableField, value: string | null) => void
  onSelect: (id: number, mod: { ctrl: boolean; shift: boolean }) => void
  onOpen: (id: number) => void
  /** Las columnas que se ven (useColumns, en App: las usan las vistas guardadas y "A Excel"). */
  shown: Set<SortKey>
  /** Densidad, tapas y las columnas que no entran (useVerTabla). */
  ver: VerTabla
  /** «+2 ocultas»: abre el «⋯» donde se eligen las columnas. */
  onOcultas: () => void
  /** El tema que suena: su renglón va marcado. */
  sonando: number | null
  /** Qué decir si no hay ninguno (en una búsqueda, lo que sí se llama así). */
  vacio?: React.ReactNode
  sinMusica?: boolean // ningún archivo (base nueva o carpeta vacía): el vacío lo dice, no sugiere otra búsqueda
}

export default function TrackTable({ rows, sort, onSort, selected, multi, dragIds, pending, onEdit, onSelect, onOpen, shown, ver, onOcultas, sonando, sinMusica, vacio }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null)
  // en una ventana angosta la tabla se desplaza de costado: el encabezado la acompaña (antes quedaba quieto, desalineado, y
  // empujaba toda la ventana con una segunda barra de desplazamiento; prueba de usabilidad, pantalla chica, 27/10/2026)
  const headRef = useRef<HTMLDivElement>(null)
  const [cabina] = useCabina()
  const { compacta, tapas, setOcultas } = ver
  const ROW_H = filaAlto(cabina, compacta) // más alta en cómoda y en modo cabina (letra más grande)
  const virt = useVirtualizer({ count: rows.ids.length, getScrollElement: () => scrollRef.current, estimateSize: () => ROW_H, overscan: 20 })
  useEffect(() => { virt.measure() }, [ROW_H]) // eslint-disable-line react-hooks/exhaustive-deps
  const items = virt.getVirtualItems()
  // biblioteca grande: pedir las filas que se ven y unas cuantas más arriba y abajo (al desplazarse ya están)
  const first = items[0]?.index ?? 0, last = items[items.length - 1]?.index ?? -1
  useEffect(() => { if (last >= first) rows.need(rows.ids.slice(Math.max(0, first - PREFETCH), last + 1 + PREFETCH), first) }, [first, last, rows])
  const [editing, setEditing] = useState<{ id: number; key: SortKey } | null>(null)
  const lastClick = useRef({ id: -1, t: 0 })
  const elegidas = useMemo(() => temaUnido(COLUMNS.filter((c) => shown.has(c.key)), compacta), [shown, compacta])
  const tapaW = compacta ? (cabina ? 34 : 26) : (cabina ? 50 : 40)
  // el ancho de cada columna sale de medir su contenido y su encabezado con la letra de ahora (columnasMedir.tsx): las de números
  // y chips quedan justas, Artista y Título se llevan lo que sobra; si no entran todas, el sello va corto y, como último recurso,
  // se esconden las de menor prioridad (columnasReparto.ts)
  const [estilo] = useEstilo()
  const { djTools } = useProfile()
  const deFabrica = useMemo(() => columnasDeFabrica(djTools), [djTools])
  const ancho = useAnchoColumnas(elegidas, { cuerpo: scrollRef, tapaW: NUMERO_W + (tapas ? tapaW : 0), ordenadaPor: sort.key, deFabrica, claves: djTools ? CLAVES_CABINA : CLAVES_NORMAL, clave: `${estilo}${cabina}${compacta}` })
  const ocultas = ancho.reparto?.ocultas ?? []
  useEffect(() => setOcultas(ocultas.join()), [ocultas.join()]) // eslint-disable-line react-hooks/exhaustive-deps
  const cols = useMemo(() => elegidas.filter((c) => !ocultas.includes(c.key)), [elegidas, ocultas.join()]) // eslint-disable-line react-hooks/exhaustive-deps
  const style = useMemo(() => {
    const avisoW = ocultas.length ? 'max-content' : '30px'
    const molde = ancho.molde ?? cols.map((c) => c.width).join(' ')
    return { gridTemplateColumns: `${NUMERO_W}px ` + (tapas ? `${tapaW}px ` : '') + molde + ' ' + avisoW }
  }, [cols, tapas, tapaW, ancho.molde, ocultas.length])
  const nombres = (keys: string[]) => keys.map((k) => COLUMNS.find((c) => c.key === k)?.label ?? k).join(', ')

  return (
    <div className={`table dens-${compacta ? 'compacta' : 'comoda'}${ancho.reparto?.corto ? ' sellos-cortos' : ''}`}>
      {ancho.medir}
      <div className="thead" ref={headRef} style={style}>
        <div className="th" />{tapas && <div className="th" />}
        {cols.map((c) => c === TEMA ? (
          <div key={c.key} className="th th-dual">
            {(['title', 'artist'] as const).map((k) => <button key={k} onClick={() => onSort(k)}>{k === 'title' ? T.tema : T.artista}{sort.key === k && <span className="arrow"><Icon name={sort.dir === 1 ? 'up' : 'down'} size={12} /></span>}</button>)}
          </div>
        ) : (
          <button key={c.key} className={`th ${c.num ? 'num' : ''}`} onClick={() => onSort(c.key)} title={c.help}>
            {c.label}{c.help && <span className="info">ⓘ</span>}
            {sort.key === c.key && <span className="arrow"><Icon name={sort.dir === 1 ? 'up' : 'down'} size={12} /></span>}
          </button>
        ))}
        {ocultas.length > 0 && <button className="th cols-aviso" onClick={onOcultas} title={T.ocultasTip(nombres(ocultas))}>{T.ocultas(ocultas.length)}</button>}
      </div>
      <div className="tbody" ref={scrollRef} onScroll={(e) => { if (headRef.current) headRef.current.style.transform = `translateX(${-e.currentTarget.scrollLeft}px)` }} tabIndex={0} aria-label={T.lista} onKeyDown={(e) => {
        if (editing || (e.target as HTMLElement).tagName === 'INPUT') return
        if (e.key === 'Enter' && selected != null) { e.preventDefault(); onOpen(selected); return }
        // la tecla de menú (o Mayús + F10) abre el menú del tema elegido, como el clic derecho
        if ((e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) && selected != null) {
          e.preventDefault()
          const fila = scrollRef.current?.querySelector(`[data-id="${selected}"] .fila-mas`)
          if (fila) menuDebajo(fila, dragIds(selected), 'tabla')
          return
        }
        const dir = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
        if (!dir || e.ctrlKey || e.metaKey || e.shiftKey || !rows.ids.length) return
        e.preventDefault()
        const at = selected == null ? -1 : rows.ids.indexOf(selected)
        const to = Math.max(0, Math.min(rows.ids.length - 1, at + (at < 0 ? (dir > 0 ? 1 : 0) : dir)))
        onSelect(rows.ids[to], { ctrl: false, shift: false })
        virt.scrollToIndex(to)
      }}>
        <div style={{ height: virt.getTotalSize(), position: 'relative' }}>
          {items.map((v) => {
            const id = rows.ids[v.index]
            const t = rows.get(id)
            // todavía en camino (biblioteca grande): una fila vacía del mismo alto
            if (!t) return <div key={id} data-id={id} className="tr loading-row" style={{ ...style, height: ROW_H, transform: `translateY(${v.start}px)` }}><div className="td" />{tapas && <div className="td" />}<div className="td muted">…</div></div>
            return (
              <div
                key={t.id} data-id={t.id}
                className={`tr ${selected === t.id || multi.has(t.id) ? 'sel' : ''} ${t.error ? 'err' : ''} ${t.missing ? 'missing' : ''}${sonando === t.id ? ' suena' : ''}`}
                title={t.missing ? T.desaparecido : undefined}
                style={{ ...style, height: ROW_H, transform: `translateY(${v.start}px)` }}
                onClick={(e) => {
                  const wasOnly = selected === t.id && multi.size <= 1 && !e.ctrlKey && !e.metaKey && !e.shiftKey
                  const slow = Date.now() - lastClick.current.t > 450 && lastClick.current.id === t.id
                  const col = (e.target as HTMLElement).closest('[data-col]')?.getAttribute('data-col') as SortKey | null
                  lastClick.current = { id: t.id, t: Date.now() }
                  if (wasOnly && slow && col && CELL_FIELD[col] && !['wma', 'wmv', 'asf'].includes(t.ext)) { setEditing({ id: t.id, key: col }); return }
                  onSelect(t.id, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey })
                }}
                draggable={!editing}
                onDragStart={(e) => { e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(dragIds(t.id))); e.dataTransfer.effectAllowed = 'copy' }}
                {...alDobleClic(() => { setEditing(null); onOpen(t.id) })}
                onContextMenu={(e) => { if (t.missing) return; e.preventDefault(); abrirMenuTema({ x: e.clientX, y: e.clientY, ids: dragIds(t.id), desde: 'tabla', de: e.currentTarget }) }}
              >
                {t.missing ? <div className="td" /> : <button type="button" className="pd-n" tabIndex={-1} title={T.escuchar(display(t).title)} aria-label={T.escuchar(display(t).title)} onClick={(e) => { e.stopPropagation(); onOpen(t.id) }} onDoubleClick={(e) => e.stopPropagation()}><span className="num">{v.index + 1}</span><Icon name="play" size={13} /></button>}
                {tapas && <div className="td td-tapa"><TapaFila t={t} /></div>}
                {cols.map((c) => {
                  const cf = CELL_FIELD[c.key]
                  const pend = cf && pending.has(`${t.id}:${cf[0]}`) ? pending.get(`${t.id}:${cf[0]}`) ?? '' : undefined
                  // en la tabla cómoda Artista y Título comparten columna: se edita el renglón que tocaste (tocar el artista editaba el título)
                  const ef = editing && editing.id === t.id ? (editing.key === c.key ? cf : c === TEMA && editing.key === 'artist' ? CELL_FIELD.artist : undefined) : undefined
                  if (ef) {
                    const cur = (pending.has(`${t.id}:${ef[0]}`) ? pending.get(`${t.id}:${ef[0]}`) ?? '' : undefined) ?? ((t[ef[1]] as string | null) ?? '')
                    const done = (v: string) => { setEditing(null); if (v.trim() !== cur.trim()) onEdit(t.id, ef[0], v.trim() || null) }
                    return (
                      <div key={c.key} className="td" data-col={c.key}>
                        <input className="cell-input" autoFocus defaultValue={cur} onClick={(e) => e.stopPropagation()}
                          onBlur={(e) => done(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key !== 'Enter' && e.key !== 'Escape') return
                            e.preventDefault() // el Esc sale de la celda y nada más: el tema sigue elegido
                            if (e.key === 'Enter') done((e.target as HTMLInputElement).value); else setEditing(null)
                            setTimeout(() => scrollRef.current?.focus({ preventScroll: true })) // las flechas siguen en la lista
                          }} />
                      </div>
                    )
                  }
                  return (
                    <div key={c.key} data-col={c.key} className={`td ${c.num ? 'num' : ''} ${pend !== undefined ? 'pend' : ''}`}>
                      {pend !== undefined ? pend || T.vacio : c.render ? c.render(t) : c.value(t)}
                    </div>
                  )
                })}
                {/* el menú del tema también con el clic izquierdo (el autor, 16/12: «con el botón izq no podés hacer tantas cosas aún») */}
                <div className="td td-mas">{!t.missing && <button type="button" className="fila-mas" title={T.masTip} aria-label={T.mas}
                  onClick={(e) => { e.stopPropagation(); menuDebajo(e.currentTarget, dragIds(t.id), 'tabla') }} onDoubleClick={(e) => e.stopPropagation()}>⋯</button>}</div>
              </div>
            )
          })}
        </div>
        {!rows.ids.length && rows.loading && <div className="center"><div className="spinner" /></div>}
        {!rows.ids.length && !rows.loading && (sinMusica ? <SinMusica /> : vacio ?? <EmptyState title={T.nadaT}>{T.nada}</EmptyState>)}
      </div>
    </div>
  )
}
