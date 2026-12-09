// Modo avanzado: inspector de un tema. Muestra todo lo que PAILA ve y decide de un tema (lo mismo que `npm run tema`): tags, calidad
// y por qué, BPM y tono, grilla, huellas, playlists, duplicados, historial y lo que propondría cada asistente. Solo mira.
// Rehecho el 06/12 (el autor, 04/12: "una chotada básica"): arriba el tema como se ve en la app (tapa, nota, formato, BPM) con
// Escuchar y Ver la ficha; abajo los bloques en dos columnas, abiertos los que importan y plegados los largos, con un resumen.
import { useCallback, useEffect, useState } from 'react'
import type { AdvInspectResult, InspectSection, TrackInspection } from '@paila/shared/types'
import { Aviso, Boton, Info, Cabecera, Nota, Pildora } from '@paila/diseno'
import { Icon } from './icons'
import { Tapa } from './Tapas'
import { duration, n } from './format'
import { toast } from './toast'
import { textos } from '@paila/shared/idioma'

const T = textos({
  sinDatos: { es: 'Sin datos.', en: 'No data.' },
  titulo: { es: 'Inspeccionar un tema', en: 'Inspect a track' },
  info: { es: 'Todo lo que PAILA sabe y decide de un tema, tal cual está guardado. Es lo mismo que muestra el comando «npm run tema». Solo mira: no cambia nada.', en: 'Everything PAILA knows and decides about a track, exactly as it is stored. It is the same as the «npm run tema» command shows. It only looks: it changes nothing.' },
  sub: { es: 'Qué leyó, qué midió, qué hizo con él y qué propondría.', en: 'What it read, what it measured, what it did with it and what it would suggest.' },
  ph: { es: 'Número, ruta o un pedazo del nombre', en: 'Number, path or part of the name' },
  inspeccionar: { es: 'Inspeccionar', en: 'Inspect' },
  usarElegido: { es: 'Usar el tema elegido', en: 'Use the selected track' },
  usarElegidoTip: { es: 'El tema que tenés elegido en la biblioteca', en: "The track you've selected in the library" },
  cual: { es: 'Hay varios parecidos: elegí uno.', en: 'There are several similar ones: pick one.' },
  sinTitulo: { es: 'Sin título', en: 'No title' },
  escuchar: { es: 'Escuchar', en: 'Play' },
  ficha: { es: 'Ver la ficha', en: 'Open track details' },
  enCarpeta: { es: 'Mostrar en la carpeta', en: 'Show in folder' },
  asist: { es: 'Qué propondría cada asistente', en: 'What each assistant would suggest' },
  asistInfo: { es: 'Arreglar nombres, nombres oficiales, volumen parejo… Miran toda la biblioteca para decidir (por ejemplo, cómo se escribe un artista en el resto de sus temas): en bibliotecas grandes tarda unos segundos. Mirar no cambia nada.', en: 'Fix names, official names, even volume… They look at the whole library to decide (for example, how an artist is written in the rest of their tracks): in big libraries it takes a few seconds. Looking changes nothing.' },
  calcular: { es: 'Calcularlo', en: 'Work it out' },
  datos: { es: (k: string) => `${k} ${k === '1' ? 'dato' : 'datos'}`, en: (k: string) => `${k} ${k === '1' ? 'field' : 'fields'}` },
  cosas: { es: (k: string) => `${k} en la lista`, en: (k: string) => `${k} listed` },
  copiado: { es: (que: string) => `Copiado: ${que}`, en: (que: string) => `Copied: ${que}` },
  noCopio: { es: 'No se pudo copiar', en: "Couldn't copy" },
  elTexto: { es: 'el texto del inspector', en: 'the inspector text' },
  losDatos: { es: 'los datos (JSON)', en: 'the data (JSON)' },
  copiarTexto: { es: 'Copiar como texto', en: 'Copy as text' },
  copiarJson: { es: 'Copiar como JSON', en: 'Copy as JSON' },
  reanalizar: { es: 'Reanalizar este tema', en: 'Re-analyze this track' },
  reanalizarTip: { es: 'Marca el análisis de este tema como vencido y PAILA lo hace de nuevo (calidad, BPM, tono y huellas). Sirve para ver si un cambio en el motor o en el archivo cambia el resultado. El archivo no se toca.', en: "Marks this track's analysis as out of date and PAILA does it again (quality, BPM, key and fingerprints). It's useful to see whether a change in the engine or in the file changes the result. The file isn't touched." },
})

/** Abiertos al entrar: lo que se mira casi siempre. El resto, plegado con su resumen. */
const ABIERTOS = new Set(['tags', 'calidad', 'bpm'])

function Bloque({ s }: { s: InspectSection }) {
  const filas = s.rows.filter((r) => r.value !== '—'), items = s.items ?? []
  const resumen = filas.length || items.length ? [filas.length > 0 && T.datos(n(filas.length)), items.length > 0 && T.cosas(n(items.length))].filter(Boolean).join(' · ') : s.empty ?? T.sinDatos
  return (
    <details className="insp-bloque" open={ABIERTOS.has(s.key)}>
      <summary><Icon name="chevron" size={12} className="insp-flecha" /><b>{s.title}</b>{s.help && <Info tip={s.help} />}<span className="muted small push-right">{resumen}</span></summary>
      {filas.length > 0 && <dl className="insp-filas">{filas.map((r) => <div key={r.label}><dt>{r.label}</dt><dd>{r.value}</dd></div>)}</dl>}
      {items.length > 0 && <ul className="insp-items">{items.map((i, k) => <li key={k}>{i}</li>)}</ul>}
      {!filas.length && !items.length && <span className="muted small">{s.empty ?? T.sinDatos}</span>}
    </details>
  )
}

