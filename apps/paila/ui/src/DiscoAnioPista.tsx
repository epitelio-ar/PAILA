// «Disco, año y pista», la segunda pestaña de Nombres y tags (D189, 13/12; antes, la tercera sección de «Completar desde internet»):
// con MusicBrainz, el álbum, el año, el género y el número de pista que le faltan a cada tema. Primero por el código de grabación que
// trae el archivo, después por el sonido (con clave de AcoustID) y por el nombre (D227). Arriba, la franja de internet; abajo,
// lo encontrado (lo seguro tildado, lo dudoso sin tildar). Solo completa lo vacío; la excepción es el año original de un tema que ya
// tiene uno más nuevo (una reedición), que se ofrece como corrección sin tildar (D137). Todo se propone como cambios pendientes.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ocultosTildados, useTope } from './ListaLarga'
import type { MbProposal, MbStatus } from '@paila/shared/types'
import type { PageKey } from './nav'
import { useAlCambiarCambios } from './hooks/useChanges'
import { useJob } from './jobs'
import { n } from './format'
import { toast } from './toast'
import { Aviso, Boton, Info, Pildora } from '@paila/diseno'
import { partesAnioOriginal, tipAnioOriginal } from '@paila/shared/anio-original'
import { FranjaInternet } from './FranjaInternet'
import { textos } from '@paila/shared/idioma'
import { TemaFicha } from './ficha'
import AvisoAcoustid from './AvisoAcoustid'
import { desacuerdoTexto } from '@paila/shared/version-grabacion'

