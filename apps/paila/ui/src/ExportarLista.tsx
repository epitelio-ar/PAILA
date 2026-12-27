// Un solo «Exportar la lista» (con su flechita) con las cuatro salidas adentro, cada una explicada (pasada de diseño 13/12, P2): antes eran cinco
// botones sueltos («Exportar .txt · Exportar .csv · Para sockseek ⓘ: .txt .csv») para una sola idea, y «sockseek» no le dice nada
// a quien no programa. Lo usan Mejorar calidad (WantedList) y Traer una lista (Requests).
import { useEffect, useRef, useState } from 'react'
import type { WantedFormat } from '@paila/shared/types'
import { Boton, Icon } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'
import { useMenuEntra } from './menuEntra'

const T = textos({
  boton: { es: 'Exportar la lista', en: 'Export the list' },
  botonTip: { es: 'Guardar la lista en un archivo, para llevarla a donde consigas la música', en: 'Save the list to a file, to take it wherever you get your music' },
  txt: { es: 'Texto (.txt)', en: 'Text (.txt)' },
  txtH: { es: 'Un tema por línea: «Artista - Título». Para copiar y pegar en cualquier lado.', en: 'One track per line: "Artist - Title". To copy and paste anywhere.' },
  csv: { es: 'Planilla (.csv)', en: 'Spreadsheet (.csv)' },
  csvH: { es: 'Para abrir en Excel o Google Sheets: artista, título, disco, duración y calidad.', en: 'To open in Excel or Google Sheets: artist, title, album, length and quality.' },
  sstxt: { es: 'Para bajar de Soulseek (.txt)', en: 'To download from Soulseek (.txt)' },
  sstxtH: { es: 'Para sockseek, el programa que usa NAPIA para bajar de Soulseek, si lo usás por tu cuenta: un s:"Artista - Tema" por línea.', en: 'For sockseek, the program NAPIA uses to download from Soulseek, if you use it on your own: one s:"Artist - Track" per line.' },
  sscsv: { es: 'Para bajar de Soulseek (.csv)', en: 'To download from Soulseek (.csv)' },
  sscsvH: { es: 'Lo mismo, con artista, título, disco y duración en segundos (sockseek busca mejor con la duración).', en: 'The same, with artist, title, album and length in seconds (sockseek searches better with the length).' },
})

export const OPCIONES: { f: WantedFormat; label: string; help: string }[] = [
  { f: 'txt', label: T.txt, help: T.txtH },
  { f: 'csv', label: T.csv, help: T.csvH },
  { f: 'sockseek-txt', label: T.sstxt, help: T.sstxtH },
  { f: 'sockseek-csv', label: T.sscsv, help: T.sscsvH },
]

export default function ExportarLista({ onExportar, disabled }: { onExportar: (f: WantedFormat) => void; disabled?: boolean }) {
  const [abierto, setAbierto] = useState(false)
  const caja = useRef<HTMLSpanElement>(null), menu = useRef<HTMLDivElement>(null)
  useMenuEntra(menu)
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: MouseEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierto(false) }
    document.addEventListener('mousedown', fuera); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', esc) }
  }, [abierto])
  return (
    <span className="exportar-lista" ref={caja}>
      <Boton variant="ghost" disabled={disabled} onClick={() => setAbierto(!abierto)} title={T.botonTip} aria-expanded={abierto} aria-haspopup="menu">{T.boton} <Icon name="down" size={11} /></Boton>
      {abierto && !disabled && (
        <div className="exportar-menu" role="menu" ref={menu}>
          {OPCIONES.map((o) => (
            <button key={o.f} type="button" role="menuitem" className="exportar-op" onClick={() => { setAbierto(false); onExportar(o.f) }}>
              <b>{o.label}</b><span className="muted small">{o.help}</span>
            </button>
          ))}
        </div>
      )}
    </span>
  )
}
