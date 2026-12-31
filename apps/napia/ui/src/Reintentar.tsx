// Ventana «Buscar de otra forma» (14/12, el autor: «"buscar de otra forma" no ofrece formas de buscarlo»): para cada tema que no se
// consiguió, formas concretas (core/sockseek/formas-de-buscar.ts, sin red): la búsqueda ya armada en un campo para cambiarla y
// «Buscar así»; 2 o 3 búsquedas de un clic (sin paréntesis ni feat., solo el primer artista, sin tildes, palabras clave; y la
// versión original si era un remix, core/sockseek/reintento.ts); «Ver lo que apareció» (la carpeta «descartados», para elegir uno
// a mano) si llegó algo trucho u otra versión; y «Buscar el disco entero» si se sabe el disco (lleva a Buscar). Lo elegido entra a
// la tanda como un reintento de esa lista: va a la misma carpeta y, si NAPIA no estaba bajando, arranca.
import { useEffect, useState } from 'react'
import { Boton, Info, Pildora, Ventana, Cargando } from '@paila/diseno'
import type { Busqueda, EntradaHistorial, FormasDeBuscar, TandaEstado, TrackProgress, Variante } from '@paila/shared/napia'
import { deLoEscrito, rondaDe } from '@paila/shared/napia'
import { textos } from '@paila/shared/idioma'
import { eraNoMusica } from '@paila/shared/napia-en-curso'
import { TIP, n } from './textos'
import { TC, sinMejorDe } from './Calidad'
import { falsa } from './grupos'

const T = textos({
  titulo: { es: 'Buscar de otra forma', en: 'Search another way' },
  intro: {
    es: (l: string) => `En Soulseek los archivos casi nunca se llaman como en Spotify. Para cada tema de «${l}» que no llegó: tocá una búsqueda propuesta o escribí la tuya. Lo que se baje va a la misma carpeta de la lista.`,
    en: (l: string) => `On Soulseek files are almost never named like on Spotify. For each track of “${l}” that didn't arrive: click a suggested search or type your own. What gets downloaded goes to the same folder as the list.`,
  },
  armando: { es: 'Armando las búsquedas…', en: 'Putting the searches together…' },
  noSePudo: { es: 'No se pudo', en: "Couldn't get it" },
  noSeEncontro: { es: 'Nadie lo tenía', en: 'Nobody had it' },
  comoBuscar: { es: (t: string) => `Cómo buscar ${t}`, en: (t: string) => `How to search for ${t}` },
  buscarAsi: { es: 'Buscar así', en: 'Search like this' },
  buscarAsiTip: { es: 'Busca exactamente lo que dice el campo. Con «Artista - Tema» separa las dos cosas; sin guion, busca esas palabras.', en: 'Searches exactly what the box says. With “Artist - Track” it separates both; without a dash, it searches those words.' },
  oProba: { es: 'O probá:', en: 'Or try:' },
  original: { es: 'La versión original', en: 'The original version' },
  verAparecio: { es: 'Ver lo que apareció', en: 'See what showed up' },
  verAparecioTip: { es: 'Abre la carpeta «descartados» de la lista: lo que llegó trucho, no mejor que el tuyo u otra versión. Si alguno te sirve, pasalo a tu música a mano.', en: 'Opens the list’s “descartados” folder: what arrived bogus, no better than yours or another version. If one works for you, move it to your music by hand.' },
  disco: { es: 'Buscar el disco entero', en: 'Search the whole album' },
  discoTip: { es: (d: string) => `Te lleva a Buscar con «${d}»: ahí podés sumar el disco entero.`, en: (d: string) => `Takes you to Search with “${d}”: there you can add the whole album.` },
  sumado: { es: 'En la tanda', en: 'In the batch' },
  todos: { es: (c: string) => `Buscar los ${c} como dice cada campo`, en: (c: string) => `Search all ${c} as each box says` },
  cerrar: { es: 'Cerrar', en: 'Close' },
  bajandoAhora: { es: 'NAPIA está bajando: se busca cuando termine lo que está en la tanda.', en: "NAPIA is downloading: it's searched for when what's in the batch finishes." },
})

