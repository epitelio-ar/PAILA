// Pantalla Géneros (MASTERPLAN-3, punto 4; parte propia de Ordenar desde el 13/12, D189): arriba, la franja de internet (Discogs,
// cuánto falta, buscar y cancelar); abajo, el género propuesto para cada tema (con de dónde salió, varios por tema) y
// "misma cosa, escrita distinto". Todo va a Cambios pendientes.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ocultosTildados, useTope } from './ListaLarga'
import type { GenreLevel, GenreProposal, GenreReport, GenresStatus } from '@paila/shared/types'
import type { PageKey } from './nav'
import { useAlCambiarCambios } from './hooks/useChanges'
import { useJob } from './jobs'
import { FranjaInternet } from './FranjaInternet'
import { n } from './format'
import { toast } from './toast'
import { Aviso, Boton, Cabecera, Casilla, Info, Pildora } from '@paila/diseno'
import { textos, cant } from '@paila/shared/idioma'
import { TemaFicha } from './ficha'
import { Icon } from './icons'
import Atribucion from './Atribucion'

const clean = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')
const T = textos({
  disco: { es: 'El disco', en: 'The album' },
  tipQue: {
    es: 'El género que va en el tag de cada tema (lo leen Rekordbox, el celular, la compu). PAILA propone uno, el principal, de una lista de géneros conocidos, juntando lo que dicen Discogs y MusicBrainz. Si los otros temas del mismo disco ya tienen un género parejo, propone ese. Si internet trajo más de uno, podés sumarle los otros: en la lista de temas, las carpetas y los programas de DJ se ve el principal; todos, en la ficha del tema.',
    en: 'The genre that goes in the tag of each track (Rekordbox, your phone and your computer read it). PAILA suggests one, the main one, from a list of known genres, combining what Discogs and MusicBrainz say. If the other tracks on the same album already share a genre, it suggests that one. If the internet brought more than one, you can add the others: the track list, the folders and DJ programs show the main one; all of them show in the track details.',
  },
  tipNivel: {
    es: 'Como tu biblioteca: en cada familia usa lo que vos ya usás (si el rock lo tenés como "Rock" a secas, propone Rock; si la electrónica la tenés por estilo, propone Techno o Deep House). Estilo es lo más preciso (Deep House, Cumbia, Rock Nacional). Género general es lo más grueso (Electronic, Latin, Rock). Podés mirar los tres antes de proponer.',
    en: 'Like your library: in each family it uses what you already use (if your rock is just "Rock", it suggests Rock; if your electronic music is by style, it suggests Techno or Deep House). Style is the most precise (Deep House, Cumbia, Rock Nacional). General genre is the broadest (Electronic, Latin, Rock). You can look at all three before suggesting.',
  },
  tipConf: {
    es: 'Alta: varios discos de Discogs coinciden, o el resto del disco ya lo tiene. Media: un solo disco, o dos géneros parejos. Lo de confianza media viene destildado.',
    en: 'High: several Discogs releases agree, or the rest of the album already has it. Medium: a single release, or two similar genres. Medium ones come unticked.',
  },
  tipEscritura: {
    es: 'Temas con el mismo género escrito de otra forma (mayúsculas, acentos o signos: "rock" y "Rock"). Se propone la forma que más usás. Nunca cambia un género por otro ("Rap" no pasa a "Hip-Hop").',
    en: 'Tracks with the same genre written another way (capitals, accents or symbols: "rock" and "Rock"). It suggests the form you use most. It never swaps one genre for another ("Rap" does not become "Hip-Hop").',
  },
  propusieron: { es: (k: string) => `${k} ${k === '1' ? 'cambio de género quedó' : 'cambios de género quedaron'} para aplicar: ${k === '1' ? 'revisalo' : 'revisalos'} arriba y apretá Aplicar.`, en: (k: string) => `${k} ${k === '1' ? 'genre change is' : 'genre changes are'} ready to apply: review ${k === '1' ? 'it' : 'them'} at the top and press Apply.` },
  retenidos: {
    es: (k: string) => ` ${k} ${k === '1' ? 'quedó' : 'quedaron'} para mirar a mano en Nombres y tags: ese dato ya lo había puesto otra herramienta (o vos, a mano).`,
    en: (k: string) => ` ${k} ${k === '1' ? 'was' : 'were'} left to check by hand in Names and tags: that field had already been set by another tool (or by you, by hand).`,
  },
  titulo: { es: 'Géneros', en: 'Genres' },
  sub: { es: 'El género de los temas que no lo tienen, desde internet. Nada cambia hasta que apliques.', en: 'The genre of tracks that have none, from the internet. Nothing changes until you apply.' },
  que: { es: 'Géneros', en: 'Genres' },
  info: { es: 'Solo se envía el artista y el título. Discogs necesita clave.', en: 'Only the artist and the title are sent. Discogs needs a key.' },
  p1: { es: 'PAILA propone ', en: 'PAILA suggests ' },
  p2: { es: 'un género principal', en: 'a main genre' },
  p3: { es: ' por tema (y podés sumarle los otros que encontró), juntando los estilos de ', en: ' per track (and you can add the others it found), combining the styles from ' },
  p4: { es: ' (los discos donde está el tema) y lo que dice ', en: ' (the albums the track is on) and what ' },
  p5: { es: '. Solo para los temas ', en: ' says. Only for tracks ' },
  p6: { es: 'sin género', en: 'with no genre' },
  p7: { es: ' o con uno que no dice nada ("Other", "Unknown"):', en: ' or with one that says nothing ("Other", "Unknown"):' },
  p8: { es: 'lo que ya tiene género no se toca', en: 'whatever already has a genre is left alone' },
  p9: { es: ', y tampoco lo que cambiaste a mano. Solo se envía el artista y el título. Todo se suma a lo que vas a aplicar, para que lo veas antes.', en: ', and so is whatever you changed by hand. Only the artist and the title are sent. Everything is added to what you are going to apply, so you see it first.' },
  hacenFaltaClaves: { es: 'Falta la clave de Discogs.', en: 'The Discogs key is missing.' },
  irConfig: { es: 'Ir a Configuración', en: 'Go to Settings' },
  sinGeneroBuscar: { es: ' temas sin género', en: ' tracks with no genre' },
  falta: { es: ' · faltan: ', en: ' · left: ' },
  busquedasTxt: { es: ' búsquedas', en: ' searches' },
  unos: { es: (m: number) => ` (unos ${m} min; podés cambiar de pantalla, cancelar y retomar)`, en: (m: number) => ` (about ${m} min; you can switch screens, cancel and pick it up again)` },
  verEnDiscogs: { es: 'Ver en Discogs de dónde sale (Data provided by Discogs)', en: 'See where it comes from on Discogs (Data provided by Discogs)' },
  tipDiscogs: { es: 'Los estilos de los discos donde está el tema. Necesita clave.', en: 'The styles of the albums the track is on. Needs a key.' },
  sinClave: { es: 'sin clave', en: 'no key' },
  faltan: { es: (k: string) => `faltan ${k}`, en: (k: string) => `${k} left` },
  listo: { es: 'listo', en: 'done' },
  busquedas: { es: 'búsquedas de géneros', en: 'genre searches' },
  buscando: { es: 'Buscando…', en: 'Searching…' },
  buscar: { es: (k: string) => `Buscar géneros${k ? ` (${k} búsquedas)` : ''}`, en: (k: string) => `Look up genres${k ? ` (${k} searches)` : ''}` },
  detalle: { es: 'Detalle', en: 'Detail' },
  nivBib: { es: 'Como tu biblioteca', en: 'Like your library' },
  nivEstilo: { es: 'Estilo', en: 'Style' },
  nivGen: { es: 'Género general', en: 'General genre' },
  resumen: {
    es: (p: number, e: number, g: number) => `${n(p)} propuestas · ${n(g)} ya tienen género (no se tocan)`,
    en: (p: number, e: number, g: number) => `${cant(p, 'suggestion', 'suggestions')} · ${n(g)} already have a genre (left alone)`,
  },
  aMano: { es: (k: number) => ` · ${n(k)} los cambiaste a mano (no se tocan)`, en: (k: number) => ` · ${n(k)} you changed by hand (left alone)` },
  todos: { es: 'Todos', en: 'All' },
  proponer: { es: (k: number) => `Sumar ${n(k)} géneros a lo que vas a aplicar`, en: (k: number) => `Add ${k === 1 ? '1 genre' : `${n(k)} genres`} to what you are going to apply` },
  seguroTip: { es: 'Solo los de confianza alta', en: 'Only the high-confidence ones' },
  tildarSeguro: { es: 'Tildar lo seguro', en: 'Tick the sure ones' },
  tildarTodo: { es: 'Tildar todo', en: 'Tick all' },
  destildarTodo: { es: 'Destildar todo', en: 'Untick all' },
  colTema: { es: 'Tema', en: 'Track' },
  colAhora: { es: 'Ahora', en: 'Now' },
  colPropone: { es: 'Se propone', en: 'Suggested' },
  colDeDonde: { es: 'De dónde sale', en: 'Where it comes from' },
  colConf: { es: 'Confianza', en: 'Confidence' },
  tildadoTip: { es: 'Tildado = se propone este género', en: 'Ticked = this genre is suggested' },
  tambienMay: { es: 'También', en: 'Also' },
  tambien: { es: 'también', en: 'also' },
  sumarOtroTip: {
    es: (g: string) => `Sumar "${g}" a este tema, después del principal. En la lista de temas, las carpetas y los programas de DJ se ve el principal; todos, en la ficha del tema.`,
    en: (g: string) => `Add "${g}" to this track, after the main one. The track list, the folders and DJ programs show the main one; all of them show in the track details.`,
  },
  sacarOtroTip: { es: (g: string) => `Sacar "${g}": queda solo lo demás`, en: (g: string) => `Remove "${g}": only the rest stays` },
  conOtros: { es: 'Sumar los otros géneros', en: 'Add the other genres' },
  conOtrosTip: {
    es: 'A cada tema tildado le suma los otros géneros que trajo internet, después del principal (el que se ve en la lista).',
    en: 'Adds the other genres the internet brought to every ticked track, after the main one (the one the list shows).',
  },
  sinOtros: { es: 'Solo el principal', en: 'Only the main one' },
  alta: { es: 'alta', en: 'high' },
  media: { es: 'media', en: 'medium' },
  mismaCosa: { es: 'Misma cosa, escrita distinto', en: 'Same thing, written differently' },
  tema: { es: 'tema', en: 'track' },
  temas: { es: 'temas', en: 'tracks' },
  proponerEscritura: { es: (k: string) => `Sumar ${k} ${k === '1' ? 'cambio' : 'cambios'} de escritura a lo que vas a aplicar`, en: (k: string) => `Add ${k} spelling ${k === '1' ? 'change' : 'changes'} to what you are going to apply` },
  revisarProp: { es: (k: string) => `Revisar ${k} propuestas`, en: (k: string) => `Review ${k} suggestions` },
  ocultarProp: { es: 'Ocultar las propuestas', en: 'Hide the suggestions' },
  nadaRevisar: { es: 'Todavía no hay géneros para revisar. Buscalos arriba, en «Desde internet».', en: 'There are no genres to review yet. Look them up above, in "From the internet".' },
})
const SOURCE: Record<GenreProposal['sources'][number], string> = { discogs: 'Discogs', musicbrainz: 'MusicBrainz', disco: T.disco }
const CONF: Record<string, string> = { get alta() { return T.alta }, get media() { return T.media } }

