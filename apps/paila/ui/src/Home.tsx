// Pantalla de Inicio (salto estético, 22/10): la oreja-termómetro con la limpieza de la Música, seguir escuchando,
// lo que conviene hacer para que PAILA no junte cosas de más (Para hacer), tus playlists con sus tapas y los últimos discos que sumaste. Los gráficos están en "Estadísticas" y los problemas, adentro de cada renglón de «Cómo está tu colección» (Estado.tsx).
import { SalidasSinMusica } from './escanear'
import { useEffect, useMemo, useState } from 'react'
import { irAlDisco } from './buscarEn'
import type { PendingChange, PlaylistNode, RecentAlbum, ScanStatus, Track } from '@paila/shared/types'
import { loQueAplicaLaBarra } from './aplicarOpciones'
import type { LibraryStats } from '@paila/shared/tableview'
import { NIVELES_OREJA, minimoParaVeredicto, oreja } from '@paila/shared/oreja'
import { GRADE_HELP, GRADES, type ProblemKey } from './problems'
import { display, n } from './format'
import type { PageKey } from './nav'
import { Icon } from './icons'
import RecoveryNotice from './RecoveryNotice'
import { toTrack } from './hooks/useBigTable'
import { Mosaico, Tapa } from './Tapas'
import Termometro from './Termometro'
import ParaHacer from './ParaHacer'
import { avisarError } from './toast'
import Estado, { type AbrirFila } from './Estado'
import { renglones, siguiente } from './Estado.lista'
import { useEstado } from './hooks/useEstado'
import { NOTA_DESDE_FABRICA, notasMalas } from '@paila/shared/nota-mala'
import { Boton, Nota } from '@paila/diseno'
import { textos, tr, cant } from '@paila/shared/idioma'
import { esNuevo } from '@paila/shared/llegadas'
import oreja1 from './assets/oreja-1.png'
import oreja2 from './assets/oreja-2.png'
import oreja3 from './assets/oreja-3.png'
import oreja4 from './assets/oreja-4.png'
import oreja5 from './assets/oreja-5.png'