const T = textos({
  album: { es: 'Álbum', en: 'Album' },
  year: { es: 'Año', en: 'Year' },
  genre: { es: 'Género', en: 'Genre' },
  track: { es: 'N.º', en: 'No.' },
  trackTip: { es: 'El número del tema en el disco (la pista)', en: 'The number of the track on the album' },
  dudosoTip: { es: 'No es seguro: puede ser de otra versión del tema o de otra edición del disco, o el número choca con otro tema. Miralo antes de tildarlo.', en: 'Not certain: it may be from another version of the track or another edition of the album, or the number clashes with another track. Check it before ticking it.' },
  seAgregaTip: { es: 'Se va a agregar. Destildá para no agregarlo.', en: 'It will be added. Untick to leave it out.' },
  noSeAgregaTip: { es: 'No se va a agregar. Tildá para agregarlo.', en: 'It will not be added. Tick to add it.' },
  seAgrega: { es: 'se agrega', en: 'will add' },
  yaTieneTip: { es: 'Ya lo tenía: no se toca', en: 'It already had it: left alone' },
  seCorrigeTip: { es: 'Se va a cambiar el año por el original. Destildá para dejar el tuyo.', en: 'The year will be changed to the original one. Untick to keep yours.' },
  noSeCorrigeTip: { es: 'Queda tu año. Tildá para cambiarlo por el original.', en: 'Your year stays. Tick to change it to the original one.' },
  yaTiene: { es: 'ya tiene', en: 'already has' },
  propusieron: { es: (k: string) => `${k} ${k === '1' ? 'cambio quedó' : 'cambios quedaron'} para aplicar: ${k === '1' ? 'revisalo' : 'revisalos'} y apretá Aplicar.`, en: (k: string) => `${k} ${k === '1' ? 'change is' : 'changes are'} ready to apply: review ${k === '1' ? 'it' : 'them'} and press Apply.` },
  retenidos: {
    es: (k: string) => ` ${k} ${k === '1' ? 'quedó' : 'quedaron'} para mirar a mano en la pestaña «Nombres»: ese dato ya lo había puesto otra herramienta (o vos, a mano).`,
    en: (k: string) => ` ${k} ${k === '1' ? 'was' : 'were'} left to check by hand in the "Names" tab: that field had already been set by another tool (or by you, by hand).`,
  },
  que: { es: 'Disco, año y pista', en: 'Album, year and track number' },
  info: {
    es: 'PAILA consulta MusicBrainz (una base de datos musical abierta; y Deezer, si lo tenés prendido, solo para saber el nombre oficial de un código que MusicBrainz no conoce) para completar el álbum, el año, el género y el número de pista de los temas que ya tienen artista y título. Busca por el código de grabación que trae el archivo, por el sonido (con tu clave de AcoustID) y por el nombre, y junta lo que encuentra: el código dice qué grabación es, no de qué disco es tu copia. Solo se envía ese código, o el artista, el título y la duración de cada tema: nunca el nombre del archivo. Completa lo que está vacío; si el año que tiene un tema es de una reedición, ofrece el original sin tildar. Nunca pisa un tag sin que lo tildes.',
    en: 'PAILA checks MusicBrainz (an open music database; and Deezer, if you have it on, only to learn the official name behind a code MusicBrainz does not know) to fill in the album, the year, the genre and the track number of tracks that already have an artist and a title. It looks them up by the recording code the file carries, by sound (with your AcoustID key) and by name, and puts together what it finds: the code says which recording it is, not which album your copy is from. Only that code, or the artist, the title and the length of each track are sent: never the file name. It fills in what is empty; if a track\'s year is from a reissue, it offers the original one unticked. It never overwrites a tag unless you tick it.',
  },
  unosMin: { es: (m: number) => ` (unos ${m} min; podés cambiar de pantalla, cancelar y retomar)`, en: (m: number) => ` (about ${m} min; you can switch screens, cancel and pick it up again)` },
  fuenteMb: { es: 'Un pedido por segundo, sin clave. Lo ya buscado no se vuelve a pedir.', en: 'One request per second, no key needed. What was already searched is not asked for again.' },
  codigoF: { es: 'Traen código', en: 'With a code' },
  codigoN: { es: (k: string) => `${k} ${k === '1' ? 'tema' : 'temas'}`, en: (k: string) => `${k} ${k === '1' ? 'track' : 'tracks'}` },
  codigoTip: {
    es: 'Cuántos de los temas por completar traen su código de grabación (ISRC). No dice que ya estén resueltos: se buscan primero por ese código, sin ninguna clave, y después como los demás.',
    en: 'How many of the tracks to fill in carry their recording code (ISRC). It does not mean they are already found: they are looked up by that code first, with no key, and then like the rest.',
  },
  sonidoF: { es: 'Por el sonido', en: 'By sound' },
  prendido: { es: 'prendido', en: 'on' },
  apagado: { es: 'apagado', en: 'off' },
  sonidoSi: { es: 'Los temas se reconocen por cómo suenan (AcoustID) y, si no, por el nombre.', en: 'Tracks are recognized by how they sound (AcoustID) and, failing that, by name.' },
  sonidoNo: {
    es: 'Falta tu clave de AcoustID: los temas se buscan por el nombre (y por su código, los que lo traen), que acierta la canción pero no siempre la versión. Se carga en Configuración → Internet.',
    en: 'Your AcoustID key is missing: tracks are looked up by name (and by their code, those that carry one), which gets the song right but not always the version. Add it in Settings → Internet.',
  },
  sinSonido: {
    es: (cod: string, resto: string) => `Sin clave de AcoustID no se reconoce por el sonido: ${cod} ${cod === '1' ? 'tema se busca' : 'temas se buscan'} por su código de grabación y por el nombre, y ${resto === '1' ? 'el otro' : `los otros ${resto}`}, solo por el nombre.`,
    en: (cod: string, resto: string) => `With no AcoustID key nothing is recognized by sound: ${cod} ${cod === '1' ? 'track is' : 'tracks are'} looked up by recording code and by name, and the other ${resto === '1' ? 'one' : resto}, by name only.`,
  },
  sinSonidoNiCodigo: {
    es: 'Sin clave de AcoustID no se reconoce por el sonido, y ninguno de estos temas trae código de grabación: se buscan solo por el nombre.',
    en: 'With no AcoustID key nothing is recognized by sound, and none of these tracks carries a recording code: they are looked up by name only.',
  },
  todosConCodigo: { es: 'Sin clave de AcoustID no se reconoce por el sonido. Todos estos temas traen código de grabación: se buscan por él y por el nombre.', en: 'With no AcoustID key nothing is recognized by sound. All these tracks carry a recording code: they are looked up by it and by name.' },
  porCodigo: { es: 'el código confirma', en: 'code confirms' },
  parecida: { es: 'código: parecida', en: 'code: similar' },
  porDeezer: { es: 'código, con Deezer', en: 'code, via Deezer' },
  noCoincide: { es: 'código: no coincide', en: 'code: mismatch' },
  soloCodigo: { es: 'solo por código', en: 'code only' },
  porCodigoTip: { es: 'MusicBrainz tiene una grabación con el código del archivo, y es la misma grabación que se encontró por el sonido o por el nombre (o la misma toma en otra edición). El disco y el año se eligieron igual que sin código.', en: "MusicBrainz has a recording with the file's code, and it is the same recording that was found by sound or by name (or the same take in another edition). The album and the year were chosen the same way as without a code." },
  soloCodigoTip: { es: 'Solo se encontró por el código del archivo: el disco y el año son los de esa grabación, que puede ser una reedición o una recopilación. Nada va tildado.', en: "Found by the file's code only: the album and the year are those of that recording, which may be a reissue or a compilation. Nothing is ticked." },
  desacuerdoTip: { es: 'El código apunta a otra grabación que la que encontró el otro camino. Lo que se propone sale del otro camino, y nada va tildado: fijate cuál es la tuya.', en: 'The code points to a different recording than the one the other route found. What is offered comes from the other route, and nothing is ticked: check which one is yours.' },
  parecidaTip: { es: 'La grabación del código se llama parecido, no igual: puede ser otra versión, o el código puede estar mal puesto. Nada va tildado.', en: 'The recording behind the code has a similar name, not the same: it may be another version, or the code may be wrong. Nothing is ticked.' },
  porDeezerTip: { es: 'MusicBrainz no tiene el código del archivo. Deezer sí, con este nombre, y con ese nombre se encontró en MusicBrainz.', en: "MusicBrainz does not have the file's code. Deezer does, under this name, and that name was then found on MusicBrainz." },
  variasTip: { es: 'Ese código está en dos versiones (por ejemplo, mono y estéreo): mirá cuál es la tuya antes de tildar', en: 'That code is on two versions (for example, mono and stereo): check which one is yours before ticking' },
  encontrada: { es: 'Por el código: ', en: 'Found by code: ' },
  encontradaDeezer: { es: 'En Deezer: ', en: 'On Deezer: ' },
  faltanF: { es: (k: string) => `faltan ${k}`, en: (k: string) => `${k} left` },
  listoF: { es: 'listo', en: 'done' },
  tapasAca: { es: 'Las tapas se buscan en un solo lugar:', en: 'Covers are looked up in one place only:' },
  irTapas: { es: 'Tapas', en: 'Covers' },
  tienenArtista: { es: ' temas por completar · buscados: ', en: ' tracks to fill in · searched: ' },
  conError: { es: (k: string) => ` (${k} con error)`, en: (k: string) => ` (${k} with errors)` },
  pendientes: { es: ' · faltan: ', en: ' · left: ' },
  temasUnit: { es: 'temas', en: 'tracks' },
  buscando: { es: 'Buscando…', en: 'Searching…' },
  seguir: { es: (k: string) => `Seguir buscando (${k === '1' ? 'falta 1' : `faltan ${k}`})`, en: (k: string) => `Keep searching (${k} left)` },
  nadaPorBuscar: { es: 'No queda nada por buscar', en: 'Nothing left to search' },
  buscarN: { es: (k: string) => `Buscar ${k} ${k === '1' ? 'tema' : 'temas'}`, en: (k: string) => `Search ${k} ${k === '1' ? 'track' : 'tracks'}` },
  sinResultados: { es: 'Todavía no hay resultados.', en: 'No results yet.' },
  encontre: { es: (k: string) => `Revisar datos de ${k} ${k === '1' ? 'tema' : 'temas'}`, en: (k: string) => `Review data for ${k} ${k === '1' ? 'track' : 'tracks'}` },
  ocultarProp: { es: 'Ocultar los datos', en: 'Hide the data' },
  c1: { es: 'Cómo leer esta tabla:', en: 'How to read this table:' },
  c2: { es: ' cada fila es un tema y cada columna un dato que le falta. Lo ', en: ' each row is a track and each column is a piece of information it is missing. The ' },
  c3: { es: 'verde con casilla', en: 'green with a box' },
  c4: { es: ' es lo que PAILA ', en: ' is what PAILA would ' },
  c5: { es: 'agregaría', en: 'add' },
  c6: { es: ' (tildado = se agrega). ', en: ' (ticked = it gets added). ' },
  c7: { es: 'Lo ', en: 'The ' },
  c8: { es: 'gris', en: 'grey' },
  c9: { es: ' es lo que el tema ', en: ' is what the track ' },
  c10: { es: 'ya tenía', en: 'already had' },
  c11: { es: ' y no se toca. Nada se escribe en los archivos hasta que apretás Aplicar.', en: ' and is left alone. Nothing is written to your files until you press Apply.' },
  proponer: { es: (a: string, b: string) => `Sumar ${a} ${a === '1' ? 'cambio' : 'cambios'} en ${b} ${b === '1' ? 'tema' : 'temas'} a lo que vas a aplicar`, en: (a: string, b: string) => `Add ${a} ${a === '1' ? 'change' : 'changes'} in ${b} ${b === '1' ? 'track' : 'tracks'} to what you are going to apply` },
  seguroTip: { es: 'Confianza alta y álbum normal; sin el género', en: 'High confidence and a normal album; without the genre' },
  tildarSeguro: { es: 'Tildar lo seguro', en: 'Tick the sure ones' },
  tildarTodo: { es: 'Tildar todo', en: 'Tick all' },
  destildarTodo: { es: 'Destildar todo', en: 'Untick all' },
  mostrarSosp: { es: 'Mostrar álbumes sospechosos (en vivo, recopilaciones)', en: 'Show suspicious albums (live, compilations)' },
  colTema: { es: 'Tema', en: 'Track' },
  colConf: { es: 'Confianza', en: 'Confidence' },
  filaTip: { es: 'Tildar o destildar todo lo de este tema', en: 'Tick or untick everything for this track' },
  alta: { es: 'alta', en: 'high' },
  media: { es: 'media', en: 'medium' },
  baja: { es: 'baja', en: 'low' },
  sospTip: { es: 'El álbum parece un disco en vivo, una recopilación o similar: puede no ser tu versión', en: 'The album looks like a live album, a compilation or similar: it may not be your version' },
  sospechoso: { es: 'sospechoso', en: 'suspicious' },
})

