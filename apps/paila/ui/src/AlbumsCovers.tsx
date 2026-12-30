// Pestaña "Tapas": busca una tapa en buena resolución para cada disco y muestra la de hoy al lado de la nueva para elegir.
// Lo tildado va a Cambios pendientes (la tapa dentro de cada tema y el cover.jpg de la carpeta); de ahí se aplica y se deshace.
// «Ya está para aplicar» es solo lo que la barra de arriba aplica: una tapa que sumó «Ordenar todo» sola sigue acá para elegirla.
import { tapaGrande } from './thumbs'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { CoverProposal, ModoTapa, Visto } from '@paila/shared/types'
import { JobPanel, useJob } from './jobs'
import { bytes, n } from './format'
import { toast } from './toast'
import { Boton, Info, Rico } from '@paila/diseno'
import { cant, textos } from '@paila/shared/idioma'

const clean = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')
const T = textos({
  res: { es: 'La resolución es el tamaño de la imagen en puntos (píxeles). Una tapa de 1000×1000 o más se ve nítida en una pantalla grande o en un equipo con pantalla; una de 300×300 se ve borrosa. PAILA nunca cambia una tapa por otra más chica.', en: 'Resolution is the size of the image in dots (pixels). A cover of 1000×1000 or more looks sharp on a big screen or on gear with a display; a 300×300 one looks blurry. PAILA never swaps a cover for a smaller one.' },
  win: { es: 'El Reproductor de Windows Media dejaba en cada carpeta un Folder.jpg oculto con la tapa en 200×200. El Explorador de Windows y algunos reproductores lo usan primero: se cambia por la tapa buena (el de antes queda guardado y se puede deshacer).', en: 'Windows Media Player used to leave a hidden Folder.jpg in every folder with the cover at 200×200. Windows Explorer and some players use it first: it gets replaced with the good cover (the old one is kept and you can undo).' },
  folder: { es: 'Muchos reproductores, televisores y servidores caseros (Plex, Jellyfin, Navidrome, foobar2000, Kodi) buscan la tapa en un archivo cover.jpg dentro de la carpeta del disco.', en: "Many players, TVs and home servers (Plex, Jellyfin, Navidrome, foobar2000, Kodi) look for the cover in a cover.jpg file inside the album's folder." },
  intro: {
    es: 'Una tapa en buena resolución para cada disco {res}: de **Cover Art Archive** (la base abierta de tapas de MusicBrainz: la de la edición exacta, si se encontró en Discos completos). Deezer e iTunes no dejan poner sus tapas en tus temas, así que de ahí no se toman. Va dentro de cada tema y también como **cover.jpg** en la carpeta del disco {carpeta}. Solo se envía el artista y el nombre del disco. Nada se escribe hasta que apretás Aplicar. Lo encontrado queda guardado: salís y volvés, y sigue acá.',
    en: 'A good-resolution cover for each album {res}: from **Cover Art Archive** (MusicBrainz\'s open cover database: the exact edition\'s cover, if it was found in Complete albums). Deezer and iTunes don\'t allow putting their covers in your tracks, so none are taken from there. It goes inside each track and also as **cover.jpg** in the album\'s folder {carpeta}. Only the artist and the album name are sent. Nothing is written until you press Apply. What it finds is kept: you leave and come back, and it is still here.',
  },
  cancelar: { es: 'Cancelar', en: 'Cancel' },
  unidad: { es: 'discos', en: 'albums' },
  buscando: { es: 'Buscando…', en: 'Searching…' },
  buscarDeNuevo: { es: 'Buscar de nuevo', en: 'Search again' },
  buscar: { es: 'Buscar tapas', en: 'Look for covers' },
  proponer: {
    es: (c: number, t: number) => `Sumar ${c === 1 ? 'la tapa' : `las ${n(c)} tapas`}${t ? ` (${cant(t, 'tema', 'temas')})` : ''} a lo que vas a aplicar`,
    en: (c: number, t: number) => `Add ${c === 1 ? 'the cover' : `the ${n(c)} covers`}${t ? ` (${cant(t, 'track', 'tracks')})` : ''} to what you are going to apply`,
  },
  puesta: { es: 'Ya se puso', en: 'Already put in' },
  dejar: { es: 'Dejar como está', en: 'Leave as is' },
  dejarTip: { es: 'Este disco se queda con la tapa que tiene: no vuelve a aparecer ni a contar.', en: "This album keeps the cover it has: it won't show up or count again." },
  mostrarTodos: { es: (c: string) => ` Mostrar también los discos que no cambian (${c})`, en: (c: string) => ` Also show the albums that don't change (${c})` },
  ninguno: { es: (hay: boolean): string => (hay ? 'Encontró tapas, pero ninguna mejora la que ya tienen: no hay nada para aplicar.' : 'Ningún disco necesita una tapa nueva.'), en: (hay: boolean): string => (hay ? 'It found covers, but none beats the one they already have: nothing to apply.' : 'No album needs a new cover.') },
  quedaron: { es: (t: string, f: string) => `Quedaron para aplicar: la tapa de ${t} ${t === '1' ? 'tema' : 'temas'} y ${f} cover.jpg. Se ponen cuando apretás Aplicar (después de mover, si hay algo para mover); se puede deshacer desde el Historial.`, en: (t: string, f: string) => `Ready to apply: the cover of ${t} ${t === '1' ? 'track' : 'tracks'} and ${f} cover.jpg ${f === '1' ? 'file' : 'files'}. They go in when you press Apply (after moving, if anything moves); you can undo from History.` },
  tapaNueva: { es: 'Tapa nueva', en: 'New cover' },
  tapaHoy: { es: 'Tapa de hoy', en: "Today's cover" },
  enTemas: { es: (e: number, t: number) => `En ${e} de ${t} tema${t > 1 ? 's' : ''}`, en: (e: number, t: number) => `In ${e} of ${t} track${t > 1 ? 's' : ''}` },
  masCarpeta: { es: (c: number) => (c > 1 ? ` + cover.jpg en ${c} carpetas` : ' + cover.jpg'), en: (c: number) => (c > 1 ? ` + cover.jpg in ${c} folders` : ' + cover.jpg') },
  soloCarpeta: { es: (c: number) => `Los temas no se tocan: solo cover.jpg en ${c > 1 ? `${c} carpetas` : 'la carpeta'}`, en: (c: number) => `The tracks are not touched: only cover.jpg in ${c > 1 ? `${c} folders` : 'the folder'}` },
  // lo que ya está para aplicar cuando es otra imagen que la que se propone ahora: se muestra esa, y se puede sacar
  vaEn: { es: (t: number, c: number) => [t && `en ${t} ${t === 1 ? 'tema' : 'temas'}`, c && `cover.jpg en ${c > 1 ? `${c} carpetas` : 'la carpeta'}`].filter(Boolean).join(' + '), en: (t: number, c: number) => [t && `in ${t} ${t === 1 ? 'track' : 'tracks'}`, c && `cover.jpg in ${c > 1 ? `${c} folders` : 'the folder'}`].filter(Boolean).join(' + ') },
  vaEsta: { es: 'Ya está para aplicar: es la que elegiste antes', en: 'Already waiting to be applied: it is the one you picked before' },
  sacar: { es: 'Sacarla de lo que vas a aplicar', en: 'Take it out of what you are going to apply' },
  sacarTip: { es: 'No toca ningún archivo. Si PAILA encontró otra tapa para este disco, te la vuelve a ofrecer.', en: "It doesn't touch any file. If PAILA found another cover for this album, it offers it again." },
  yWindows: { es: ' (y el Folder.jpg de Windows) ⓘ', en: ' (and the Windows Folder.jpg) ⓘ' },
  sinTapaN: { es: (c: number) => `${c} sin tapa`, en: (c: number) => `${c} without a cover` },
  sinTapa: { es: 'Sin tapa', en: 'No cover' },
  hoy: { es: 'hoy', en: 'today' },
  yaPropuesta: { es: 'Ya está para aplicar', en: 'Already waiting to be applied' },
  // la sumó «Ordenar todo» sola (o la destildaste ahí, o falló): Aplicar no la incluye hasta que la sumes acá
  sinElegir: { es: ' · la propone «Ordenar todo», todavía no la elegiste', en: " · suggested by «Organize everything», you haven't picked it yet" },
  sinElegirTip: { es: 'Está en lo que propone «Ordenar todo», pero Aplicar no la incluye. Dejala tildada y sumala con el botón de arriba, o aplicala desde ahí.', en: 'It is in what "Organize everything" suggests, but Apply doesn\'t include it. Leave it checked and add it with the button above, or apply it from there.' },
  yaTodas: { es: (c: string) => `${c === '1' ? 'La tapa de 1 disco ya está' : `Las tapas de ${c} discos ya están`} para aplicar: se ${c === '1' ? 'pone' : 'ponen'} cuando apretás Aplicar. Buscar de nuevo vuelve a mirar todo.`, en: (c: string) => `${c === '1' ? 'The cover of 1 album is' : `The covers of ${c} albums are`} already waiting to be applied: ${c === '1' ? 'it goes' : 'they go'} in when you press Apply. "Search again" checks everything once more.` },
  modoTodos: { es: (c: number) => `La nueva en los ${c} temas`, en: (c: number) => `The new one on all ${c} tracks` },
  modoFaltantes: { es: (c: number) => `La nueva solo en ${c === 1 ? 'el que no tiene' : `los ${c} que no tienen`}`, en: (c: number) => `The new one only on the ${c} without a cover` },
  modoPropia: { es: (c: number) => `En ${c === 1 ? 'el que no tiene' : `los ${c} que no tienen`}, la que ya tienen los demás`, en: (c: number) => `On the ${c} without one, the cover the others already have` },
  modoTip: { es: 'A veces la tapa que trae internet viene con otros colores. Acá elegís si va a todos los temas o solo a los que no tienen, o si a esos les ponés la que ya tienen los otros temas del disco.', en: 'Sometimes the cover from the internet comes with different colors. Here you choose whether it goes on every track or only on those without one, or whether those get the cover the other tracks of the album already have.' },
  hoySin: { es: (c: number) => `hoy (${c} sin tapa)`, en: (c: number) => `today (${c} without a cover)` },
})