/** Una lista y lo que le faltó (del final de una bajada o del historial); `album`, si se sabe; `carpeta`, la de la lista. */
export interface ParaReintentar { nombre: string; /** De qué bajada son (napia-tanda.ts, `raizDe`). */ de?: string; carpeta?: string | null; faltan: (EntradaHistorial['faltan'][number] & { album?: string | null })[] }

interface Props {
  para: ParaReintentar
  running: boolean
  onClose: () => void
  onListo: (t: TandaEstado) => void
  /** «Buscar el disco entero»: lleva a Buscar con ese texto. */
  onDisco: (texto: string) => void
}

/** Cómo se lleva un tema de la lista que baja a esta ventana: por qué no llegó. */
export const faltaDe = (t: TrackProgress): Pick<ParaReintentar['faltan'][number], 'estado' | 'detalle' | 'motivo'> => t.calidad?.estado === 'sinMejor'
  ? { estado: 'sinMejor', detalle: sinMejorDe(t.calidad) }
  : falsa(t) ? { estado: 'soloFalsa', detalle: t.calidad?.motivo === 'noEsMusica' ? TC.soloNoMusicaSub : t.calidad?.motivo === 'otraVersion' ? TC.soloOtraSub(t.calidad.otra ?? '') : TC.soloFalsaSub, ...(t.calidad?.motivo ? { motivo: t.calidad.motivo } : {}) } : { estado: t.state as 'noEncontrado' | 'fallo', detalle: t.detail }

/** El pedido de un tema con otra búsqueda: lleva el tema como se pidió, para que no cuente como otro (napia-cuantos.ts). */
export const conOtraBusqueda = (f: ParaReintentar['faltan'][number], b: Busqueda) => ({ artist: b.artist, title: b.title, album: null, duration: null, origen: f.origen ?? { artist: f.artist, title: f.title }, ...(f.renglones ? { renglones: f.renglones } : {}) })

const nombreDe = (t: { artist: string; title: string }) => (t.artist ? `${t.artist} - ${t.title}` : t.title)

