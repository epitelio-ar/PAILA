// Reproductor de la parte de abajo: reproduce, con cola, aleatorio, repetir, seguir por lo que ves / el álbum / un solo tema,
// atajos de teclado, teclas multimedia y salida de audio elegible. La lógica de la cola está en shared/playqueue.ts.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Track } from '@paila/shared/types'
import { advance, back, clearQueue, emptyQ, enqueue, jump, nextRepeat, moveInQueue, removeFromList, removeFromQueue, setItems, setRepeat, setShuffle, start, upcoming, type PlayQ } from '@paila/shared/playqueue'
import { display, duration, format } from './format'
import { GRADE_HELP } from './problems'
import { Icon } from './icons'
import { toTrack } from './hooks/useBigTable'
import PlayerQueue, { soltarEnCola, useArrastrandoTemas, useLugarDePaneles } from './PlayerQueue'
import { encolarTemas } from './pedidosTema'
import AudioOutput, { applySink, readSink, useAudioOutputs, DEFAULT_SINK } from './audioout'
import { Nota } from '@paila/diseno'
import Escuchando from './Escuchando'
import Onda from './Onda'
import { useProfile } from './profile'
import { camelotColor } from './camelot'
import { colorDe, iniciales, tapaGrande } from './thumbs'
import { BP_TIP, useBitPerfect, useCambioDeSalida, useMpvMotor } from './bitperfect'
import { alPedirPausa } from './pausarReproductor'
import { cargarAudio } from './audioCambio'
import { usePublicarSonando } from './sonando'
import { num } from '@paila/shared/idioma'
import { seCortaDeVerdad } from '@paila/shared/corte'
import { useFreno } from './freno'
import { useSigueSolo } from './sigueSolo'
import { useTeclasReproductor } from './playerTeclas'
import { T } from './Player.textos'
import { FOLLOW_KEY, colaDelPedido, sonables, sonarElMismo, readFollow, readVolume, type Follow, type PlayRequest } from './playerprefs'
export { SHORTCUTS, type Follow, type PlayRequest } from './playerprefs'

interface Props {
  request: PlayRequest | null
  /** El tema elegido en la tabla (la barra espaciadora lo reproduce si todavía no suena). */
  selected: number | null
  /** Pide reproducir el elegido con la lista que se está viendo. */
  onPlaySelected: () => void
  /** Pide sumar el elegido a la cola. */
  onEnqueueSelected: (where: 'next' | 'end') => void
  /** Avisa qué tema suena (para que la tabla lo tenga a mano). */
  onCurrent?: (id: number | null) => void
  /** Pantalla "Escuchando": el reproductor en grande, encima de la zona central. Sin nada sonando no hay qué agrandar: ahí va NadaSuena.tsx. */
  expanded?: boolean
  onExpand?: (open: boolean) => void
  /** Abrir la ficha del tema que suena. */
  onOpenTrack?: (id: number) => void
  /** Avisa lo que viene después (para "Seguir escuchando" del Inicio). */
  onUpcoming?: (ids: number[]) => void
}