export default function Genres({ onStaged, onGo }: { onStaged: () => void; onGo: (p: PageKey) => void }) {
  const job = useJob('genres')
  const [st, setSt] = useState<GenresStatus | null>(null)
  const [level, setLevel] = useState<GenreLevel>('biblioteca')
  const [rep, setRep] = useState<GenreReport | null>(null)
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [spell, setSpell] = useState<Set<string>>(new Set())
  // los otros géneros que se suman a cada tema (varios géneros por tema, decisión del 13/11)
  const [otros, setOtros] = useState<Map<number, Set<string>>>(new Map())
  const [only, setOnly] = useState<string>('')
  const [msg, setMsg] = useState<string | null>(null)
  const seen = useRef(new Set<number>())
  const [abierto, setAbierto] = useState(false)

  const refresh = useCallback(async (lv: GenreLevel) => {
    setSt(await window.paila.genresStatus())
    const r = await window.paila.genresReport(lv)
    setRep(r)
    // los temas nuevos entran con lo seguro tildado (confianza alta); lo que ya estaba conserva lo que elegiste
    setPicked((prev) => {
      const s = new Set(prev)
      for (const p of r.proposals) { if (seen.current.has(p.fileId)) continue; seen.current.add(p.fileId); if (p.conf === 'alta') s.add(p.fileId) }
      return s
    })
  }, [])
  useEffect(() => { refresh(level).catch((e) => setMsg(clean(e))) }, [refresh, level])
  useEffect(() => { if (!job?.running) return; const t = setInterval(() => { refresh(level).catch(() => {}) }, 10000); return () => clearInterval(t) }, [job?.running, refresh, level])
  const was = useRef(false)
  useEffect(() => { if (was.current && !job?.running) refresh(level).catch(() => {}); was.current = !!job?.running }, [job?.running, refresh, level])

  useAlCambiarCambios(() => { refresh(level).catch(() => {}) })
  const run = () => { setMsg(null); window.paila.genresRun(false).catch((e) => setMsg(clean(e))) }
  const list = useMemo(() => (rep?.proposals ?? []).filter((p) => !only || p.genre === only), [rep, only])
  const counts = useMemo(() => { const m = new Map<string, number>(); for (const p of rep?.proposals ?? []) m.set(p.genre, (m.get(p.genre) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]) }, [rep])
  // con un género elegido arriba, se propone solo lo que está a la vista
  const chosenIds = useMemo(() => list.filter((p) => picked.has(p.fileId)).map((p) => p.fileId), [list, picked])
  const chosen = chosenIds.length
  const { tope, Mas } = useTope()
  const spellCount = (rep?.spelling ?? []).filter((s) => spell.has(s.from)).reduce((a, s) => a + s.ids.length, 0)
  const setAll = (mode: 'safe' | 'all' | 'none') => setPicked(new Set(mode === 'none' ? [] : list.filter((p) => mode === 'all' || p.conf === 'alta').map((p) => p.fileId)))
  const toggle = (id: number, on: boolean) => setPicked((s) => { const t = new Set(s); on ? t.add(id) : t.delete(id); return t })
  // sumar un género lo tilda: lo sumado se propone junto con el principal
  const toggleOtro = (id: number, g: string) => {
    setOtros((m) => { const t = new Map(m), s = new Set(t.get(id)); s.has(g) ? s.delete(g) : s.add(g); s.size ? t.set(id, s) : t.delete(id); return t })
    if (!otros.get(id)?.has(g)) toggle(id, true)
  }
  const conOtrosTodos = list.some((p) => picked.has(p.fileId) && p.others.length && (otros.get(p.fileId)?.size ?? 0) < p.others.length)
  const sumarOtros = () => setOtros((m) => {
    const t = new Map(m)
    for (const p of list) { if (!picked.has(p.fileId) || !p.others.length) continue; conOtrosTodos ? t.set(p.fileId, new Set(p.others)) : t.delete(p.fileId) }
    return t
  })
  const hayOtros = list.some((p) => picked.has(p.fileId) && p.others.length > 0)

  const stage = async (what: 'genres' | 'spelling') => {
    try {
      const sumados = Object.fromEntries(chosenIds.filter((id) => otros.get(id)?.size).map((id) => [id, [...otros.get(id)!]]))
      const k = await window.paila.genresStage(what === 'genres' ? chosenIds : [], level, what === 'spelling' ? [...spell] : [], what === 'genres' ? sumados : {})
      toast(T.propusieron(n(k.staged)) + (k.held ? T.retenidos(n(k.held)) : ''))
      if (what === 'spelling') setSpell(new Set()); else setPicked((s) => new Set([...s].filter((id) => !chosenIds.includes(id))))
      onStaged()
      await refresh(level)
    } catch (e) { setMsg(clean(e)) }
  }
  const left = st ? st.left.discogs : 0
  const noKeys = st && !st.keys.discogs
  return (<div className="page">
    {/* la explicación larga va en «Cómo funciona», como en las demás pantallas (antes era además un ⓘ pegado al título; 13/12) */}
    <Cabecera nivel={2} titulo={T.titulo} sub={T.sub} ayuda={<><p className="muted small">{T.tipQue}</p><p className="muted small">
      {T.p1}<b>{T.p2}</b>{T.p3}<b>Discogs</b>{T.p4}<b>MusicBrainz</b>{T.p5}<b>{T.p6}</b>{T.p7}
      {' '}<b>{T.p8}</b>{T.p9}
    </p></>} />
    {msg && <Aviso>{msg}</Aviso>}
    {noKeys && <Aviso tone="atencion">{T.hacenFaltaClaves} <button className="link" onClick={() => onGo('settings')}>{T.irConfig}</button></Aviso>}
    <FranjaInternet que={T.que} info={T.info} job={job ?? undefined} jobKey="genres" unidad={T.busquedas}
      fuentes={st ? [
        { nombre: 'Discogs', texto: !st.keys.discogs ? T.sinClave : st.left.discogs ? T.faltan(n(st.left.discogs)) : T.listo, como: !st.keys.discogs ? 'apagada' : st.left.discogs ? 'falta' : 'listo', tip: T.tipDiscogs },
      ] : []}
      resumen={st && <><b>{n(st.tracks)}</b>{T.sinGeneroBuscar}{!noKeys && <>{T.falta}<b>{n(left)}</b></>}{left > 0 && <span className="muted">{T.unos(st.minutes)}</span>}</>}
      buscar={{ texto: job?.running ? T.buscando : T.buscar(left ? n(left) : ''), deshabilitado: !st || !!noKeys || left === 0, onClick: run }}
      onClaves={() => onGo('settings')}>
      {rep && rep.proposals.length + rep.spelling.length > 0 && <Boton variant={abierto ? 'ghost' : 'primary'} onClick={() => setAbierto(!abierto)}>{abierto ? T.ocultarProp : T.revisarProp(n(rep.proposals.length + rep.spelling.length))}</Boton>}
    </FranjaInternet>

    {rep && (rep.proposals.length > 0 || rep.spelling.length > 0) && (<>
      {abierto && (<>
      <div className="row" style={{ marginTop: 10 }}>
        <span className="small">{T.detalle} <Info tip={T.tipNivel} /></span>
        <Casilla tipo="radio" checked={level === 'biblioteca'} onChange={() => { setLevel('biblioteca'); setOnly('') }} label={T.nivBib} />
        <Casilla tipo="radio" checked={level === 'estilo'} onChange={() => { setLevel('estilo'); setOnly('') }} label={T.nivEstilo} />
        <Casilla tipo="radio" checked={level === 'general'} onChange={() => { setLevel('general'); setOnly('') }} label={T.nivGen} />
      </div>
      <div className="muted small">{T.resumen(rep.proposals.length, rep.empty, rep.withGenre)}{rep.handTouched ? T.aMano(rep.handTouched) : ''}</div>
      <Atribucion discogs={rep.proposals.some((p) => p.sources.includes('discogs'))} />
      {counts.length > 1 && (
        <div className="names-src">
          <button className={`pill ${!only ? 'pill-accent' : ''}`} style={{ marginLeft: 0 }} onClick={() => setOnly('')}>{T.todos}</button>
          {counts.slice(0, 8).map(([g, k]) => <button key={g} className={`pill ${only === g ? 'pill-accent' : ''}`} style={{ marginLeft: 0 }} onClick={() => setOnly(only === g ? '' : g)}>{g} · {n(k)}</button>)}
        </div>
      )}
      {rep.proposals.length > 0 && (<>
        <div className="actionbar">
          <Boton disabled={!chosen} onClick={() => stage('genres')}>{T.proponer(chosen)}</Boton>
          <Boton variant="ghost" size="sm" onClick={() => setAll('safe')} title={T.seguroTip}>{T.tildarSeguro}</Boton>
          <Boton variant="ghost" size="sm" onClick={() => setAll('all')}>{T.tildarTodo}</Boton>
          <Boton variant="ghost" size="sm" onClick={() => setAll('none')}>{T.destildarTodo}</Boton>
          {hayOtros && <Boton variant="ghost" size="sm" onClick={sumarOtros} title={T.conOtrosTip}>{conOtrosTodos ? T.conOtros : T.sinOtros}</Boton>}
        </div>
        <div className="mb-table">
          <div className="mb-row gen-row mb-head"><span /><span>{T.colTema}</span><span>{T.colAhora}</span><span>{T.colPropone}</span><span>{T.colDeDonde}</span><span>{T.colConf} <Info tip={T.tipConf} /></span></div>
          {list.slice(0, tope).map((p) => (
            <div key={p.fileId} className="mb-row gen-row">
              <input type="checkbox" checked={picked.has(p.fileId)} onChange={(e) => toggle(p.fileId, e.target.checked)} title={T.tildadoTip} />
              <span className="mb-song"><TemaFicha id={p.fileId} title={p.rel}><b>{p.title}</b></TemaFicha><br /><span className="muted small">{p.artist}</span></span>
              <span className="muted">{p.current ?? '—'}</span>
              <label className={`mb-new ${picked.has(p.fileId) ? 'on' : ''}`} title={[p.genre, ...(otros.get(p.fileId) ?? [])].join('; ')}><input type="checkbox" hidden checked={picked.has(p.fileId)} onChange={(e) => toggle(p.fileId, e.target.checked)} /><span>{p.genre}{[...(otros.get(p.fileId) ?? [])].map((g) => <span key={g} className="muted">; {g}</span>)}</span></label>
              <span className="small mb-song" title={p.why}>{p.sources.map((s, i) => <Fragment key={s}>{i > 0 && ' + '}{s === 'discogs'
                  // Discogs pide enlazar a la página de sus datos: la búsqueda de ese tema (salen de varias ediciones)
                  ? <button type="button" className="link small" title={T.verEnDiscogs} onClick={() => void window.paila.onlineAbrirDiscogs({ buscar: [p.artist, p.title].filter(Boolean).join(' ') })}>{SOURCE[s]}</button>
                  : SOURCE[s]}</Fragment>)}
                {p.others.length > 0 && <span className="gen-otros"><span className="muted">{T.tambien}</span>{p.others.map((g) => {
                  const on = !!otros.get(p.fileId)?.has(g)
                  return <button key={g} type="button" className={`pill ${on ? 'pill-accent' : ''}`} aria-pressed={on} title={on ? T.sacarOtroTip(g) : T.sumarOtroTip(g)} onClick={() => toggleOtro(p.fileId, g)}><Icon name={on ? 'check' : 'plus'} size={11} className="ic-inline" /> {g}</button>
                })}</span>}
              </span>
              <span><Pildora tone={p.conf === 'alta' ? 'ok' : 'atencion'}>{CONF[p.conf]}</Pildora></span>
            </div>
          ))}
        </div>
        <Mas total={list.length} tildados={ocultosTildados(list, tope, (p) => picked.has(p.fileId))} />
      </>)}

      {rep.spelling.length > 0 && (<>
        <h4>{T.mismaCosa} <Info tip={T.tipEscritura} /></h4>
        <div className="listbox">
          {rep.spelling.map((s) => (
            <label key={s.from} className="listbox-row choice small">
              <input type="checkbox" checked={spell.has(s.from)} onChange={(e) => setSpell((x) => { const t = new Set(x); e.target.checked ? t.add(s.from) : t.delete(s.from); return t })} />
              <span className="choice-body">"{s.from}" → <b>"{s.to}"</b> <span className="muted">({cant(s.ids.length, T.tema, T.temas)})</span></span>
            </label>
          ))}
        </div>
        <div className="row"><Boton variant="ghost" disabled={!spellCount} onClick={() => stage('spelling')}>{T.proponerEscritura(n(spellCount))}</Boton></div>
      </>)}
      </>)}
    </>)}
    {rep && rep.proposals.length === 0 && rep.spelling.length === 0 && st && st.tracks > 0 && <p className="muted">{T.nadaRevisar}</p>}
  </div>)
}