export default function Reintentar({ para, running, onClose, onListo, onDisco }: Props) {
  const [formas, setFormas] = useState<FormasDeBuscar[] | null>(null)
  const [originales, setOriginales] = useState<(Variante | null)[]>([])
  const [campos, setCampos] = useState<string[]>([])
  const [sumados, setSumados] = useState<Set<number>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => {
    const temas = para.faltan.map((t) => ({ artist: t.artist, title: t.title, estado: t.estado, detalle: t.detalle, album: t.album ?? null }))
    void window.napia.formasDeBuscar(temas).then((f) => { setFormas(f); setCampos(f.map((x) => x.armada)) })
    void window.napia.variantes(temas.map((t) => ({ artist: t.artist, title: t.title }))).then((v) => setOriginales(v.map((o) => o.find((x) => x.tipo === 'original') ?? null)))
  }, [para])

  const sumar = async (bs: { i: number; b: Busqueda & { ronda?: number } }[]) => {
    if (!bs.length) return
    setOcupado(true); setError(null)
    try {
      // de a una lista por ronda: cada ronda va con sus opciones de sockseek (rondaDe: palabras sueltas, sin pedir el título entero)
      const porRonda = new Map<number | undefined, typeof bs>()
      for (const x of bs) { const f = formas?.[x.i], r = rondaDe(x.b, f ? { texto: f.armada, ronda: f.armadaRonda } : undefined); porRonda.set(r, [...(porRonda.get(r) ?? []), x]) }
      let t: TandaEstado | null = null
      for (const [ronda, grupo] of porRonda) {
        const tracks = grupo.map(({ i, b }) => conOtraBusqueda(para.faltan[i], b))
        // idioma-ok (dato que va al proceso principal, no se muestra así)
        t = await window.napia.sumarATanda({ name: para.nombre, source: 'Otra búsqueda', tracks, skipped: [], ...(para.de ? { de: para.de } : {}) }, true, ronda)
      }
      if (!running) { await window.napia.start(); t = await window.napia.tanda() }
      setSumados((s) => new Set([...s, ...bs.map((x) => x.i)]))
      if (t && sumados.size + bs.length >= para.faltan.length) onListo(t)
    } catch (e) { setError((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')) }
    setOcupado(false)
  }
  const pendientes = para.faltan.map((_, i) => i).filter((i) => !sumados.has(i) && campos[i]?.trim())
  const descartados = para.carpeta ? `${para.carpeta.replace(/[\\/]+$/, '')}/descartados` : null

  return (
    <Ventana onClose={onClose} busy={ocupado} className="reintentar">
      <h2>{T.titulo}<Info tip={TIP.reintento} /></h2>
      <p className="muted">{T.intro(para.nombre)}</p>
      {!formas ? <Cargando>{T.armando}</Cargando> : (
        <div className="reintentar-filas">
          {para.faltan.map((t, i) => {
            const f = formas[i], orig = originales[i], hecho = sumados.has(i)
            return (
              <div key={i} className={`reintentar-fila${hecho ? ' hecha' : ''}`}>
                <div className="row">
                  <span className="ellipsis"><b>{nombreDe(t)}</b></span>
                  <Pildora tone={(t.estado === 'fallo' || t.estado === 'soloFalsa') && t.motivo !== 'otraVersion' ? 'error' : 'atencion'} title={t.detalle ?? undefined}>{t.estado === 'sinMejor' ? TC.sinMejor : t.estado === 'soloFalsa' ? (t.motivo === 'otraVersion' ? TC.otraVersion : t.motivo === 'noEsMusica' || eraNoMusica(t.detalle) ? TC.noEsMusica : TC.soloFalsa) : t.estado === 'fallo' ? T.noSePudo : T.noSeEncontro}</Pildora>
                  {hecho && <Pildora tone="ok">{T.sumado}</Pildora>}
                </div>
                {!hecho && f && <>
                  <div className="row reintentar-campo">
                    <input type="text" aria-label={T.comoBuscar(nombreDe(t))} value={campos[i] ?? ''} disabled={ocupado}
                      onChange={(x) => { const v = x.target.value; setCampos((c) => c.map((y, j) => (j === i ? v : y))) }}
                      onKeyDown={(x) => { if (x.key === 'Enter' && campos[i]?.trim()) void sumar([{ i, b: deLoEscrito(campos[i]) }]) }} />
                    <Boton size="sm" disabled={ocupado || !campos[i]?.trim()} title={T.buscarAsiTip} onClick={() => void sumar([{ i, b: deLoEscrito(campos[i]) }])}>{T.buscarAsi}</Boton>
                  </div>
                  <div className="row reintentar-sugerencias small">
                    {(f.sugerencias.length > 0 || orig) && <span className="muted">{T.oProba}</span>}
                    {f.sugerencias.map((s) => <Boton key={s.ronda} size="sm" variant="ghost" disabled={ocupado} title={nombreDe(s)} onClick={() => void sumar([{ i, b: s }])}>{s.etiqueta}: «{nombreDe(s)}»</Boton>)}
                    {orig && <Boton size="sm" variant="ghost" disabled={ocupado} title={orig.cambios.join(' · ')} onClick={() => void sumar([{ i, b: orig }])}>{T.original}</Boton>}
                    {f.verLoQueAparecio && descartados && <Boton size="sm" variant="ghost" title={T.verAparecioTip} onClick={() => window.napia.openFolder(descartados)}>{T.verAparecio}</Boton>}
                    {f.discoEntero && <Boton size="sm" variant="ghost" title={T.discoTip(nombreDe(f.discoEntero))} onClick={() => onDisco(`${f.discoEntero!.artist} ${f.discoEntero!.title}`)}>{T.disco}</Boton>}
                  </div>
                </>}
              </div>
            )
          })}
        </div>
      )}
      {error && <p className="warn-inline">{error}</p>}
      <div className="row" style={{ marginTop: 'var(--sp-4)' }}>
        {pendientes.length > 1 && <Boton disabled={!formas || ocupado} onClick={() => void sumar(pendientes.map((i) => ({ i, b: deLoEscrito(campos[i]) })))}>{T.todos(n(pendientes.length))}</Boton>}
        <Boton variant="ghost" onClick={onClose} disabled={ocupado}>{T.cerrar}</Boton>
        {running && <span className="muted small">{T.bajandoAhora}</span>}
      </div>
    </Ventana>
  )
}