const clean = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')
type Field = 'album' | 'year' | 'genre' | 'track'
const FIELDS: { key: Field; label: string; tip?: string }[] = [{ key: 'album', label: T.album }, { key: 'year', label: T.year }, { key: 'genre', label: T.genre }, { key: 'track', label: T.track, tip: T.trackTip }]
/** Lo que entra tildado solo (con «Tildar lo seguro»): sin el género, el número de pista dudoso ni la corrección del año (D137). */
const seguro = (f: MbProposal['fills'][number]) => f.field !== 'genre' && !f.dudoso && !f.corrige

/** Qué quiere decir que ese tema salió por su código, según el caso (lo dudoso primero). */
const tipCodigo = (p: MbProposal) => (p.desacuerdo ? T.desacuerdoTip : p.codigo === 'parecida' ? T.parecidaTip : p.codigo === 'deezer' ? T.porDeezerTip : p.variasPorCodigo ? T.variasTip : p.soloCodigo ? T.soloCodigoTip : T.porCodigoTip)
const pildoraCodigo = (p: MbProposal) => (p.desacuerdo ? T.noCoincide : p.codigo === 'parecida' ? T.parecida : p.codigo === 'deezer' ? T.porDeezer : p.soloCodigo ? T.soloCodigo : T.porCodigo)

