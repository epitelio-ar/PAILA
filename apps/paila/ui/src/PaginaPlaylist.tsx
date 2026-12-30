// La cabecera de una playlist abierta: el nombre (se toca y se cambia), cuánto hay y Escuchar, Copiar a… y Borrar a la vista; lo demás, en el
// «⋯». Si es inteligente, abajo van sus reglas. La tabla de temas es la misma de Temas y la pone Biblioteca.tsx.
import { useRef, useState, type ReactNode } from 'react'
import type { Grade, PlaylistNode, SmartRules } from '@paila/shared/types'
import { Boton } from '@paila/diseno'
import { cant, textos } from '@paila/shared/idioma'
import CabeceraLista from './CabeceraLista'
import { minutos } from './format'
import { Icon } from './icons'
import MenuMas from './MenuMas'
import { BorrarPregunta } from './Playlists'
import { diceFijar } from './playlistsUso'
import { useProfile } from './profile'
import { analizarGrilla } from './AnalizarGrilla'
import { copiarA, T as TC } from './copiarA'
import { T as TA, VistaDj } from './temaAcciones'

const T = textos({
  playlist: { es: 'Playlist', en: 'Playlist' },
  inteligente: { es: 'Playlist inteligente', en: 'Smart playlist' },
  carpeta: { es: 'Carpeta de playlists', en: 'Playlist folder' },
  nombre: { es: 'Nombre: tocalo para cambiarlo', en: 'Name: click it to change it' },
  cuenta: { es: (c: number) => cant(c, 'tema', 'temas'), en: (c: number) => cant(c, 'track', 'tracks') },
  escuchar: { es: 'Escuchar', en: 'Play' },
  escucharTip: { es: 'Escuchar la playlist desde el principio', en: 'Play the playlist from the beginning' },
  borrar: { es: 'Borrar', en: 'Delete' },
  masTip: { es: 'Ordenar, limpiar, exportar y cómo se ve la tabla', en: 'Sort, clean up, export and how the table looks' },
  subir: { es: 'Subir el tema elegido', en: 'Move the chosen track up' },
  bajar: { es: 'Bajar el tema elegido', en: 'Move the chosen track down' },
  sacar: { es: 'Sacar lo elegido de la playlist', en: 'Remove the selection from the playlist' },
  sacarTip: { es: 'Los archivos no se tocan. Se puede deshacer desde el Historial.', en: "The files aren't touched. You can undo it from History." },
  mejorar: { es: 'Mejorar…', en: 'Improve…' },
  mejorarTip: { es: 'Cambia los temas por una versión mejor que ya tengas en la biblioteca', en: 'Swaps the tracks for a better version you already have in the library' },
  limpiar: { es: 'Limpiar…', en: 'Clean up…' },
  limpiarTip: {
    es: 'Saca los temas duplicados en otra calidad (deja el mejor) y los que desaparecieron hace rato. Muestra antes qué saca y se puede deshacer',
    en: 'Removes duplicate tracks in another quality (keeps the best one) and the ones that went missing a while ago. It shows you what it removes first, and you can undo it',
  },
  fusionar: { es: 'Fusionar…', en: 'Merge…' },
  fusionarTip: { es: 'Arma una playlist nueva con esta y otras, sin duplicados', en: 'Makes a new playlist from this one and others, with no duplicates' },
  ordenar: { es: 'Ordenar por tono y BPM', en: 'Sort by key and BPM' },
  ordenarTip: { es: 'Ordena la lista para que cada tema combine con el siguiente por tono y BPM', en: 'Sorts the list so each track blends with the next one by key and BPM' },
  renombrar: { es: 'Cambiar el nombre', en: 'Rename' },
  exportar: { es: 'Exportar .m3u8', en: 'Export .m3u8' },
  exportarTip: { es: 'Guarda un archivo .m3u8 que abre casi cualquier reproductor', en: 'Saves an .m3u8 file that almost any player can open' },
  aExcel: { es: 'A Excel', en: 'To Excel' },
  aExcelTip: {
    es: 'Guarda la playlist como la ves (en su orden y con las columnas que se ven) en un .csv que abre Excel con doble clic',
    en: 'Saves the playlist as you see it (in its order and with the visible columns) in a .csv that opens in Excel with a double-click',
  },
  texto: { es: 'Texto', en: 'Text' },
  textoPh: { es: 'artista, título, álbum…', en: 'artist, title, album…' },
  genero: { es: 'Género', en: 'Genre' },
  generoPh: { es: 'House, Cumbia…', en: 'House, Cumbia…' },
  bpmTip: { es: 'Golpes por minuto', en: 'Beats per minute' },
  bpmDe: { es: 'BPM de', en: 'BPM from' },
  a: { es: 'a', en: 'to' },
  notaMinTip: { es: 'Nota mínima: B incluye A+, A y B', en: 'Minimum grade: B includes A+, A and B' },
  notaMin: { es: 'Nota mínima', en: 'Minimum grade' },
  cualquiera: { es: 'cualquiera', en: 'any' },
  oMejor: { es: (g: string) => `${g} o mejor`, en: (g: string) => `${g} or better` },
  tonoTip: { es: 'Tono en código Camelot (un número y una letra que dicen qué temas combinan), por ejemplo 8A', en: 'Key in Camelot code (a number and a letter that tell which tracks mix well), for example 8A' },
  tono: { es: 'Tono', en: 'Key' },
  agregados: { es: 'Agregados en los últimos', en: 'Added in the last' },
  dias: { es: 'días', en: 'days' },
})

