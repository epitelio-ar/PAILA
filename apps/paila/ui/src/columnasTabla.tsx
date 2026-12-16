// Las columnas de la tabla de temas: qué muestra cada una, cuáles se ven de fábrica y cuáles eligió cada uno (se acuerda en
// esta compu). Cuánto ancho le toca a cada una lo deciden columnasMedir.tsx y columnasReparto.ts.
import { Icon } from './icons'
import { useEffect, useRef, useState } from 'react'
import { generoPrincipal } from '@paila/shared/generos'
import type { Track } from '@paila/shared/types'
import { SORT_VALUES as V, type SortKey } from '@paila/shared/trackinfo'
import { bytes, display, duration, folder, format, sampleRate } from './format'
import { GRADE_HELP, hasFlag } from './problems'
import { Nota } from '@paila/diseno'
import { defaultColumns } from '@paila/shared/profile'
import { useProfile } from './profile'
import { camelotColor } from './camelot'
import { Sello } from './sellos'
import { bpmShown } from './tempo'
import { T } from './TrackTable.textos'
import { T as TG } from './grilla.textos'
import { celdaGrilla, conGrilla } from './grilla'
import { irAlArtista, irAlDisco } from './buscarEn'

/**
 * El disco o el artista de una fila, tocable: lleva a Tu música con solo ese disco (en el orden del disco) o ese artista (sus
 * discos por año, cada uno en orden). El autor, 15/12: «todavía no se puede ir al álbum apretando desde su columna». Con Ctrl o
 * Mayúscula el clic sigue eligiendo filas; tocar el resto de la celda elige la fila como siempre (y el segundo clic la edita).
 */
function IrA({ titulo, onIr, className, children }: { titulo: string; onIr: () => void; className?: string; children: React.ReactNode }) {
  return (
    <span role="button" tabIndex={-1} className={`ir-a${className ? ` ${className}` : ''}`} title={titulo}
      onClick={(e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.stopPropagation(); onIr() }}
      onDoubleClick={(e) => e.stopPropagation()}>{children}</span>
  )
}
const celdaArtista = (t: Track, className?: string) => {
  const d = display(t)
  return d.artist ? <IrA titulo={T.verArtista(d.artist)} onIr={() => irAlArtista(d.artist)} className={className}>{d.artist}</IrA> : null
}

/** Temas de Música que todavía no tienen la pasada precisa (BPM y tono en gris). */
const pending = (t: Track) => t.kind === 'musica' && !hasFlag(t, 'dj_precise')
/** Todavía no se analizó (ni nota ni veredicto): la celda dice que falta, en vez de quedar en blanco. */
const notYet = (t: Track) => !t.grade && !t.isLabel && !t.error && !t.missing
const Falta = ({ dj }: { dj?: boolean }) => <span className="muted sin-analizar" title={dj ? T.sinDj : T.sinAnalizar} aria-label={dj ? T.sinDj : T.sinAnalizar}><Icon name="activity" size={13} className="ic-inline" /></span>
const djTitle = (t: Track, what: 'bpm' | 'key') => {
  if (pending(t)) return T.estimado
  if (!hasFlag(t, 'dj_precise')) return ''
  if (what === 'bpm') return hasFlag(t, 'bpm_doubtful') ? T.bpmDudoso : hasFlag(t, 'bpm_ok') ? T.bpmOk : T.revisado
  return hasFlag(t, 'key_doubtful') ? T.keyDudoso : hasFlag(t, 'key_ok') ? T.bpmOk : T.revisado
}

export type { SortKey }
export interface Column {
  key: SortKey
  label: string
  width: string
  help?: string
  num?: boolean
  value: (t: Track) => string | number
  render?: (t: Track) => React.ReactNode
}