export default function Player({ request, selected, onPlaySelected, onEnqueueSelected, onCurrent, expanded: enGrande, onExpand, onOpenTrack, onUpcoming }: Props) {
  const audio = useRef<HTMLAudioElement>(null)
  const [q, setQ] = useState<PlayQ>(emptyQ)
  const qRef = useRef(q); qRef.current = q
  const expanded = !!enGrande && q.current != null
  const [info, setInfo] = useState<Map<number, Track>>(new Map())
  const [follow, setFollowState] = useState<Follow>(readFollow)
  const source = useRef<{ ids: number[]; label: string }>({ ids: [], label: '' })
  const [label, setLabel] = useState('')
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [total, setTotal] = useState(0)
  const [volume, setVolume] = useState(readVolume)
  const [muted, setMuted] = useState(false)
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle')
  const [cover, setCover] = useState<string | null>(null)
  const [onda, setOnda] = useState<string | null>(null)
  const forDj = useProfile().djTools
  const [panel, setPanel] = useState<'cola' | 'salida' | null>(null)
  const [latido, setLatido] = useState(0) // algo entró a la cola: el botón se ilumina un momento
  const arrastrando = useArrastrandoTemas(), enLaColumna = useLugarDePaneles()
  const { current: sink, missing: sinkMissing, outputs } = useAudioOutputs()
  // salida "bit perfect" (bitperfect.tsx): con ella prendida, los mismos controles manejan mpv en vez del <audio>
  const bp = useBitPerfect()
  const bpRef = useRef(bp); bpRef.current = bp
  const [fmt, setFmt] = useState<string | null>(null)
  const timeRef = useRef(0); timeRef.current = time
  const suenaRef = useRef(false); suenaRef.current = playing // lo que dice el botón: así queda al cambiar de salida
  const goNextRef = useRef<(manual: boolean) => void>(() => {})
  // qué hace el reproductor con cada aviso de mpv (y con la salida que falla): useMpvMotor, bitperfect.tsx
  const mpv = useMpvMotor(() => bpRef.current.active, { sono: (si) => sono(si), seguir: (manual) => goNextRef.current(manual), ahora: () => freno.ahora(), setTime, setState, setTotal, setFmt })
  /** Lo que suena ahora: mpv o el <audio> (los dos se manejan igual), o el freno mientras se arrastra la onda (freno.ts). */
  const { freno, motor, alDia } = useFreno(() => (bpRef.current.active ? mpv : audio.current), () => qRef.current.current, setPlaying, setTime)
  const track = q.current != null ? info.get(q.current) ?? null : null

  // los datos de los temas que se ven en el reproductor y en la cola (se piden de a tandas)
  const infoRef = useRef(info); infoRef.current = info
  const ensure = useCallback(async (ids: number[]) => {
    const want = [...new Set(ids)].filter((id) => !infoRef.current.has(id))
    if (!want.length) return
    const rows = await window.paila.playerTracks(want)
    setInfo((prev) => { const next = new Map(prev); for (const r of rows) { const t = toTrack(r); next.set(t.id, t) } return next })
  }, [])

  /** La lista de la que sigue, según "seguir con" (lo que veo, el álbum o solo este tema). */
  const itemsFor = useCallback(async (mode: Follow, id: number, ids: number[]) => (
    mode === 'tema' ? [id] : mode === 'album' ? await window.paila.playerAlbum(id) : (ids.length ? ids : [id])
  ), [])

  // pedidos de la tabla: sonar ya o sumar a la cola
  const lastReq = useRef(0), inicio = useRef<{ id: number; desde: number; pausado: boolean } | null>(null) // dónde y cómo arranca el tema pedido
  const tomarInicio = (id: number) => { const i = inicio.current?.id === id ? inicio.current : null; inicio.current = null; cargado(!!i?.pausado); return i }
  useEffect(() => {
    if (!request || request.at === lastReq.current) return
    lastReq.current = request.at
    void (async () => {
      if (request.kind === 'play') {
        source.current = { ids: request.ids ?? [], label: request.label ?? '' }
        inicio.current = request.id !== qRef.current.current && (request.desde != null || request.pausado) ? { id: request.id, desde: request.desde ?? 0, pausado: !!request.pausado } : null
        setLabel(request.label ?? '')
        const items = await sonables(await colaDelPedido(request, () => itemsFor(readFollow(), request.id, request.ids ?? [])), request.id)
        if (qRef.current.current === request.id) sonarElMismo(motor(), request)
        setQ((p) => start(p, items, request.id))
      } else {
        // si no suena nada, lo pedido suena ya; si no, se suma a la cola. La cola NO se abre sola: tapaba la ficha desde la que se
        // pedía (el autor, 16/12); el botón de la cola se ilumina y suma el número, y App.tsx avisa con un cartelito
        const ids = request.ids?.length ? request.ids : [request.id]
        setQ((p) => (p.current == null ? start(p, ids, ids[0]) : enqueue(p, ids, request.kind as 'next' | 'end')))
        if (qRef.current.current != null) { setLatido(Date.now()); void ensure(ids) }
      }
    })()
  }, [request, itemsFor, ensure])

  const setFollow = async (mode: Follow) => {
    setFollowState(mode)
    try { localStorage.setItem(FOLLOW_KEY, mode) } catch { /* sin almacenamiento */ }
    const id = qRef.current.current
    if (id == null) return
    const items = await sonables(await itemsFor(mode, id, source.current.ids), id)
    setQ((p) => setItems(p, items))
  }

  // lo que suena: cargar el archivo al cambiar de tema
  const currentId = q.current
  useEffect(() => { onCurrent?.(currentId) }, [currentId, onCurrent])
  usePublicarSonando(currentId, time, total, () => motor()) // lo que suena, a la vista de la ficha (línea sobre el espectrograma: sonando.ts)
  useEffect(() => { onUpcoming?.(q.current == null ? [] : upcoming(q, 5)) }, [q, onUpcoming])
  useEffect(() => {
    const a = audio.current
    if (!a || currentId == null) return
    let cancelled = false
    setState('loading'); setTime(0); setTotal(infoRef.current.get(currentId)?.duration || 0); setFmt(null)
    void ensure([currentId])
    if (bpRef.current.active) { const i = tomarInicio(currentId); mpv.load(currentId, bpRef.current.device!, i?.desde, i?.pausado) }
    else window.paila.audioUrl(currentId).then((url) => {
      if (cancelled) return
      const i = tomarInicio(currentId)
      cargarAudio(a, url, i?.desde)
      if (i?.pausado) alDia() // cargado en pausa: el <audio> no avisa que dejó de sonar lo anterior, y el botón quedaba prendido
      else a.play().catch(() => {})
    })
    setCover(null); setOnda(null)
    void tapaGrande(currentId).then((x) => { if (!cancelled) setCover(x) })
    // la forma de onda se arma la primera vez (unos segundos) y después queda guardada
    window.paila.waveform(currentId).then((x) => { if (!cancelled) setOnda(x) }, () => {})
    return () => { cancelled = true }
  }, [currentId, ensure, mpv])
  // prender o apagar "bit perfect" (o perder su aparato): sigue en el mismo lugar por la otra salida, sonando o en pausa como estaba
  useCambioDeSalida(audio, mpv, bp.active ? bp.device : null, () => ({ id: qRef.current.current, at: timeRef.current, suena: suenaRef.current }), () => setFmt(null))
  // los que vienen en la cola y en la lista: se piden para poder mostrarlos
  useEffect(() => { void ensure([...q.upNext, ...upcoming(q, 20)]) }, [q, ensure])

  // volumen y silencio
  useEffect(() => {
    if (audio.current) { audio.current.volume = volume; audio.current.muted = muted }
    try { localStorage.setItem('paila.volume', String(volume)) } catch { /* no importa */ }
  }, [volume, muted])

  // salida de audio elegida (si ya no está conectada, suena por la de Windows)
  useEffect(() => { const a = audio.current; if (a) void applySink(a, sinkMissing ? DEFAULT_SINK : sink || readSink()) }, [sink, sinkMissing, outputs])

  const goNext = useCallback((manual: boolean) => {
    const r = advance(qRef.current, manual)
    if (r.id == null) { setPlaying(false); motor()?.pause(); return }
    setQ(r.q)
    // repetir un tema (mpv ya lo soltó al terminar: se vuelve a cargar)
    if (r.q === qRef.current || r.id === qRef.current.current) { const a = freno.dejar(); if (bpRef.current.active) mpv.load(r.id, bpRef.current.device!); else if (a) { a.currentTime = 0; void a.play().catch(() => {}) } }
  }, [mpv])
  goNextRef.current = goNext
  const goBack = useCallback(() => {
    const a = motor()
    if (a && a.currentTime > 3) { a.currentTime = 0; return }
    const r = back(qRef.current)
    if (r.id == null) { if (a) a.currentTime = 0; return }
    setQ(r.q)
  }, [])
  const toggle = useCallback(() => {
    const a = motor()
    if (!a || qRef.current.current == null) { if (selected) onPlaySelected(); return }
    if (a.paused) void a.play().catch(() => {})
    else a.pause()
  }, [selected, onPlaySelected])
  const seekBy = (s: number) => { const a = motor(); if (a) a.currentTime = Math.max(0, Math.min(a.duration || Infinity, a.currentTime + s)) }

  // si un archivo no se puede reproducir, se avisa y pasa al que sigue. En pausa se avisa y nada más: un tema quieto no hace arrancar otro
  const { pasa: sigueSolo, cargado, sono, pausaDelAudio } = useSigueSolo(state === 'error', goNext, alDia)

  useEffect(() => alPedirPausa(() => { const a = motor(); if (a && !a.paused) a.pause() }), []) // eslint-disable-line react-hooks/exhaustive-deps -- otra pantalla empezó a sonar (A/B): este se pausa
  // teclas multimedia de la compu (siguiente, anterior, play/pausa) y el cartel del sistema
  useEffect(() => {
    const ms = navigator.mediaSession
    if (!ms) return
    if (track) { const d = display(track); ms.metadata = new MediaMetadata({ title: d.title, artist: d.artist, album: track.album ?? '' }) }
    ms.setActionHandler('play', () => { void motor()?.play() })
    ms.setActionHandler('pause', () => motor()?.pause())
    ms.setActionHandler('nexttrack', () => goNext(true))
    ms.setActionHandler('previoustrack', goBack)
    return () => { for (const a of ['play', 'pause', 'nexttrack', 'previoustrack'] as const) ms.setActionHandler(a, null) }
  }, [track, goNext, goBack])

  useTeclasReproductor({
    selected, suena: () => qRef.current.current, onPlaySelected, toggle, goNext, goBack, seekBy, onEnqueueSelected, expanded: enGrande, onExpand,
    volumen: (x) => setVolume((v) => Math.min(1, Math.max(0, +(v + x).toFixed(2)))), silencio: () => setMuted((m) => !m),
    aleatorio: () => setQ((p) => setShuffle(p, !p.shuffle)), repetir: () => setQ((p) => setRepeat(p, nextRepeat(p.repeat))),
    cola: () => setPanel((p) => (p === 'cola' ? null : 'cola')), panel: panel === 'salida' || (panel === 'cola' && !expanded), cerrarPanel: () => setPanel(null),
  })

  const d = track && display(track), idle = currentId == null
  const inflado = !!track && track.kbps != null && track.effKbps != null && seCortaDeVerdad(track.effKbps, track.kbps, track.cutoff, track.sampleRate, track.grade)
  const desde = label ? T.desde(label) : ''

  /** La forma de onda es la barra de avance (Onda.tsx; con la vista de DJ, con la grilla encima). */
  const ondaBar = (grande: boolean) => <Onda grande={grande} id={currentId} onda={onda} time={time} total={total} label={T.avance} nombre={d ? d.title : undefined} ahora={freno.ahora} freno={freno} onSeek={(s) => { const a = motor(); if (a) a.currentTime = s }} />
  const calidad = track?.grade && (
    <span className="pil" title={`${track.isLabel || ''}. ${GRADE_HELP[track.grade]}`}>
      <Nota grade={track.grade} /> {inflado ? <>{T.suenaComo(Math.round(track.effKbps!))}</> : <span className={`fmt fmt-${format(track).toLowerCase()}`}>{format(track)}</span>}
    </span>
  )
  const pulso = forDj && track && track.bpm != null && (
    <span className="pil num" title={T.pulso}>
      {num(track.bpm, { maximumFractionDigits: 1 })}{track.camelot && <> · <b style={{ color: camelotColor(track.camelot) ?? undefined }}>{track.camelot}</b></>}
    </span>
  )
  const azar = <button className={`pbtn ${q.shuffle ? 'on' : ''}`} onClick={() => setQ((p) => setShuffle(p, !p.shuffle))} title={T.aleatorio(q.shuffle)} aria-pressed={q.shuffle}><Icon name="shuffle" size={17} /></button>
  const anterior = <button className="pbtn" onClick={goBack} disabled={idle} title={T.anterior}><Icon name="prev" size={17} /></button>
  const repetir = (
    <button className={`pbtn ${q.repeat !== 'off' ? 'on' : ''}`} onClick={() => setQ((p) => setRepeat(p, nextRepeat(p.repeat)))} title={T.repetir(q.repeat)} aria-pressed={q.repeat !== 'off'}>
      <Icon name="repeat" size={17} />{q.repeat === 'one' && <span className="pbtn-one">1</span>}
    </button>
  )
  const salida = () => setPanel((p) => (p === 'salida' ? null : 'salida')) // con "bit perfect" el volumen va en el equipo; el recuadro abre la salida, como el auricular
  const volumen = bp.active ? <button type="button" className={`pil pil-boton ${panel === 'salida' ? 'on' : ''}`} onClick={salida} title={`${fmt ?? T.bpPrendida}\n\n${BP_TIP}`} aria-label={T.salida}><Icon name="headphones" size={12} /> {T.bpVolumen}</button> : (
    <>
      <button className={`pbtn ${muted ? 'on' : ''}`} onClick={() => setMuted((m) => !m)} title={muted ? T.quitarSilencio : T.silenciar} aria-pressed={muted}><Icon name={muted ? 'mute' : 'speaker'} size={16} /></button>
      <input className="volume" type="range" min={0} max={1} step={0.01} value={volume} onChange={(e) => { setVolume(Number(e.target.value)); setMuted(false) }} aria-label={T.volumen} />
    </>
  )
  const tocable = track ? !expanded : idle && selected != null, tocar = () => { if (!tocable) return; if (track) onExpand?.(true); else onPlaySelected() }
  const encolarSoltados = (ids: number[]) => encolarTemas(ids, 'end') // como cualquier pedido: el mismo cartelito y, si no suena nada, empieza
  const cola = (inline: boolean) => (
    <PlayerQueue inline={inline} q={q} info={info} follow={follow} label={label} onFollow={setFollow} onClose={() => setPanel(null)} onOpenTrack={(id) => { setPanel(null); onOpenTrack?.(id) }}
      onJump={(id) => setQ((p) => jump(p, id))} onRemove={(i) => setQ((p) => removeFromQueue(p, i))} onSkip={(id) => setQ((p) => removeFromList(p, id))} onMove={(a, b) => setQ((p) => moveInQueue(p, a, b))} onDrop={encolarSoltados} onClear={() => setQ((p) => clearQueue(p))} />
  )

  return (
    <div className="player">
      <audio
        ref={audio}
        // con "bit perfect" prendido suena mpv: lo que avise este <audio> (apagado) no cuenta
        onPlay={() => !bp.active && sono(true)}
        onPause={(e) => !bp.active && pausaDelAudio(e.currentTarget)}
        onEnded={() => !bp.active && goNext(false)}
        onTimeUpdate={(e) => !bp.active && setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => { if (bp.active) return; if (Number.isFinite(e.currentTarget.duration)) setTotal(e.currentTarget.duration); setState((s) => (s === 'error' ? 'idle' : s)) }}
        onPlaying={() => !bp.active && setState('idle')}
        onError={() => !bp.active && setState('error')}
      />
      {/* antes que la barra: con el Tab se pasa primero por la pantalla */}
      {expanded && <Escuchando track={track} cover={cover} time={time} total={total} calidad={calidad} pulso={pulso} onda={ondaBar(true)}
        suena={playing} onPausa={toggle} onSiguiente={() => goNext(true)} otros={<>{anterior}{azar}{repetir}</>} volumen={volumen} cola={cola(true)} onOpenTrack={onOpenTrack} />}
      {/* tocar lo que suena abre Escuchando (el autor, 28/10); ya ahí no hace nada ni lo parece (la persona 2 entraba y salía 15 veces, 01/11) */}
      <div className={`player-tema${tocable ? ' abre' : ''}`} role={tocable ? 'button' : undefined} tabIndex={tocable ? 0 : undefined} title={track ? (tocable ? T.grande : undefined) : tocable ? T.escucharElegido : undefined}
        onClick={() => tocar()} onKeyDown={(e) => { if (tocable && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); tocar() } }}>
        {track && cover ? <img className="player-cover" src={cover} alt="" />
          : d ? <div className="player-cover sin" style={{ background: colorDe(d.artist || d.title) }}>{iniciales(d.artist || d.title)}</div>
          : <div className="player-cover vacia" />}
        <div className="player-info">
          {d && track ? <><b title={d.title}>{d.title}</b><span className="muted" title={d.artist}>{d.artist}{desde}</span></>
            : idle ? <span className="muted">{T.elegi}</span> : <span className="muted">{T.cargando}</span>}
          {state === 'loading' && track && <span className="muted small">{T.cargando}</span>}
          {state === 'error' && <span className="error small">{sigueSolo ? T.noSePudo : T.noSePudoQuieto}</span>}
        </div>
      </div>
      {/* con Escuchando abierto, los controles, la línea de tiempo, la calidad y el volumen ya están en grande: acá no se repiten (el autor, 01/11) */}
      {!expanded && <div className="player-ctl">
        {azar}{anterior}
        <button className="play" onClick={toggle} disabled={idle && !selected} title={T.playPausa}><Icon name={playing ? 'pause' : 'play'} size={17} /></button>
        <button className="pbtn" onClick={() => goNext(true)} disabled={idle} title={T.siguiente}><Icon name="next" size={17} /></button>
        {repetir}
      </div>}
      {!expanded && <div className="player-linea"><span className="time num">{duration(time) || '0:00'}</span>{ondaBar(false)}<span className="time num">{duration(total) || '0:00'}</span></div>}
      <div className="player-der">
        {/* el botón del volumen parejo va primero acá, cuando esté su motor */}
        {!expanded && <>{calidad}{pulso}<span className="player-vol">{volumen}</span></>}
        <button className={`pbtn ${panel === 'salida' ? 'on' : ''}`} onClick={salida} title={T.salida} aria-label={T.salida}><Icon name="headphones" size={16} /></button>
        {!expanded && <button key={latido} className={`pbtn ${panel === 'cola' ? 'on' : ''}${latido ? ' pbtn-latido' : ''}${arrastrando ? ' pbtn-soltable' : ''}`} onClick={() => setPanel((p) => (p === 'cola' ? null : 'cola'))} title={T.cola} aria-label={T.colaAria}
          {...soltarEnCola(encolarSoltados)}>
          <Icon name="queue" size={16} />{q.upNext.length > 0 && <span className="pbtn-n num">{q.upNext.length}</span>}
        </button>}
        {expanded && <button className="pbtn on" onClick={() => onExpand?.(false)} title={T.volver} aria-label={T.volver}><Icon name="expand" size={16} /></button>}
      </div>

      {/* la cola y la salida van en la columna de los avisos (App.tsx): los cartelitos se apilan arriba en vez de taparlas */}
      {enLaColumna(<>{panel === 'cola' && !expanded && cola(false)}
        {panel === 'salida' && (
          <div className="player-pop" role="dialog" aria-label={T.salida}>
            <button className="close" onClick={() => setPanel(null)} title={T.cerrar}><Icon name="close" size={14} /></button>
            <AudioOutput />
          </div>
        )}</>)}
    </div>
  )
}