const OREJAS = [oreja1, oreja2, oreja3, oreja4, oreja5]
/** El título de cada nivel ("Tu música tiene limpia cera" no se dice). */
const TITULO: [string, string][] = tr({
  es: [['Tu música está', 'limpia'], ['Tu música tiene', 'un poquito de cera'], ['Tu música tiene', 'algo de cera'], ['Tu música tiene', 'bastante cera'], ['Tu música es', 'un desastre de cera']] as [string, string][],
  en: [['Your music is', 'clean'], ['Your music has', 'a little bit of wax'], ['Your music has', 'some wax'], ['Your music has', 'quite a lot of wax'], ['Your music is', 'a wax disaster']] as [string, string][],
})
const T = textos({
  seguir: { es: 'Seguir escuchando', en: 'Keep listening' },
  abrir: { es: 'Abrir', en: 'Open' },
  nadaSuena: { es: 'No suena nada. Elegí una playlist o un disco de abajo, o un tema en «Tu música» (doble clic).', en: 'Nothing is playing. Pick a playlist or an album below, or a track in "Your music" (double-click).' },
  abrirEsc: { es: 'Abrir Escuchando', en: 'Open Now playing' },
  siguiente: { es: 'A continuación', en: 'Up next' },
  oreja: { es: (nivel: string) => `Oreja: ${nivel}`, en: (nivel: string) => `Ear: ${nivel}` },
  // «Calidad», no «Cómo está tu música»: arriba ya está «Cómo está tu colección» y las dos tarjetas se leían como la misma (13/12)
  comoEsta: { es: (n: number) => `La calidad de tu música · ${cant(n, 'tema', 'temas')}`, en: (n: number) => `How your music sounds · ${cant(n, 'track', 'tracks')}` },
  todavia: { es: 'Todavía no hay', en: 'There are no' },
  escuchando: { es: 'PAILA está escuchando', en: 'PAILA is listening' },
  // detenido o apagado no está escuchando: arriba dice «104 sin analizar» (27/12)
  hayPocos: { es: 'Todavía hay pocos', en: 'Too few' },
  // cuántos lleva lo dice al lado el renglón «Análisis»: acá otra cuenta, con otro ritmo, daba otro número (26/12)
  pocos: { es: (min: number) => `La oreja aparece cuando lleve ${cant(min, 'tema', 'temas')}: con menos, el veredicto no sería justo.`, en: (min: number) => `The verdict shows up at ${cant(min, 'track', 'tracks')}: with fewer, it wouldn't be fair.` },
  analizados: { es: 'temas analizados', en: 'analyzed tracks yet' },
  // la carpeta sin música (base nueva o carpeta equivocada): decía «Todavía no hay temas analizados» y ofrecía «Mejorar calidad» (13/12)
  sinMusica: { es: 'música en tu carpeta', en: 'music in your folder' },
  llegaronBandeja: { es: (k: number) => (k === 1 ? 'Llegó 1 tema: verlo en la Bandeja' : `Llegaron ${n(k)} temas: verlos en la Bandeja`), en: (k: number) => (k === 1 ? '1 track arrived: see it in the Inbox' : `${n(k)} tracks arrived: see them in the Inbox`) },
  sinMusicaTxt: {
    es: (c: string | null) => `${c ? `Tu carpeta es ${c}.` : 'PAILA no encontró temas en tus carpetas.'} Poné tu música ahí y tocá Escanear, o elegí otra carpeta.`,
    en: (c: string | null) => `${c ? `Your folder is ${c}.` : 'PAILA found no tracks in your folders.'} Put your music there and press Scan, or choose another folder.`,
  },
  buscarNapia: { es: 'Buscar música con NAPIA', en: 'Find music with NAPIA' },
  buscarNapiaTip: { es: 'Abre NAPIA, que busca y baja música de Soulseek.', en: 'Opens NAPIA, which finds and downloads music from Soulseek.' },
  escucha: { es: 'PAILA escucha cada tema para saber su calidad real.', en: 'PAILA listens to every track to find out its real quality.' },
  trabajando: { es: 'Ya está trabajando: la oreja aparece apenas termine los primeros.', en: "It's already working: the verdict shows up as soon as the first ones are done." },
  peores: { es: 'Las peores:', en: 'The worst:' },
  verCuales: { es: 'Ver cuáles', en: 'See which' },
  temasPorNota: { es: 'Temas por nota', en: 'Tracks by grade' },
  notaTip: { es: (g: string, k: number, ayuda: string) => `${g}: ${cant(k, 'tema', 'temas')}. ${ayuda}`, en: (g: string, k: number, ayuda: string) => `${g}: ${cant(k, 'track', 'tracks')}. ${ayuda}` },
  // cuántos temas se pueden mejorar (el autor, 09/12, en vez del viejo botón de limpiar): lo mismo que cuenta el estado
  mejorar: { es: (k: number) => `${cant(k, 'tema se puede', 'temas se pueden')} conseguir mejor`, en: (k: number) => `${cant(k, 'track', 'tracks')} you can get in better quality` },
  mejorarTip: {
    es: 'Abre «Mejorar calidad»: los temas que tenés en mala calidad (desde la nota que elegiste ahí), los falsos sin pérdida y los inflados. No cuenta los que marcaste «Ignorar», los ya reemplazados ni los que dejaste como están.',
    en: 'Opens "Improve quality": the tracks you have in poor quality (from the grade you chose there), fake lossless and inflated files. It doesn\'t count the ones you marked "Don\'t search", the ones already replaced or the ones you left as they are.',
  },
  mejorarSolo: { es: 'Mejorar calidad', en: 'Improve quality' },
  verProblemas: { es: 'Ver los problemas', en: 'See the problems' },
  tusPlaylists: { es: 'Tus playlists', en: 'Your playlists' },
  nPlaylists: { es: (k: number) => cant(k, 'playlist', 'playlists'), en: (k: number) => cant(k, 'playlist', 'playlists') },
  abrirX: { es: (x: string) => `Abrir «${x}»`, en: (x: string) => `Open "${x}"` },
  escucharX: { es: (x: string) => `Escuchar «${x}»`, en: (x: string) => `Listen to "${x}"` },
  verDisco: { es: (x: string) => `Ver «${x}» en Tu música, en orden`, en: (x: string) => `See "${x}" in Your music, in order` },
  escucharXAria: { es: (x: string) => `Escuchar ${x}`, en: (x: string) => `Listen to ${x}` },
  nTemas: { es: (k: number) => cant(k, 'tema', 'temas'), en: (k: number) => cant(k, 'track', 'tracks') },
  llegaron: { es: 'Llegaron hace poco', en: 'Just arrived' },
  ultimos: { es: 'los últimos discos que sumaste', en: 'the latest albums you added' },
  varios: { es: 'Varios', en: 'Various' },
})