export const COLUMNS: Column[] = [
  {
    key: 'artist', label: T.artista, width: 'minmax(80px, 1.2fr)', value: V.artist,
    render: (t) => celdaArtista(t, display(t).fromName ? 'from-name' : undefined),
  },
  {
    key: 'title', label: T.titulo, width: 'minmax(110px, 1.8fr)', value: V.title,
    render: (t) => {
      const d = display(t)
      return <span className={d.fromName ? 'from-name' : ''} title={d.fromName ? T.sinTags : undefined}>{d.title}</span>
    },
  },
  {
    key: 'grade', label: T.nota, width: '66px', value: V.grade,
    help: T.notaHelp,
    render: (t) => (t.grade ? <Nota grade={t.grade} title={`${t.isLabel || ''}. ${GRADE_HELP[t.grade]}`} /> : notYet(t) ? <Falta /> : null),
  },
  {
    key: 'bpm', label: 'BPM', width: '74px', num: true, value: V.bpm,
    help: T.bpmHelp,
    render: (t) => t.bpm == null ? (t.kind === 'musica' && !t.error && !t.missing ? <Falta dj={!notYet(t)} /> : null) : <span className={hasFlag(t, 'bpm_doubtful') ? 'doubt' : pending(t) ? 'muted' : ''} title={bpmShown(t)!.title ?? djTitle(t, 'bpm')}>
      {hasFlag(t, 'bpm_doubtful') && <Icon name="alert" size={12} className="ic-inline" />}{bpmShown(t)!.text}{hasFlag(t, 'bpm_ok') && !hasFlag(t, 'bpm_doubtful') && <span className="ok-mark"> <Icon name="check" size={12} className="ic-inline" /></span>}
    </span>,
  },
  {
    // la grilla (las marcas de cada golpe): está en PAILA y viaja al exportar; «Falta» en los que «Grilla y cues» puede calcular
    key: 'grid', label: TG.grilla, width: '74px', value: V.grid, help: TG.queEs, render: celdaGrilla,
  },
  {
    key: 'camelot', label: T.tono, width: '70px', value: V.camelot,
    help: T.tonoHelp,
    render: (t) => !t.camelot ? (t.kind === 'musica' && !t.error && !t.missing ? <Falta dj={!notYet(t)} /> : null) : <span className={`tono ${hasFlag(t, 'key_doubtful') ? 'doubt' : pending(t) ? 'pend' : ''}`} title={[t.musicKey, djTitle(t, 'key')].filter(Boolean).join(' · ')}>
      {hasFlag(t, 'key_doubtful') && <Icon name="alert" size={12} className="ic-inline" />}<b className="camelot" style={{ background: camelotColor(t.camelot) ?? undefined }}>{t.camelot}</b>{hasFlag(t, 'key_ok') && <span className="ok-mark"> <Icon name="check" size={12} className="ic-inline" /></span>}
    </span>,
  },
  {
    key: 'energy', label: T.energia, width: '64px', num: true, value: V.energy,
    help: T.energiaHelp,
    render: (t) => t.energy != null && <span className="energia" title={T.energiaDe(t.energy)} aria-label={T.energiaDe(t.energy)}>{Array.from({ length: 10 }, (_, i) => <i key={i} className={i < t.energy! ? (i >= 7 ? 'on alta' : 'on') : ''} />)}</span>,
  },
  { key: 'album', label: T.album, width: 'minmax(70px, 1.6fr)', value: V.album, render: (t) => (t.album?.trim() ? <IrA titulo={T.verDisco(t.album)} onIr={() => irAlDisco(t.album!, t.albumArtist)}>{t.album}</IrA> : t.album) },
  { key: 'year', label: T.anio, width: '56px', num: true, value: V.year, render: (t) => t.year },
  { key: 'genre', label: T.genero, width: 'minmax(60px, .6fr)', value: V.genre, render: (t) => generoPrincipal(t.genre) }, // uno solo; todos, en la ficha
  {
    key: 'format', label: T.formato, width: '68px', value: V.format,
    help: T.formatoHelp,
    render: (t) => <span className={`fmt fmt-${format(t).toLowerCase()}`}>{format(t)}</span>,
  },
  {
    key: 'kbps', label: 'kbps', width: '92px', num: true, value: V.kbps,
    render: (t) => <>{t.kbps}{t.kbps != null && t.effKbps != null && t.effKbps < t.kbps * 0.85 && !['FLAC', 'WAV', 'AIFF', 'ALAC'].includes(format(t)) && <span className="kbps-real solo-actual" title={T.diceKbps(t.kbps, Math.round(t.effKbps))}> → ~{Math.round(t.effKbps)}</span>} <Sello t={t} /></>,
    help: T.kbpsHelp,
  },
  {
    key: 'sampleRate', label: T.muestreo, width: '104px', num: true, value: V.sampleRate, render: sampleRate,
    help: T.muestreoHelp,
  },
  { key: 'duration', label: T.duracion, width: '72px', num: true, value: V.duration, render: (t) => duration(t.duration) },
  { key: 'size', label: T.tamanio, width: '78px', num: true, value: V.size, render: (t) => bytes(t.size) },
  { key: 'folder', label: T.carpeta, width: 'minmax(90px, 1.3fr)', value: V.folder, render: (t) => <span className="muted">{folder(t)}</span> },
]

