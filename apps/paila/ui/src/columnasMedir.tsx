// Mide en la ventana cuánto necesita cada columna de la tabla de temas (con la letra, el estilo, la densidad y el idioma de
// ahora) y reparte el ancho con columnasReparto.ts. Para medir dibuja, invisible, el encabezado de cada columna y su contenido
// más ancho (temas de muestra: «≈169,9 ✓», «10A ✓», «AIFF», «1411 SIN PÉRDIDA»…); Artista, Título y Álbum piden unos
// caracteres y se llevan lo que sobra. Así, a 1093 px entran todas las de fábrica sin desplazarse de costado.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { Track } from '@paila/shared/types'
import type { SortKey } from '@paila/shared/trackinfo'
import { Icon } from './icons'
import { TEMA, type Column } from './columnasTabla'
import { CARACTERES_APRETADO, CARACTERES_MIN, CRECE, PRIORIDAD, PRIORIDAD_A_MANO, PRIORIDAD_CLAVE, repartir, type Reparto } from './columnasReparto'
import { T } from './TrackTable.textos'

const BASE: Track = {
  id: -1, rootId: 0, rel: 'muestra.mp3', kind: 'musica', ext: 'mp3', codec: null, sampleRate: null, bits: null, channels: 2, kbps: null,
  duration: 300, artist: null, albumArtist: null, title: null, album: null, track: null, year: null, genre: null, size: 0, mtime: 0,
  error: null, grade: null, isLabel: null, flags: null, effKbps: null, cutoff: null, lufs: null, bpm: null, musicKey: null,
  camelot: null, energy: null, missing: null, tempo: null, grid: null,
}
const ok = 'dj_precise,bpm_ok,key_ok'
/**
 * El lugar para las columnas, en px enteros que entran: el ancho de lo de adentro del cuerpo, que ya descuenta la barra de
 * desplazamiento. `clientWidth` redondea: con Windows al 125 % la barra mide 10,4 px y, por menos de medio píxel de más,
 * aparecía la barra de costado.
 */
export const lugarDe = (b: Pick<HTMLElement, 'clientWidth' | 'firstElementChild'>) => Math.floor(b.firstElementChild?.getBoundingClientRect().width ?? b.clientWidth)

/** Lo más ancho que puede mostrar cada columna de ancho justo (en el idioma y la letra de ahora). */
const MUESTRAS: Partial<Record<SortKey, Partial<Track>[]>> = {
  grade: [{ grade: 'A+' }, { grade: 'F' }],
  bpm: [{ bpm: 169.9, flags: ok }, { bpm: 128, tempo: '112,121,116', flags: ok }, { bpm: 169.9, flags: 'dj_precise,bpm_doubtful' }],
  grid: [{ grid: 'v' }, { grid: 'r' }],
  camelot: [{ camelot: '10A', flags: ok }, { camelot: '12B', flags: 'dj_precise,key_doubtful' }],
  energy: [{ energy: 10 }],
  year: [{ year: '2019' }],
  format: [{ ext: 'aiff' }, { ext: 'flac' }, { ext: 'mp3', kbps: 320 }, { ext: 'opus', kbps: 160 }, { ext: 'webm', kbps: 128 }, { ext: 'm4a', codec: 'alac' }],
  kbps: [
    { ext: 'aiff', kbps: 1411, grade: 'A' }, { ext: 'mp3', kbps: 320, effKbps: 128, grade: 'F' }, { ext: 'flac', kbps: 1411, flags: 'fake_lossless' },
    { ext: 'flac', kbps: 1411, flags: 'cut20_mp3like' }, { ext: 'flac', kbps: 1411, flags: 'as_recorded' }, { ext: 'flac', kbps: 4608, flags: 'fake_hires' },
  ],
  sampleRate: [{ sampleRate: 192000, bits: 24 }, { sampleRate: 44100, bits: 16 }],
  duration: [{ duration: 5999 }],
  size: [{ size: 999.9e6 }],
}
/** El texto con el que se mide cuánto ocupan los caracteres mínimos de las columnas de texto. */
// idioma-ok (muestra invisible, solo para medir)
const TEXTO = 'Orienta Voice Sessions, Bonita Applebum'

const celda = (c: Column, t: Track) => (c.render ? c.render(t) : c.value(t))

/** Lo que se dibuja invisible para medir: encabezados, la flechita del orden, el aviso de ocultas y las muestras. */
function Medidas({ cols }: { cols: Column[] }) {
  return (
    <>
      <span className="th arrow-m" data-m="arrow"><span className="arrow"><Icon name="up" size={12} /></span></span>
      <span className="th cols-aviso" data-m="aviso">{T.ocultas(9)}</span>
      {cols.map((c) => c === TEMA ? (
        <span key={c.key} className="th th-dual" data-m={`h:${c.key}`}><button>{T.tema}</button><button>{T.artista}</button></span>
      ) : <span key={c.key} className={`th ${c.num ? 'num' : ''}`} data-m={`h:${c.key}`}>{c.label}{c.help && <span className="info">ⓘ</span>}</span>)}
      {cols.map((c) => CRECE[c.key] != null || c === TEMA ? (
        <div key={c.key} className="td" data-m={`f:${c.key}`}>{c === TEMA ? <div className="tema"><div className="t1">{TEXTO.slice(0, CARACTERES_MIN.title)}</div></div> : TEXTO.slice(0, CARACTERES_MIN[c.key] ?? 10)}</div>
      ) : (MUESTRAS[c.key] ?? [{}]).map((m, i) => (
        <div key={`${c.key}${i}`} className={`td m-largo ${c.num ? 'num' : ''}`} data-m={`c:${c.key}`}>{celda(c, { ...BASE, ...m })}</div>
      )))}
    </>
  )
}