interface Props {
  stats: LibraryStats; scan: ScanStatus; playlists: PlaylistNode[]
  /** La ruta de la carpeta, si hay una sola: con la carpeta vacía se dice cuál es. */
  carpeta?: string | null
  /** La lista de cambios sin aplicar. «Para hacer» cuenta los que aplica la barra de arriba (E206). */
  pendientes: PendingChange[]
  playingId: number | null; upNext: number[]
  onProblem: (key: ProblemKey) => void; onGo: (page: PageKey) => void
  /** Abrir la colección «Para revisar» de Tu música (desde el renglón Duplicados del estado). */
  onRevisar: () => void
  onOpenPlaylist: (id: number) => void; onPlayPlaylist: (id: number) => void; onPlayAlbum: (trackId: number, name: string) => void
}

/** Con la biblioteca vacía: lo que ya llegó a la Bandeja y espera «Pasar a tu Música» (sin esto, el Inicio seguía diciendo que no hay música). */
function Llegaron({ onGo }: { onGo: (p: PageKey) => void }) {
  const [cuantos, setCuantos] = useState(0)
  useEffect(() => {
    const mirar = () => { void window.paila.inboxResults().then((r) => setCuantos(r.filter(esNuevo).length)).catch(() => {}) }
    mirar()
    return window.paila.onInboxUpdate(mirar)
  }, [])
  return cuantos ? <Boton onClick={() => onGo('inbox')}>{T.llegaronBandeja(cuantos)}</Boton> : null
}

/** Lo que suena y lo que viene en la cola. */
function SeguirEscuchando({ playingId, upNext, onGo }: { playingId: number | null; upNext: number[]; onGo: (p: PageKey) => void }) {
  const [info, setInfo] = useState<Map<number, Track>>(new Map())
  const ids = useMemo(() => [playingId, ...upNext].filter((x): x is number => x != null), [playingId, upNext])
  useEffect(() => {
    if (!ids.length) return
    void window.paila.playerTracks(ids).then((rows) => setInfo(new Map(rows.map((r) => { const t = toTrack(r); return [t.id, t] }))))
  }, [ids])
  const now = playingId != null ? info.get(playingId) : undefined
  const d = now && display(now)
  return (
    <section className="seguir">
      <div className="seguir-cab"><span className="rotulo">{T.seguir}</span>{playingId != null && <button className="link" onClick={() => onGo('escuchando')}>{T.abrir}</button>}</div>
      {playingId == null || !d ? (
        <p className="muted small">{T.nadaSuena}</p>
      ) : (<>
        <button className="seguir-ahora" onClick={() => onGo('escuchando')} title={T.abrirEsc}>
          <Tapa id={playingId} name={d.artist || d.title} className="seguir-tapa" />
          <div className="seguir-txt" title={`${d.title} · ${d.artist}`}><div className="titulo">{d.title}</div><div className="muted">{d.artist}</div></div>
        </button>
        {upNext.length > 0 && <div className="rotulo seguir-sig">{T.siguiente}</div>}
        {upNext.map((id) => { const t = info.get(id); const x = t && display(t); return (
          <div key={id} className="seguir-fila">
            <Tapa id={id} name={x?.artist || x?.title || '?'} className="seguir-mini" />
            <div className="seguir-txt" title={x ? `${x.title} · ${x.artist}` : undefined}><b>{x?.title ?? '…'}</b><span className="muted">{x?.artist}</span></div>
            {t?.grade && <Nota grade={t.grade} title={GRADE_HELP[t.grade]} />}
          </div>
        ) })}
      </>)}
    </section>
  )
}