const CONF: Record<string, string> = { get alta() { return T.alta }, get media() { return T.media }, get baja() { return T.baja } }

/** Una celda de la tabla de propuestas: lo nuevo (verde, con casilla), lo que ya tenía (gris) o nada. */
function Cell({ p, field, on, onToggle }: { p: MbProposal; field: Field; on: boolean; onToggle: (v: boolean) => void }) {
  const fill = p.fills.find((f) => f.field === field)
  const have = p.current[field]
  // el año original de un tema que ya tiene uno más nuevo (D137): una corrección, nunca tildada sola
  if (fill?.corrige) {
    const t = partesAnioOriginal(fill.value, fill.corrige)
    return (
      <span className="mb-corrige">
        <label className={`mb-new ${on ? 'on' : ''}`} title={on ? T.seCorrigeTip : T.noSeCorrigeTip}>
          <input type="checkbox" checked={on} onChange={(e) => onToggle(e.target.checked)} />
          <span><i>{t.etiqueta}</i>{t.valor}</span>
        </label>
        <Info tip={tipAnioOriginal()} />
      </span>
    )
  }
  if (fill) {
    return (
      <label className={`mb-new ${on ? 'on' : ''}`} title={fill.dudoso ? T.dudosoTip : on ? T.seAgregaTip : T.noSeAgregaTip}>
        <input type="checkbox" checked={on} onChange={(e) => onToggle(e.target.checked)} />
        <span><i>{T.seAgrega}</i>{fill.value}{fill.dudoso && ' ?'}</span>
      </label>
    )
  }
  return have ? <span className="mb-have" title={T.yaTieneTip}><i>{T.yaTiene}</i>{have}</span> : <span className="muted">—</span>
}