/** En la tabla cómoda, Artista y Título se unen en una sola columna de dos renglones. */
export const TEMA: Column = {
  key: 'title', label: T.tema, width: 'minmax(160px, 2.2fr)', value: V.title,
  render: (t) => {
    const d = display(t)
    return (
      <div className="tema" title={d.fromName ? T.sinTags : undefined}>
        <div className={`t1${d.fromName ? ' from-name' : ''}`}>{d.title}</div>
        <div className="t2" data-col="artist">{celdaArtista(t)}</div>
      </div>
    )
  },
}
export const temaUnido = (cols: Column[], compacta: boolean): Column[] => {
  const i = cols.findIndex((c) => c.key === 'artist' || c.key === 'title')
  if (compacta || i < 0) return cols
  const resto = cols.filter((c) => c.key !== 'artist' && c.key !== 'title')
  resto.splice(i, 0, TEMA)
  return resto
}

/** Columnas que se ven de entrada: las que más se usan para elegir qué escuchar, tocar o arreglar. El resto se activa desde "Columnas". */
export const BASE_COLS: SortKey[] = ['artist', 'title', 'grade', 'album', 'year', 'format', 'kbps']
/** Las que suman las herramientas para DJ y producción (el orden de la tabla es el de COLUMNS, no el de esta lista). */
export const DJ_COLS: SortKey[] = ['bpm', 'grid', 'camelot']

/** Las de fábrica para este perfil (con o sin las de DJ). */
export const columnasDeFabrica = (djTools: boolean) => new Set<SortKey>(defaultColumns(djTools, BASE_COLS, DJ_COLS))

/** Qué columnas se ven (se acuerda en esta compu). `setAll`: las de una vista guardada (null = las de fábrica del perfil). */
export function useColumns(): [Set<SortKey>, (k: SortKey) => void, (keys: SortKey[] | null) => void] {
  const { djTools } = useProfile()
  const fromProfile = () => columnasDeFabrica(djTools)
  const [shown, setShown] = useState<Set<SortKey>>(() => {
    try { const v = JSON.parse(localStorage.getItem('paila.cols') ?? 'null') as SortKey[] | null; if (v?.length) return new Set(conGrilla(v)) } catch { /* sin almacenamiento */ }
    return fromProfile()
  })
  // al prender o apagar las herramientas para DJ, las columnas vuelven a las de fábrica (lo elegido a mano se borra al guardarlas)
  const key = djTools
  const last = useRef<boolean>(key)
  useEffect(() => {
    if (last.current === key) return
    last.current = key
    let custom = false // si ya había elegido columnas a mano y la opción recién terminó de cargar, se respetan
    try { custom = localStorage.getItem('paila.cols') != null } catch { /* sin almacenamiento */ }
    if (!custom) setShown(fromProfile())
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (k: SortKey) => setShown((prev) => {
    const next = new Set(prev)
    if (next.has(k)) { if (next.size > 2) next.delete(k) } else next.add(k) // siempre queda alguna columna
    try { localStorage.setItem('paila.cols', JSON.stringify([...next])) } catch { /* sin almacenamiento */ }
    return next
  })
  const setAll = (keys: SortKey[] | null) => {
    const valid = (keys ?? []).filter((k) => COLUMNS.some((c) => c.key === k))
    try { if (valid.length >= 2) localStorage.setItem('paila.cols', JSON.stringify(valid)); else localStorage.removeItem('paila.cols') } catch { /* sin almacenamiento */ }
    setShown(valid.length >= 2 ? new Set(valid) : fromProfile())
  }
  return [shown, toggle, setAll]
}