export default function Home({ stats: all, carpeta, scan, playlists, pendientes, playingId, upNext, onProblem, onGo, onRevisar, onOpenPlaylist, onPlayPlaylist, onPlayAlbum }: Props) {
  const m = all.music
  const ore = oreja(m.byGrade)
  const nivel = NIVELES_OREJA[ore.nivel]
  const total = m.total
  const analyzing = scan.running && scan.job === 'analysis'
  const [discos, setDiscos] = useState<RecentAlbum[] | null>(null)
  useEffect(() => { void window.paila.recentAlbums(10).then(setDiscos, () => setDiscos([])) }, [total])
  const estado = useEstado(all)
  // «Ver los problemas»: ya no hay otra pantalla; abre el renglón Sonido de «Cómo está tu colección», acá arriba (D190)
  const [abrir, setAbrir] = useState<AbrirFila | null>(null)
  const verProblemas = () => { setAbrir({ fila: 'sonido', at: Date.now() }); document.querySelector('.estado')?.scrollIntoView({ block: 'start' }) }
  const falta = !!estado && siguiente(renglones(estado)) != null
  // los que suenan mal desde la nota elegida (core/estado-grupos.ts, sonido): el mismo número que dice la tarjeta del estado
  const mejorables = estado?.grupos.sonido.n ?? null
  // "Las peores": las notas que cuentan como malas con el ajuste de «Mejorar calidad» (de fábrica, D y F)
  const malas = notasMalas(estado?.notaDesde ?? NOTA_DESDE_FABRICA)
  const peores = malas.reduce((a, g) => a + (m.byGrade[g] ?? 0), 0)
  const pls = playlists.filter((p) => p.kind !== 'folder' && p.count > 0).sort((a, b) => b.count - a.count).slice(0, 7)

  return (
    <div className="home inicio">
      <RecoveryNotice />

      {/* cómo está la colección, contado de la música, con un solo botón para lo que sigue (MASTERPLAN-5, 2.3): va primero. En una
          pantalla grande la oreja va al lado, arriba, entera: abajo del estado quedaba cortada al abrir (nota del autor, 14/12) */}
      <div className={`inicio-arriba${total > 0 && estado ? ' con-estado' : ''}`}>
        {total > 0 && estado && <Estado e={estado} stats={all} onGo={onGo} onProblem={onProblem} onRevisar={onRevisar} abrir={abrir} scan={scan} />}
        <section className="heroe">
          <div className="heroe-oreja">
            <img src={OREJAS[ore.nivel]} alt={T.oreja(nivel.nombre.toLowerCase())} />
          </div>
          <div className="heroe-txt">
            <div className="rotulo">{T.comoEsta(total)}</div>
            {total === 0 && !scan.running ? (<>
              <div className="titulo heroe-titulo">{T.todavia}<br /><span className="acento">{T.sinMusica}</span></div>
              <p className="muted">{T.sinMusicaTxt(carpeta ?? null)}</p>
              <SalidasSinMusica />
              <div className="heroe-botones"><Llegaron onGo={onGo} /><Boton variant="ghost" title={T.buscarNapiaTip} onClick={() => void window.paila.traerNapia(true).catch(avisarError)}>{T.buscarNapia}</Boton></div>
            </>) : ore.limpieza == null ? (<>
              <div className="titulo heroe-titulo">{T.todavia}<br /><span className="acento">{T.analizados}</span></div>
              <p className="muted">{T.escucha} {analyzing ? T.trabajando : ''}</p>
            </>) : ore.analizados < minimoParaVeredicto(total) ? (<>
              <div className="titulo heroe-titulo">{analyzing ? T.escuchando : T.hayPocos}<br /><span className="acento">{analyzing ? '…' : T.analizados}</span></div>
              <p className="muted">{T.escucha} {T.pocos(minimoParaVeredicto(total))}</p>
            </>) : (<>
              <div className="titulo heroe-titulo">{TITULO[ore.nivel][0]}<br /><span className="acento">{TITULO[ore.nivel][1]}</span></div>
              <Termometro limpieza={ore.limpieza} nivel={ore.nivel} analizados={ore.analizados} analizando={analyzing} />
              {/* la calidad una sola vez: la escala de arriba, las notas en una línea y el detalle detrás de «Ver cuáles» */}
              <div className="ley-notas" role="img" aria-label={T.temasPorNota}>
                {GRADES.map((g) => <span key={g} title={T.notaTip(g, m.byGrade[g] || 0, GRADE_HELP[g])}><Nota grade={g} /> {n(m.byGrade[g] || 0)}</span>)}
              </div>
              {peores > 0 && (
                <div className="heroe-peores">{T.peores} {malas.map((g) => <Nota key={g} grade={g} />)}<button className="link" onClick={() => onProblem('low')}>{T.verCuales}</button></div>
              )}
            </>)}
            {/* mientras falte algo, el botón es el «Seguir» del estado y el renglón Sonido dice lo mismo: acá no se repite (orden del Inicio, 14/12) */}
            {total > 0 && !falta && <div className="heroe-botones">
              {mejorables !== 0 && <Boton onClick={() => onGo('wishlist')} title={T.mejorarTip}>{mejorables ? T.mejorar(mejorables) : T.mejorarSolo}</Boton>}<Boton variant="ghost" onClick={verProblemas}>{T.verProblemas}</Boton>
            </div>}
          </div>
        </section>
        {/* sin música no hay playlist ni disco «de abajo» para elegir (tanda 3, 14/12) */}
        {/* solo si hay algo para seguir: vacío no ocupa lugar (orden del Inicio, 14/12) */}
        {playingId != null && <SeguirEscuchando playingId={playingId} upNext={upNext} onGo={onGo} />}
      </div>

      <ParaHacer pendientes={loQueAplicaLaBarra(pendientes).length} scan={scan} onGo={onGo} />

      {pls.length > 0 && (<>
        <h2 className="inicio-h"><span className="titulo">{T.tusPlaylists}</span><span className="muted small">{T.nPlaylists(playlists.filter((p) => p.kind !== 'folder').length)}</span></h2>
        <div className="grilla-tapas">
          {pls.map((p) => (
            <div key={p.id} className="tarjeta">
              <button className="tarjeta-tapa" onClick={() => onOpenPlaylist(p.id)} title={T.abrirX(p.name)}><Mosaico node={p} /></button>
              <button className="tarjeta-play" onClick={() => onPlayPlaylist(p.id)} title={T.escucharX(p.name)} aria-label={T.escucharXAria(p.name)}><Icon name="play" size={16} /></button>
              <b>{p.name}</b><span className="muted small">{T.nTemas(p.count)}</span>
            </div>
          ))}
        </div>
      </>)}

      {discos && discos.length > 0 && (<>
        <h2 className="inicio-h"><span className="titulo">{T.llegaron}</span><span className="muted small">{T.ultimos}</span></h2>
        {/* sin «Ver los discos»: llevaba a Tapas, no a los discos que llegaron (pasada de diseño 13/12, sección 3). Cada tapa se escucha */}
        <div className="grilla-tapas discos">
          {discos.map((dsc) => (
            <div key={`${dsc.trackId}`} className="tarjeta">
              <button className="tarjeta-tapa" onClick={() => onPlayAlbum(dsc.trackId, dsc.album)} title={T.escucharX(dsc.album)}>
                <Tapa id={dsc.trackId} name={dsc.artist || dsc.album} disco />
                {dsc.grade && <span className="tarjeta-nota"><Nota grade={dsc.grade} title={GRADE_HELP[dsc.grade as keyof typeof GRADE_HELP]} /></span>}
              </button>
              <button type="button" className="tocable" title={T.verDisco(dsc.album)} onClick={() => irAlDisco(dsc.album, dsc.artist, dsc.trackId)}><b>{dsc.album}</b></button><span className="muted small">{dsc.artist ?? T.varios}{dsc.year ? ` · ${dsc.year}` : ''}</span>
            </div>
          ))}
        </div>
      </>)}
    </div>
  )
}
