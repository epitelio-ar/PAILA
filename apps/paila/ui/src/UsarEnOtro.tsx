// Usar tus playlists en otro programa de la compu (foobar2000, MusicBee, Apple Music, VLC): un archivo .m3u8 por playlist, en la carpeta que
// elijas. Se abre desde Playlists. La música no se copia ni se toca: cada lista apunta a tus archivos donde están.
import { useState } from 'react'
import type { M3uResult, PlaylistNode } from '@paila/shared/types'
import { Aviso, Boton, Caja, Info, Ventana } from '@paila/diseno'
import { cant, plural, textos } from '@paila/shared/idioma'
import { ConfirmarBoton, Resultado } from './Confirmar'
import { n } from './format'
import { toast } from './toast'

const T = textos({
  titulo: { es: 'Usar en otro programa', en: 'Use in another program' },
  m3u: {
    es: 'Un .m3u8 es una playlist en un archivo de texto: la lista de los temas con dónde está cada uno. Casi todos los reproductores la abren. No lleva la música adentro: los temas tienen que seguir donde están.',
    en: 'An .m3u8 is a playlist in a text file: the list of tracks with where each one is. Almost every player can open it. It does not hold the music itself: the tracks have to stay where they are.',
  },
  rel: {
    es: 'Relativas: cada tema se anota desde la carpeta de la playlist ("..\\Rock\\tema.mp3"). Sirve si después movés la música y las playlists juntas, o si la Música está en un disco que cambia de letra. Si el tema está en otro disco que la playlist, va con la ruta completa igual.',
    en: 'Relative: each track is written from the playlist\'s folder ("..\\Rock\\track.mp3"). It helps if you later move the music and the playlists together, or if your Music is on a drive whose letter changes. If a track is on a different drive than the playlist, it gets the full path anyway.',
  },
  abs: {
    es: 'Completas: cada tema con su ruta entera ("D:\\Música\\Rock\\tema.mp3"). Es lo más seguro si la música no se mueve y el disco siempre tiene la misma letra.',
    en: 'Full: each track with its whole path ("D:\\Music\\Rock\\track.mp3"). This is the safest choice if the music doesn\'t move and the drive always has the same letter.',
  },
  pcCarpeta: { es: 'Elegí la carpeta donde guardar las playlists', en: 'Pick the folder where the playlists will be saved' },
  pcTexto1: { es: 'Tus playlists de PAILA como archivos', en: 'Your PAILA playlists as' },
  pcTexto2: {
    es: ', para abrirlas en foobar2000, MusicBee, Apple Music (iTunes), VLC, Winamp o el reproductor que uses. La música no se copia: cada lista apunta a tus archivos donde están.',
    en: ', to open them in foobar2000, MusicBee, Apple Music (iTunes), VLC, Winamp or whichever player you use. The music is not copied: each list points to your files where they are.',
  },
  sinPlaylists: { es: 'Todavía no hay playlists.', en: 'There are no playlists yet.' },
  playlists: { es: 'Playlists', en: 'Playlists' },
  todas: { es: 'Todas', en: 'All' },
  rutasCompletas: { es: 'Rutas completas (lo más seguro)', en: 'Full paths (the safest)' },
  rutasRelativas: { es: 'Rutas relativas a la carpeta de las playlists', en: 'Paths relative to the playlists folder' },
  guardarN: { es: (k: number) => (k ? `Guardar ${cant(k, 'playlist', 'playlists')}…` : 'Guardar playlists…'), en: (k: number) => (k ? `Save ${cant(k, 'playlist', 'playlists')}…` : 'Save playlists…') },
  tildaUna: { es: 'Tildá las playlists que querés guardar.', en: 'Tick the playlists you want to save.' },
  elegidas: { es: (k: number) => `${cant(k, 'playlist elegida', 'playlists elegidas')}: se guardan como archivos .m3u8 en la carpeta que elijas.`, en: (k: number) => `${cant(k, 'playlist', 'playlists')} selected: saved as .m3u8 files in the folder you choose.` },
  guardarPreg: { es: (k: number) => `¿Guardar ${cant(k, 'playlist como archivo', 'playlists como archivos')} .m3u8 en una carpeta que vas a elegir?`, en: (k: number) => `Save ${cant(k, 'playlist as an .m3u8 file', 'playlists as .m3u8 files')} in a folder you are about to pick?` },
  guardadas: { es: (k: number, dir: string) => `Listo: ${plural(k, 'se guardó', 'se guardaron')} ${cant(k, 'playlist', 'playlists')} en ${dir}.`, en: (k: number, dir: string) => `Done: ${cant(k, 'playlist', 'playlists')} saved in ${dir}.` },
  faltan: { es: (k: number) => ` ${cant(k, 'tema no se anotó', 'temas no se anotaron')} porque su disco no está conectado o el archivo ya no está.`, en: (k: number) => ` ${cant(k, 'track was', 'tracks were')} not listed because the drive isn't connected or the file is gone.` },
  otroDisco: { es: (k: number) => ` ${cant(k, 'tema está', 'temas están')} en otro disco que las playlists: ${plural(k, 'va', 'van')} con la ruta completa.`, en: (k: number) => ` ${cant(k, 'track is', 'tracks are')} on a different drive than the playlists: ${plural(k, 'it gets', 'they get')} the full path.` },
  abrirCarpeta: { es: 'Abrir la carpeta', en: 'Open the folder' },
  comoAbrirlas: { es: 'Cómo abrirlas en cada programa', en: 'How to open them in each program' },
  foobar: { es: 'foobar2000:', en: 'foobar2000:' },
  foobarT: { es: 'arrastrá el .m3u8 a la ventana, o Archivo → Cargar playlist.', en: 'drag the .m3u8 onto the window, or File → Load playlist.' },
  musicbee: { es: 'MusicBee:', en: 'MusicBee:' },
  musicbeeT: { es: 'Archivo → Importar playlist (o arrastrá el .m3u8 a la lista de playlists).', en: 'File → Import playlist (or drag the .m3u8 onto the playlist list).' },
  itunes: { es: 'iTunes o Apple Music (Windows):', en: 'iTunes or Apple Music (Windows):' },
  itunesT: { es: 'Archivo → Biblioteca → Importar lista de reproducción. Los temas que no estaban en su biblioteca se suman al importar.', en: "File → Library → Import Playlist. Tracks that weren't in its library are added when you import." },
  vlc: { es: 'VLC y Winamp:', en: 'VLC and Winamp:' },
  vlcT: { es: 'abrí el .m3u8 con doble clic.', en: 'open the .m3u8 with a double-click.' },
  volverGuardar: { es: 'Si cambiás una playlist en PAILA, volvé a guardarla: el archivo se pone al día (las demás no se tocan).', en: "If you change a playlist in PAILA, save it again: the file gets updated (the others aren't touched)." },
})

