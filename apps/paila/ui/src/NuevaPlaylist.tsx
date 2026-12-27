// «Nueva playlist», en la página con todas: un botón y el cuadro cae debajo; se escribe el nombre y Enter. Ahí mismo se elige si es una
// playlist, una inteligente (se llena sola con reglas) o una carpeta para agruparlas, y se puede traer un archivo .m3u.
import { useEffect, useRef, useState } from 'react'
import type { PlaylistKind } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'
import { Boton } from '@paila/diseno'
import { Icon } from './icons'

const T = textos({
  nueva: { es: 'Nueva playlist', en: 'New playlist' },
  nombre: { es: 'Nombre', en: 'Name' },
  tipo: { es: 'Qué se crea', en: 'What to create' },
  list: { es: 'Playlist', en: 'Playlist' },
  smart: { es: 'Inteligente', en: 'Smart' },
  folder: { es: 'Carpeta', en: 'Folder' },
  listTip: { es: 'La armás vos, arrastrando temas', en: 'You build it, dragging tracks' },
  smartTip: { es: 'Se llena sola con las reglas que elijas: género, BPM, nota, tono o lo agregado hace poco', en: 'It fills itself with the rules you pick: genre, BPM, grade, key or recently added' },
  folderTip: { es: 'Para agrupar playlists', en: 'To group playlists' },
  crear: { es: 'Crear', en: 'Create' },
  dentro: { es: (c: string) => `Queda adentro de «${c}».`, en: (c: string) => `It goes inside "${c}".` },
  importar: { es: 'Traer un archivo .m3u', en: 'Bring in an .m3u file' },
})
const TIPOS: { k: PlaylistKind; tip: string }[] = [{ k: 'list', tip: T.listTip }, { k: 'smart', tip: T.smartTip }, { k: 'folder', tip: T.folderTip }]

export default function NuevaPlaylist({ carpeta, onCrear, onImportar }: { /** la carpeta de playlists abierta: lo nuevo se crea adentro */ carpeta: { id: number; name: string } | null; onCrear: (name: string, kind: PlaylistKind, parentId: number | null) => void; onImportar: () => void }) {
  const [abierta, setAbierta] = useState(false), [nombre, setNombre] = useState(''), [tipo, setTipo] = useState<PlaylistKind>('list')
  const caja = useRef<HTMLFormElement>(null), abre = useRef<HTMLButtonElement>(null), volver = useRef(false)
  // con Esc, el foco vuelve al botón que la abrió
  useEffect(() => { if (!abierta && volver.current) { volver.current = false; abre.current?.focus() } }, [abierta])
  const cerrar = () => { setAbierta(false); setNombre(''); setTipo('list') }
  // se cierra al tocar afuera, salvo que haya algo escrito
  useEffect(() => {
    if (!abierta) return
    const f = (e: MouseEvent) => { if (!nombre.trim() && !caja.current?.contains(e.target as Node)) cerrar() }
    window.addEventListener('mousedown', f)
    return () => window.removeEventListener('mousedown', f)
  }, [abierta, nombre])
  const boton = <Boton ref={abre} onClick={() => setAbierta(true)} aria-expanded={abierta}><Icon name="plus" size={15} /> {T.nueva}</Boton>
  if (!abierta) return boton
  const cuadro = (
    <form className="pl-nueva pl-menu" ref={caja} onSubmit={(e) => { e.preventDefault(); if (nombre.trim()) { onCrear(nombre.trim(), tipo, carpeta?.id ?? null); cerrar() } }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); volver.current = true; cerrar() } }}>
      <div className="pl-nueva-fila">
        <input type="text" autoFocus placeholder={T.nombre} aria-label={T.nombre} value={nombre} onChange={(e) => setNombre(e.target.value)} />
        <button type="submit" className="mini-btn" disabled={!nombre.trim()} title={T.crear} aria-label={T.crear}><Icon name="check" size={15} /></button>
      </div>
      <div className="pl-nueva-tipos" role="group" aria-label={T.tipo}>
        {TIPOS.map(({ k, tip }) => <button key={k} type="button" className={`pl-tipo${tipo === k ? ' on' : ''}`} aria-pressed={tipo === k} title={tip} onClick={() => setTipo(k)}>{T[k as 'list' | 'smart' | 'folder']}</button>)}
      </div>
      {carpeta && <p className="muted small">{T.dentro(carpeta.name)}</p>}
      <button type="button" className="link small" onClick={() => { cerrar(); onImportar() }}>{T.importar}</button>
    </form>
  )
  return <span className="menu-mas">{boton}{cuadro}</span>
}