const GRADES: Grade[] = ['A+', 'A', 'B', 'C', 'D', 'F']
const num = (v: string) => (v.trim() === '' ? undefined : Number(v.replace(',', '.')))

export default function PaginaPlaylist({ node, buscando, mirado, elegidos, opciones, pedido, fijada, onFijar, onPlay, onRename, onDelete, onExport, onExcel, onImprove, onClean, onMerge, onHarmonic, onRemoveTracks, onMove, onRules }: {
  node: PlaylistNode; /** Lo que se busca adentro de la playlist, dicho en vez de la cuenta. */ buscando: ReactNode
  /** El tema que se mira es de la playlist (se puede subir y bajar), y cuántos de los suyos están elegidos (se pueden sacar). */ mirado: boolean; elegidos: number
  /** Cómo se ve la tabla (OpcionesTabla), y cada vez que se piden desde la tabla. */ opciones: ReactNode; pedido: number
  /** Si está fijada en el costado, y fijarla o soltarla. */ fijada: boolean; onFijar: () => void
  onPlay: () => void; onRename: (name: string) => void; onDelete: () => void; onExport: () => void; onExcel: () => void; onImprove: () => void; onClean: () => void; onMerge: () => void; onHarmonic: () => void
  onRemoveTracks: () => void; onMove: (dir: -1 | 1) => void; onRules: (r: SmartRules) => void
}) {
  const [borrar, setBorrar] = useState(false), { djTools } = useProfile()
  const nombre = useRef<HTMLInputElement>(null)
  const lista = node.kind === 'list', conTemas = node.kind !== 'folder'
  const titulo = (
    <input key={node.name} ref={nombre} className="titulo lista-nombre" defaultValue={node.name} size={Math.max(4, node.name.length)} maxLength={120} spellCheck={false} title={T.nombre} aria-label={T.nombre}
      onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== node.name) onRename(v); else e.target.value = node.name }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.value = node.name; e.currentTarget.blur() } }} />
  )
  return (
    <>
      <CabeceraLista rotulo={node.kind === 'smart' ? T.inteligente : conTemas ? T.playlist : T.carpeta} titulo={titulo}
        sub={buscando ?? (conTemas ? [T.cuenta(node.count), node.segundos ? minutos(node.segundos) : ''].filter(Boolean).join(' · ') : '')}>
        {borrar ? <BorrarPregunta node={node} onYes={onDelete} onNo={() => setBorrar(false)} /> : (<>
          {conTemas && <Boton onClick={onPlay} disabled={!node.count} title={T.escucharTip}><Icon name="play" size={14} /> {T.escuchar}</Boton>}
          {conTemas && <Boton variant="ghost" onClick={() => copiarA({ tipo: 'playlist', id: node.id, nombre: node.name })} disabled={!node.count} title={TC.copiarATip}>{TC.copiarA}</Boton>}
          <button type="button" className="link" onClick={() => setBorrar(true)}>{T.borrar}</button>
          <MenuMas tip={T.masTip} clase="menu-tabla" pedido={pedido}>{(cerrar) => {
            const op = (dice: string, hacer: () => void, tip?: string) => <button type="button" title={tip} onClick={() => { cerrar(); hacer() }}>{dice}</button>
            return (<>
              {/* subir y bajar no lo cierran: se toca varias veces hasta dejarlo en su lugar */}
              {lista && mirado && <><button type="button" onClick={() => onMove(-1)}>{T.subir}</button><button type="button" onClick={() => onMove(1)}>{T.bajar}</button></>}
              {lista && (mirado || elegidos > 0) && <>{op(T.sacar, onRemoveTracks, T.sacarTip)}<hr /></>}
              {lista && op(T.ordenar, onHarmonic, T.ordenarTip)}
              {conTemas && djTools && op(TA.grilla, () => void window.paila.playlistTracks(node.id).then((ids) => analizarGrilla({ ids, nombre: node.name })), TA.grillaTip)}
              {lista && op(T.mejorar, onImprove, T.mejorarTip)}
              {lista && op(T.limpiar, onClean, T.limpiarTip)}
              {conTemas && op(T.fusionar, onMerge, T.fusionarTip)}
              {conTemas && op(T.exportar, onExport, T.exportarTip)}
              {conTemas && op(T.aExcel, onExcel, T.aExcelTip)}
              {conTemas && op(diceFijar(fijada), onFijar)}
              {op(T.renombrar, () => nombre.current?.select())}
              {conTemas && <><hr /><VistaDj />{opciones}</>}
            </>)
          }}</MenuMas>
        </>)}
      </CabeceraLista>
      {node.kind === 'smart' && <Reglas r={node.rules ?? {}} onRules={onRules} />}
    </>
  )
}