const ID = 'usar-en-otro' // idioma-ok (el id del título)
const clean = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')

export default function UsarEnOtro({ lists, onClose }: { lists: PlaylistNode[]; onClose: () => void }) {
  const [chosen, setChosen] = useState<Set<number>>(new Set())
  const [relative, setRelative] = useState(false)
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<M3uResult | null>(null)
  const all = chosen.size === lists.length && lists.length > 0
  const save = async () => {
    const dir = await window.paila.carryPick(T.pcCarpeta)
    if (!dir) return
    setBusy(true); setRes(null)
    try { setRes(await window.paila.carryM3u(lists.filter((p) => chosen.has(p.id)).map((p) => p.id), { dir, relative })) } catch (e) { toast(clean(e), 'error') } finally { setBusy(false) }
  }
  return (
    <Ventana onClose={onClose} busy={busy} className="rep-modal" titulo={ID}>
    <h2 id={ID}>{T.titulo}</h2>
    <p className="muted small">
      {T.pcTexto1} <code>.m3u8</code> <Info tip={T.m3u} />{T.pcTexto2}
    </p>
    {lists.length === 0 ? <Aviso>{T.sinPlaylists}</Aviso> : (
      <Caja pad head={<><b>{T.playlists}</b><label className="small push-right"><input type="checkbox" checked={all} onChange={(e) => setChosen(e.target.checked ? new Set(lists.map((p) => p.id)) : new Set())} /> {T.todas}</label></>}>
        <div className="listbox">
          {lists.map((p) => (
            <label key={p.id} className="listbox-row">
              <span><input type="checkbox" checked={chosen.has(p.id)} onChange={(e) => setChosen((s) => { const t = new Set(s); e.target.checked ? t.add(p.id) : t.delete(p.id); return t })} /> {p.name}</span>
              <span className="muted num">{n(p.count)}</span>
            </label>
          ))}
        </div>
        <div className="rep-opts">
          <label><input type="radio" checked={!relative} onChange={() => setRelative(false)} /> {T.rutasCompletas} <Info tip={T.abs} /></label>
          <label><input type="radio" checked={relative} onChange={() => setRelative(true)} /> {T.rutasRelativas} <Info tip={T.rel} /></label>
        </div>
      </Caja>
    )}
    {lists.length > 0 && <div className="row">
      <ConfirmarBoton disabled={busy || chosen.size === 0} onSi={save} deshacer="copias" pregunta={T.guardarPreg(chosen.size)}>{T.guardarN(chosen.size)}</ConfirmarBoton>
      <span className="muted small">{chosen.size === 0 ? T.tildaUna : T.elegidas(chosen.size)}</span>
    </div>}
    {res && (
      <Resultado r={{
        hechos: T.guardadas(res.files.length, res.dir), deshacer: 'copias',
        extra: (<>
          {res.files.some((f) => f.missing) && <div className="warn-inline">{T.faltan(res.files.reduce((a, f) => a + f.missing, 0))}</div>}
          {res.absoluteFallback > 0 && <div className="warn-inline">{T.otroDisco(res.absoluteFallback)}</div>}
          <div className="row"><Boton variant="ghost" size="sm" onClick={() => window.paila.openFolder(res.dir)}>{T.abrirCarpeta}</Boton></div>
        </>),
      }} />
    )}
    <Caja pad head={<b>{T.comoAbrirlas}</b>}>
      <ul className="small">
        <li><b>{T.foobar}</b> {T.foobarT}</li>
        <li><b>{T.musicbee}</b> {T.musicbeeT}</li>
        <li><b>{T.itunes}</b> {T.itunesT}</li>
        <li><b>{T.vlc}</b> {T.vlcT}</li>
      </ul>
      <p className="muted small">{T.volverGuardar}</p>
    </Caja>
    </Ventana>
  )
}