/** «Disco, año y pista» (MusicBrainz): álbum, año, género y número de pista. Solo completa lo que está vacío. Las tapas, en Tapas. */
export default function DiscoAnioPista({ onStaged, onGo }: { onStaged: () => void; onGo: (p: PageKey) => void }) {
  const mb = useJob('mb')
  const [st, setSt] = useState<MbStatus | null>(null)
  const [props, setProps] = useState<MbProposal[] | null>(null)
  const [picked, setPicked] = useState<Map<number, Set<Field>>>(new Map())
  const [showSuspicious, setShowSuspicious] = useState(true)
  const [msg, setMsg] = useState<string | null>(null)
  const [abierto, setAbierto] = useState(false)

  const refresh = useCallback(async () => {
    setSt(await window.paila.mbStatus())
    const p = await window.paila.mbProposals()
    setProps(p)
    // Los temas nuevos entran con lo seguro tildado (confianza alta, álbum normal, sin el género: las etiquetas de MusicBrainz las ponen usuarios).
    // Lo que ya estaba en la lista conserva lo que el usuario tildó o destildó.
    setPicked((prev) => {
      const m = new Map(prev)
      for (const x of p) {
        if (seen.current.has(x.fileId)) continue
        seen.current.add(x.fileId)
        if (x.confidence === 'alta' && !x.suspicious) m.set(x.fileId, new Set(x.fills.filter(seguro).map((f) => f.field as Field)))
      }
      // lo tildado que ya no se ofrece (se propuso o se aplicó) se saca: si no, "Proponer 2 cambios" seguía contándolo
      const quedan = new Map(p.map((x) => [x.fileId, new Set(x.fills.map((f) => f.field))]))
      for (const [id, fs] of m) { const q = quedan.get(id); if (!q) m.delete(id); else m.set(id, new Set([...fs].filter((f) => q.has(f)))) }
      return m
    })
  }, [])
  const seen = useRef(new Set<number>())
  useEffect(() => { refresh().catch((e) => setMsg(clean(e))) }, [refresh])
  // al terminar un proceso (o al volver a la pantalla con uno ya terminado) se actualiza la lista
  // mientras busca, los resultados van apareciendo para revisarlos sin esperar al final
  useEffect(() => { if (!mb?.running) return; const t = setInterval(() => { refresh().catch(() => {}) }, 8000); return () => clearInterval(t) }, [mb?.running, refresh])
  const wasRunning = useRef(false)
  useEffect(() => {
    const running = !!mb?.running
    if (wasRunning.current && !running) refresh()
    wasRunning.current = running
  }, [mb?.running, refresh])

  // lo propuesto, aplicado o descartado arriba sale de esta lista solo (useAlCambiarCambios)
  useAlCambiarCambios(() => { refresh().catch(() => {}) })
  const run = (retry = false) => { setMsg(null); window.paila.mbRun(retry).catch((e) => setMsg(clean(e))) }
  const busy = !!mb?.running

  const list = useMemo(() => (props ?? []).filter((p) => showSuspicious || !p.suspicious), [props, showSuspicious])
  const { tope, Mas } = useTope()
  const toggle = (id: number, field: Field, on: boolean) => setPicked((m) => { const t = new Map(m); const s = new Set(t.get(id) ?? []); on ? s.add(field) : s.delete(field); t.set(id, s); return t })
  const rowAll = (p: MbProposal, on: boolean) => setPicked((m) => { const t = new Map(m); t.set(p.fileId, on ? new Set(p.fills.map((f) => f.field as Field)) : new Set()); return t })
  const chosen = useMemo(() => [...picked.entries()].filter(([id]) => list.some((p) => p.fileId === id)).reduce((s, [, f]) => s + f.size, 0), [picked, list])
  const chosenRows = useMemo(() => [...picked.entries()].filter(([id, f]) => f.size && list.some((p) => p.fileId === id)).length, [picked, list])

  const setAll = (mode: 'safe' | 'none' | 'all') => setPicked(new Map(mode === 'none' ? [] : (props ?? []).filter((p) => mode === 'all' || (p.confidence === 'alta' && !p.suspicious)).map((p) => [p.fileId, new Set(p.fills.filter((f) => mode === 'all' || seguro(f)).map((f) => f.field as Field))])))

  const stage = async () => {
    const items = [...picked.entries()].filter(([id]) => list.some((p) => p.fileId === id)).map(([fileId, f]) => ({ fileId, fields: [...f] })).filter((i) => i.fields.length)
    const k = await window.paila.mbStage(items)
    toast(T.propusieron(n(k.staged)) + (k.held ? T.retenidos(n(k.held)) : ''))
    onStaged()
  }
  const mins = st ? Math.ceil((st.pending * 1.1) / 60) : 0
  return (
    <>
      {msg && <Aviso>{msg}</Aviso>}
      <AvisoAcoustid antes que="nombre" />
      <FranjaInternet que={T.que} info={T.info} job={mb ?? undefined} jobKey="mb" unidad={T.temasUnit}
        fuentes={st ? [{ nombre: 'MusicBrainz', texto: st.pending ? T.faltanF(n(st.pending)) : T.listoF, como: st.pending ? 'falta' : 'listo', tip: T.fuenteMb },
          { nombre: T.codigoF, texto: T.codigoN(n(st.conCodigo)), como: 'apagada', tip: T.codigoTip },
          { nombre: T.sonidoF, texto: st.porSonido ? T.prendido : T.apagado, como: st.porSonido ? 'listo' : 'apagada', tip: st.porSonido ? T.sonidoSi : T.sonidoNo }] : []}
        resumen={st && <><b>{n(st.candidates)}</b>{T.tienenArtista}<b>{n(st.found + st.none + st.errors)}</b>{st.errors ? T.conError(n(st.errors)) : ''}{T.pendientes}<b>{n(st.pending)}</b>{st.pending > 0 && <span className="muted">{T.unosMin(mins)}</span>}</>}
        buscar={{ texto: mb?.running ? T.buscando : st?.pending === 0 ? T.nadaPorBuscar : st && st.found + st.none > 0 ? T.seguir(st ? n(st.pending) : '') : T.buscarN(st ? n(st.pending) : ''), deshabilitado: !st || st.pending === 0, onClick: () => run(false) }}
        errores={st?.errors} onReintentar={() => run(true)}>
        {props && props.length > 0 && <Boton variant={abierto ? 'ghost' : 'primary'} onClick={() => setAbierto(!abierto)}>{abierto ? T.ocultarProp : T.encontre(n(props.length))}</Boton>}
      </FranjaInternet>
      {st && !st.porSonido && st.candidates > 0 && <p className="small muted">{!st.conCodigo ? T.sinSonidoNiCodigo : st.conCodigo === st.candidates ? T.todosConCodigo : T.sinSonido(n(st.conCodigo), n(st.candidates - st.conCodigo))}</p>}
      <p className="small muted">{T.tapasAca} <button className="link" onClick={() => onGo('albums')}>{T.irTapas} →</button></p>
      <p className="muted small"><b>{T.c1}</b>{T.c2}<span className="mb-key new">{T.c3}</span>{T.c4}<b>{T.c5}</b>{T.c6}{T.c7}<span className="mb-key have">{T.c8}</span>{T.c9}<b>{T.c10}</b>{T.c11}</p>

      {props && props.length === 0 && <p className="muted">{T.sinResultados}</p>}
      {props && props.length > 0 && (<>
        {abierto && (<>
        <div className="actionbar">
          <Boton disabled={busy || !chosen} onClick={stage}>{T.proponer(n(chosen), n(chosenRows))}</Boton>
          <Boton variant="ghost" size="sm" onClick={() => setAll('safe')} title={T.seguroTip}>{T.tildarSeguro}</Boton>
          <Boton variant="ghost" size="sm" onClick={() => setAll('all')}>{T.tildarTodo}</Boton>
          <Boton variant="ghost" size="sm" onClick={() => setAll('none')}>{T.destildarTodo}</Boton>
          <label className="small push-right"><input type="checkbox" checked={showSuspicious} onChange={(e) => setShowSuspicious(e.target.checked)} />{T.mostrarSosp}</label>
        </div>
        <div className="mb-table">
          <div className="mb-row mb-head"><span /><span>{T.colTema}</span>{FIELDS.map((f) => <span key={f.key} title={f.tip}>{f.label}</span>)}<span>{T.colConf}</span></div>
          {list.slice(0, tope).map((p) => {
            const on = picked.get(p.fileId) ?? new Set<Field>()
            const all = p.fills.every((f) => on.has(f.field as Field))
            return (
              <div key={p.fileId} className="mb-row">
                <input type="checkbox" checked={all} ref={(el) => { if (el) el.indeterminate = !all && on.size > 0 }} onChange={(e) => rowAll(p, e.target.checked)} title={T.filaTip} />
                <span className="mb-song"><TemaFicha id={p.fileId} title={p.rel}><b>{p.current.title}</b></TemaFicha><br /><span className="muted small">{p.current.artist}</span>
                  {p.grabacion && <><br /><span className="muted small" style={{ whiteSpace: 'normal' }} title={tipCodigo(p)}>{p.codigo === 'deezer' ? T.encontradaDeezer : T.encontrada}{p.grabacion.artist} - {p.grabacion.title}{p.grabacion.aclaracion && <b> ({p.grabacion.aclaracion})</b>}{p.desacuerdo && <><br /><b>{desacuerdoTexto(p.desacuerdo)}</b></>}</span></>}</span>
                {FIELDS.map((f) => <Cell key={f.key} p={p} field={f.key} on={on.has(f.key)} onToggle={(v) => toggle(p.fileId, f.key, v)} />)}
                <span>
                  <span className={`pill ${p.confidence === 'alta' ? 'pill-green' : 'pill-amber'}`} style={{ marginLeft: 0 }}>{CONF[p.confidence] ?? p.confidence}</span>
                  {p.codigo && <Pildora tone={p.variasPorCodigo || p.dudosoPorCodigo ? 'atencion' : 'info'} title={tipCodigo(p)}>{pildoraCodigo(p)}</Pildora>}
                  {p.suspicious && <Pildora tone="atencion" title={T.sospTip}>{T.sospechoso}</Pildora>}
                </span>
              </div>
            )
          })}
        </div>
        <Mas total={list.length} tildados={ocultosTildados(list, tope, (p) => !!picked.get(p.fileId)?.size)} />
        </>)}
      </>)}
    </>
  )
}