/** Arriba de todo: el tema como se lo ve en la app, para saber de un vistazo de cuál se trata. */
function Cabeza({ d, onPlay, onOpen }: { d: TrackInspection; onPlay?: (id: number) => void; onOpen?: (id: number) => void }) {
  const r = d.resumen
  return (
    <div className="insp-tema">
      <Tapa id={d.id} name={r?.artist || r?.title || d.title} className="insp-tapa" />
      <div className="insp-tema-txt">
        <div className="insp-tema-titulo">{r?.title || r?.artist ? r?.title ?? T.sinTitulo : d.title}</div>
        <div className="muted">{[r?.artist, r?.album, r?.year].filter(Boolean).join(' · ')}</div>
        <div className="insp-chips">
          {r?.grade && <Nota grade={r.grade} title={r.says ?? undefined} />}
          {r && <Pildora>{r.format}</Pildora>}
          {r?.duration != null && <Pildora>{duration(r.duration)}</Pildora>}
          {r?.bpm != null && <Pildora tone="info">{n(Math.round(r.bpm * 10) / 10)} BPM{r.camelot ? ` · ${r.camelot}` : ''}</Pildora>}
          {r && <span className="muted small">{r.kind} · #{d.id}</span>}
        </div>
        <div className="muted small insp-ruta" title={d.abs ?? d.rel}>{d.abs ?? d.rel}</div>
        <div className="row insp-acciones">
          {onPlay && <Boton size="sm" onClick={() => onPlay(d.id)}><Icon name="play" size={13} /> {T.escuchar}</Boton>}
          {onOpen && <Boton size="sm" variant="ghost" onClick={() => onOpen(d.id)}>{T.ficha}</Boton>}
          <Boton size="sm" variant="ghost" onClick={() => void window.paila.reveal(d.id)}><Icon name="folder" size={13} /> {T.enCarpeta}</Boton>
        </div>
      </div>
    </div>
  )
}

/** `elegido`: el tema que está elegido en la biblioteca (se inspecciona solo al abrir). */
export default function Inspector({ elegido, onPlay, onOpen }: { elegido: number | null; onPlay?: (id: number) => void; onOpen?: (id: number) => void }) {
  const [q, setQ] = useState(elegido != null ? String(elegido) : '')
  const [asist, setAsist] = useState(false)
  const [res, setRes] = useState<AdvInspectResult | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const ver = useCallback(async (ref: string, conAsistentes = false) => {
    if (!ref.trim()) return
    setOcupado(true)
    try { setRes(await window.paila.advInspect(ref, conAsistentes)); setAsist(conAsistentes) } catch (e) { toast((e as Error).message, 'error') } finally { setOcupado(false) }
  }, [])
  useEffect(() => { if (elegido != null) { setQ(String(elegido)); void ver(String(elegido)) } }, [elegido]) // eslint-disable-line react-hooks/exhaustive-deps

  const data: TrackInspection | null = res?.ok ? res.data : null
  const copiar = async (texto: string, que: string) => { try { await navigator.clipboard.writeText(texto); toast(T.copiado(que), 'ok') } catch { toast(T.noCopio, 'error') } }
  const reanalizar = async () => { if (data) toast(await window.paila.advReanalyze(data.id), 'ok') }
  const elegir = (id: number) => { setQ(String(id)); void ver(String(id)) }
  const secciones = data?.sections.filter((s) => !s.key.startsWith('asist-')) ?? []
  const asistentes = data?.sections.filter((s) => s.key.startsWith('asist-')) ?? []

  return (
    <div className="page">
      <Cabecera nivel={2} titulo={T.titulo} info={T.info} sub={T.sub} />
      <form className="row" onSubmit={(e) => { e.preventDefault(); void ver(q) }}>
        <input className="insp-campo" autoFocus placeholder={T.ph} value={q} onChange={(e) => setQ(e.target.value)} />
        <Boton type="submit" loading={ocupado}>{T.inspeccionar}</Boton>
        {elegido != null && data?.id !== elegido && <Boton variant="ghost" onClick={() => elegir(elegido)} title={T.usarElegidoTip}>{T.usarElegido}</Boton>}
      </form>

      {res && !res.ok && (
        <Aviso tone="atencion">
          {res.mensaje}{res.choices.length > 0 && <> {T.cual}</>}
          {res.choices.length > 0 && <ul className="insp-elegir">{res.choices.map((c) => <li key={c.id}><button className="link" onClick={() => elegir(c.id)}>{c.rel.split('/').pop()}</button> <span className="muted small">{c.rel}</span></li>)}</ul>}
        </Aviso>
      )}
      {data && (<>
        <Cabeza d={data} onPlay={onPlay} onOpen={onOpen} />
        <div className="insp-grilla">{secciones.map((s) => <Bloque key={s.key} s={s} />)}</div>
        <div className="insp-bloque insp-asist">
          <div className="row"><b>{T.asist}</b><Info tip={T.asistInfo} />{!asist && <Boton size="sm" variant="ghost" loading={ocupado} onClick={() => void ver(String(data.id), true)}>{T.calcular}</Boton>}</div>
          {asist && <div className="insp-grilla">{asistentes.map((s) => <Bloque key={s.key} s={s} />)}</div>}
        </div>
        <div className="row insp-pie">
          <Boton variant="ghost" size="sm" onClick={() => res?.ok && copiar(res.texto, T.elTexto)}><Icon name="copy" size={13} /> {T.copiarTexto}</Boton>
          <Boton variant="ghost" size="sm" onClick={() => copiar(JSON.stringify(data, null, 1), T.losDatos)}>{T.copiarJson}</Boton>
          <Boton variant="ghost" size="sm" onClick={reanalizar} title={T.reanalizarTip}>{T.reanalizar}</Boton>
        </div>
      </>)}
    </div>
  )
}