interface Opciones {
  /** El cuerpo de la tabla: su ancho sin la barra de desplazamiento es el lugar que hay. */
  cuerpo: RefObject<HTMLDivElement | null>
  tapaW: number
  ordenadaPor: SortKey
  /** Las columnas de fábrica (las demás las agregó la persona: pasan adelante al esconder). */
  deFabrica: Set<SortKey>
  /** Las columnas clave del modo (cabina o no): se esconden al final. */
  claves: readonly string[]
  /** Lo que cambia la letra o los textos: estilo, cabina, densidad, idioma. */
  clave: string
}

interface Medido { cab: Map<string, number>; cont: Map<string, { min: number; corto: number }>; arrow: number; aviso: number }

export interface Ancho {
  /** El molde de columnas del encabezado y las filas (null hasta medir: se usa el de siempre). */
  molde: string | null
  reparto: Reparto | null
  /** El dibujo invisible para medir: va adentro de `.table`. */
  medir: React.ReactNode
}

export function useAnchoColumnas(cols: Column[], o: Opciones): Ancho {
  const caja = useRef<HTMLDivElement>(null)
  const [lugar, setLugar] = useState(0)
  const [mins, setMins] = useState<Medido | null>(null)
  const [fuentes, setFuentes] = useState(0)
  const claveCols = cols.map((c) => c.key + (c === TEMA ? '*' : '')).join(',')

  const medir = useCallback(() => {
    const el = caja.current
    if (!el) return
    const w = (n: Element) => Math.ceil(n.getBoundingClientRect().width)
    const cab = new Map<string, number>(), cont = new Map<string, { min: number; corto: number }>()
    let arrow = 16, aviso = 80
    for (const n of el.querySelectorAll('[data-m]')) {
      const [tipo, key] = n.getAttribute('data-m')!.split(':')
      if (tipo === 'arrow') arrow = w(n.querySelector('.arrow')!) + 4
      else if (tipo === 'aviso') aviso = w(n)
      else if (tipo === 'h') cab.set(key, w(n))
      else {
        // el sello de calidad, largo y corto: se miden los dos, cambiando cuál se ve
        const largo = w(n); let corto = largo
        // (con clases propias: la tabla de afuera puede tener puesto .sellos-cortos)
        if (n.querySelector('.sello')) { n.classList.replace('m-largo', 'm-corto'); corto = w(n); n.classList.replace('m-corto', 'm-largo') }
        const p = cont.get(key) ?? { min: 0, corto: 0 }
        cont.set(key, { min: Math.max(p.min, largo), corto: Math.max(p.corto, corto) })
      }
    }
    setMins({ cab, cont, arrow, aviso })
    if (o.cuerpo.current) setLugar(lugarDe(o.cuerpo.current))
  }, [o.cuerpo])

  useLayoutEffect(medir, [medir, claveCols, o.clave])
  // las letras (Anton) pueden llegar después del primer dibujo: se vuelve a medir
  // (se piden recién cuando algo las usa: `ready` puede resolverse antes; `loadingdone` avisa cada tanda que llega)
  useEffect(() => {
    let vivo = true
    const otra = () => { if (vivo) setFuentes((f) => f + 1) }
    void document.fonts?.ready.then(otra)
    document.fonts?.addEventListener('loadingdone', otra)
    return () => { vivo = false; document.fonts?.removeEventListener('loadingdone', otra) }
  }, [o.clave])
  useLayoutEffect(() => { if (fuentes) medir() }, [fuentes, medir])
  // el lugar: el ancho del cuerpo sin la barra de desplazamiento (cambia con la ventana, la ficha del costado o la barra)
  useEffect(() => {
    const b = o.cuerpo.current
    if (!b) return
    const ro = new ResizeObserver(() => setLugar(lugarDe(b)))
    ro.observe(b)
    return () => ro.disconnect()
  }, [o.cuerpo])

  const reparto = useMemo(() => {
    if (!mins || !lugar) return null
    const specs = cols.map((c) => {
      const flecha = c.key === o.ordenadaPor || (c === TEMA && o.ordenadaPor === 'artist') ? mins.arrow : 0
      const cab = (mins.cab.get(c.key) ?? 0) + flecha
      const medido = mins.cont.get(c.key) ?? { min: 0, corto: 0 }
      const k = c === TEMA ? 'title' : c.key, min = Math.max(cab, medido.min)
      const apretado = CARACTERES_APRETADO[k] && CARACTERES_MIN[k] ? Math.max(cab, Math.round((medido.min * CARACTERES_APRETADO[k]) / CARACTERES_MIN[k])) : undefined
      const base = o.deFabrica.has(c.key) ? PRIORIDAD[c.key] ?? 50 : Math.max(PRIORIDAD_A_MANO, PRIORIDAD[c.key] ?? 0)
      return {
        key: c.key, min, minCorto: medido.corto < medido.min ? Math.max(cab, medido.corto) : undefined, minApretado: apretado != null && apretado < min ? apretado : undefined,
        crece: CRECE[c.key] ?? 0, prioridad: o.claves.includes(c.key) ? Math.max(base, PRIORIDAD_CLAVE) : base,
      }
    })
    return repartir(specs, lugar, o.tapaW + 30, mins.aviso - 30)
  }, [mins, lugar, cols, o.ordenadaPor, o.deFabrica, o.tapaW, o.claves])

  const molde = reparto ? cols.filter((c) => reparto.anchos.has(c.key)).map((c) => `${reparto.anchos.get(c.key)}px`).join(' ') : null
  return { molde, reparto, medir: <div className="medir-cols" ref={caja} aria-hidden><Medidas cols={cols} /></div> }
}