/** Una tapa nueva para poner que la barra de arriba todavía no va a aplicar: sin sumar, o sumada por Ordenar sola (`sinElegir`). */
export const esNueva = (p: CoverProposal): boolean => !!p.proposed && !p.puesta && (!p.staged || !!p.sinElegir)

/** A cuántos temas les cambia la tapa: lo mismo que después cuenta «Revisar y aplicar N» (27/12: un botón decía 4, de tapas, y el otro 9, de temas). */
export const temasQueCambian = (p: CoverProposal, modo: ModoTapa): number => (p.propia && p.without && modo !== 'todos' ? p.without : p.embed)

/** Los discos que destildaste, mientras la app esté abierta: salir y volver a la pantalla no los tilda de nuevo (auditoría del 09/12). */
const saltadas = new Set<string>()

export default function AlbumsCovers({ onStaged, onDescartar }: { onStaged: () => void; onDescartar: (vistos: Visto[]) => Promise<void> }) {
  const job = useJob('covers')
  const [props, setProps] = useState<CoverProposal[] | null>(null)
  const [skip, setSkip] = useState<Set<string>>(() => new Set(saltadas))
  useEffect(() => { saltadas.clear(); for (const k of skip) saltadas.add(k) }, [skip])
  const [showAll, setShowAll] = useState(false)
  // qué hacer en los discos donde algunos temas ya tienen tapa y otros no (el autor, 16/12): de fábrica, si la propia es buena
  // (500 px o más), esa va a los que no tienen; si no, la nueva a todos
  const [modos, setModos] = useState<Record<string, ModoTapa>>({})
  const modoDe = (p: CoverProposal): ModoTapa => modos[p.key] ?? (p.propia && Math.min(p.propia.width, p.propia.height) >= 500 ? 'propia' : 'todos')
  const grilla = useRef<HTMLDivElement>(null)
  // tocar «Tapas nuevas para N discos»: deja a la vista solo esos discos y baja hasta ellos
  const verNuevas = () => { setShowAll(false); grilla.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
  useEffect(() => { window.paila.coversLast().then(setProps).catch(() => {}) }, [])
  const was = useRef(false)
  useEffect(() => { if (was.current && !job?.running) window.paila.coversLast().then(setProps); was.current = !!job?.running }, [job?.running])

  // lo que está en la lista sin elegir (lo sumó Ordenar sola) se ofrece como una tapa nueva más: la barra de arriba no lo aplica
  const withNew = useMemo(() => (props ?? []).filter(esNueva), [props])
  const staged = (props ?? []).filter((p) => p.staged && !p.sinElegir).length
  const chosen = withNew.filter((p) => !skip.has(p.key))
  // también los que tienen para aplicar otra imagen que la de ahora: que se vea y se pueda sacar (no los de «la que ya tienen los demás», recién sumados a propósito)
  const aLaVista = (props ?? []).filter((p) => esNueva(p) || (!!p.enLista && !p.propia))
  const shown = showAll ? props ?? [] : aLaVista
  const scan = () => window.paila.coversScan().catch((e) => toast(clean(e), 'error'))
  // "Dejar como está": el disco se queda con su tapa, no vuelve a aparecer ni a contar (core/estado-dejar.ts)
  const dejar = async (ids: number[]) => { await window.paila.dejarComoEsta('tapas', ids); setProps(await window.paila.coversLast()) }
  // sacar de lo que se va a aplicar justo lo que mostró la tarjeta: por el mismo camino que «Descartar» (hooks/useChanges.ts)
  const sacar = async (vistos: Visto[]) => {
    try {
      await onDescartar(vistos)
      setProps(await window.paila.coversLast())
    } catch (e) { toast(clean(e), 'error') }
  }
  const stage = async () => {
    try {
      const r = await window.paila.coversStage(chosen.map((p) => p.key), Object.fromEntries(chosen.filter((p) => p.propia && p.without).map((p) => [p.key, modoDe(p)])))
      onStaged()
      toast(T.quedaron(n(r.tracks), n(r.folders)))
      setProps(await window.paila.coversLast()) // lo propuesto ya no se ofrece de nuevo
    } catch (e) { toast(clean(e), 'error') }
  }

  return (<>
    <p className="muted small">
      <Rico texto={T.intro} partes={{ res: <Info tip={T.res} />, carpeta: <Info tip={T.folder} /> }} />
    </p>
    {job && <JobPanel job={job} unit={T.unidad} onResumen={withNew.length ? verNuevas : undefined} onDismiss={() => window.paila.dismissJob('covers')}>{job.running && <Boton variant="ghost" size="sm" disabled={job.cancelling} onClick={() => window.paila.cancelJob('covers')}>{T.cancelar}</Boton>}</JobPanel>}
    <div className="row">
      <Boton variant={props ? 'ghost' : undefined} disabled={!!job?.running} onClick={scan}>{job?.running ? T.buscando : props ? T.buscarDeNuevo : T.buscar}</Boton>
      {chosen.length > 0 && <Boton onClick={stage}>{T.proponer(chosen.length, chosen.reduce((t, p) => t + temasQueCambian(p, modoDe(p)), 0))}</Boton>}
      {props && <label className="small"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />{T.mostrarTodos(n(props.length - aLaVista.length))}</label>}
    </div>
    {props && !withNew.length && <p className="muted">{staged ? T.yaTodas(n(staged)) : T.ninguno(props.length > 0)}</p>}
    <div className="cover-grid" ref={grilla}>
      {shown.map((p) => <Tarjeta key={`${p.key}|${p.dir}`} p={p} tildada={!skip.has(p.key)} modo={modoDe(p)} onDejar={dejar} onSacar={sacar}
        onTildar={(si) => { const s = new Set(skip); if (si) s.delete(p.key); else s.add(p.key); setSkip(s) }} onModo={(m) => setModos({ ...modos, [p.key]: m })} />)}
    </div>
  </>)
}

/** Un disco: la tapa de hoy, la que se va a poner y qué se haría. Solo lo que tiene tapa nueva para poner se tilda (y tiene manito). */
export function Tarjeta({ p, tildada, modo, onTildar, onModo, onDejar, onSacar }: { p: CoverProposal; tildada: boolean; modo: ModoTapa; onTildar: (si: boolean) => void; onModo: (m: ModoTapa) => void; onDejar: (ids: number[]) => void; onSacar: (vistos: Visto[]) => void }) {
  const nueva = esNueva(p)
  return (
    <label className={`cover-card ${nueva && tildada ? 'on' : ''}`} style={nueva ? undefined : { cursor: 'default' }} title={p.dir}>
      <div className="cover-pair">
        <Current p={p} />
        {/* si lo que se va a aplicar es otra imagen, se ve esa y no la propuesta: nunca se muestra una y se aplica otra */}
        {p.enLista
          ? <><span className="cover-arrow">→</span>{p.enLista.map((x) => <figure key={x.sha ?? ''}>{x.sha ? <img src={`paila://tapa/${x.sha}`} alt={T.tapaNueva} /> : <div className="cover-none">{T.sinTapa}</div>}<figcaption>{x.width ? <>{x.width}×{x.height}<br /></> : null}{T.vaEn(x.temas, x.carpetas)}</figcaption></figure>)}</>
          : p.proposed && <><span className="cover-arrow">→</span><figure><img src={`paila://tapa/${p.proposed.sha}`} alt={T.tapaNueva} /><figcaption>{p.proposed.width}×{p.proposed.height} · {bytes(p.proposed.bytes)}<br />{p.proposed.source}</figcaption></figure></>}
      </div>
      <div className="small"><b>{p.artist}</b> — {p.album}</div>
      {nueva
        ? <div className="small muted">
            <input type="checkbox" checked={tildada} onChange={(e) => onTildar(e.target.checked)} />{' '}
            {p.embed ? `${T.enTemas(p.embed, p.tracks)}${p.folderFile ? T.masCarpeta(p.carpetas ?? 1) : ''}` : T.soloCarpeta(p.carpetas ?? 1)}{p.windowsFolder ? <span title={T.win}>{T.yWindows}</span> : null}{p.sinElegir ? <span title={T.sinElegirTip}>{T.sinElegir}</span> : null}
          </div>
        : <div className="small muted">{p.enLista ? T.vaEsta : p.staged ? T.yaPropuesta : p.puesta ? T.puesta : p.why}</div>}
      {nueva && !!p.propia && p.without > 0 && p.without < p.tracks && (
        <select className="small" value={modo} title={T.modoTip} onClick={(e) => e.preventDefault()} onChange={(e) => onModo(e.target.value as ModoTapa)}>
          <option value="todos">{T.modoTodos(p.tracks)}</option>
          <option value="faltantes">{T.modoFaltantes(p.without)}</option>
          <option value="propia">{T.modoPropia(p.without)}</option>
        </select>
      )}
      {nueva && !!p.ids?.length && <button className="link small" title={T.dejarTip} onClick={(e) => { e.preventDefault(); onDejar(p.ids!) }}>{T.dejar}</button>}
      {!!p.enLista && <button className="link small" title={T.sacarTip} onClick={(e) => { e.preventDefault(); onSacar(p.enLista!.flatMap((x) => x.vistos)) }}>{T.sacar}</button>}
    </label>
  )
}

/** La tapa de hoy (la del tema con la tapa más chica) o lo que falta. */
function Current({ p }: { p: CoverProposal }) {
  const [src, setSrc] = useState<string | null>(null)
  // sin tapa en todos: se muestra la que ya tienen algunos (la más grande), para compararla con la nueva
  const de = p.current ?? p.propia ?? null
  useEffect(() => { if (de) tapaGrande(de.trackId).then(setSrc).catch(() => {}) }, [de?.trackId])
  if (!p.current && p.propia) return <figure>{src ? <img src={src} alt={T.tapaHoy} /> : <div className="cover-none" />}<figcaption>{p.propia.width}×{p.propia.height}<br />{T.hoySin(p.without)}</figcaption></figure>
  if (!p.current) return <figure><div className="cover-none">{p.without ? T.sinTapaN(p.without) : T.sinTapa}</div><figcaption>{p.folder ? `${p.folder.name}: ${p.folder.width}×${p.folder.height}` : T.hoy}</figcaption></figure>
  return <figure>{src ? <img src={src} alt={T.tapaHoy} /> : <div className="cover-none" />}<figcaption>{p.current.width}×{p.current.height}<br />{p.without ? T.hoySin(p.without) : T.hoy}</figcaption></figure>
}