/** Las reglas de una playlist inteligente: se guardan al salir de cada caja. */
function Reglas({ r, onRules }: { r: SmartRules; onRules: (r: SmartRules) => void }) {
  const set = (patch: Partial<SmartRules>) => onRules({ ...r, ...patch })
  return (
    <div className="pl-rules">
      <label>{T.texto}<input defaultValue={r.text ?? ''} placeholder={T.textoPh} onBlur={(e) => set({ text: e.target.value.trim() || undefined })} /></label>
      <label>{T.genero}<input defaultValue={r.genre ?? ''} placeholder={T.generoPh} onBlur={(e) => set({ genre: e.target.value.trim() || undefined })} /></label>
      <label title={T.bpmTip}>{T.bpmDe}<input className="narrow" defaultValue={r.bpmMin ?? ''} onBlur={(e) => set({ bpmMin: num(e.target.value) })} /></label>
      <label>{T.a}<input className="narrow" defaultValue={r.bpmMax ?? ''} onBlur={(e) => set({ bpmMax: num(e.target.value) })} /></label>
      <label title={T.notaMinTip}>{T.notaMin}
        <select value={r.gradeMin ?? ''} onChange={(e) => set({ gradeMin: (e.target.value || undefined) as Grade | undefined })}>
          <option value="">{T.cualquiera}</option>{GRADES.map((g) => <option key={g} value={g}>{T.oMejor(g)}</option>)}
        </select></label>
      <label title={T.tonoTip}>{T.tono}<input className="narrow" defaultValue={r.camelot ?? ''} placeholder="8A" onBlur={(e) => set({ camelot: e.target.value.trim().toUpperCase() || undefined })} /></label>
      <label>{T.agregados}<span><input className="narrow" defaultValue={r.addedDays ?? ''} onBlur={(e) => set({ addedDays: num(e.target.value) })} /> {T.dias}</span></label>
    </div>
  )
}
