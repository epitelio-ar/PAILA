// Configuración → Notas de uso: la lista de lo que anotaste con el botón "Opinar" (hora, pantalla y texto) y un botón para abrir la carpeta. Solo donde Opinar está prendido.
import { useEffect, useState } from 'react'
import type { NotaDeUso } from '@paila/shared/types'
import { Boton, Info } from '@paila/diseno'
import { cant, fechaHora, textos } from '@paila/shared/idioma'

const T = textos({
  titulo: { es: 'Notas de uso', en: 'Usage notes' },
  tip: { es: 'Lo que anotaste con el botón «Opinar» (Ctrl+Mayús+N) de la barra de arriba, con la hora, la pantalla, por dónde venías y una captura de la ventana. Queda en una carpeta de esta compu y no se manda a ningún lado.', en: 'What you noted with the «Feedback» button (Ctrl+Shift+N) in the top bar, with the time, the screen, where you came from and a screenshot of the window. It stays in a folder on this computer and is not sent anywhere.' },
  intro: { es: 'Cuando algo te resulte raro, apretá Opinar y contalo. Acá queda la lista.', en: 'When something feels odd, press Feedback and say it. The list stays here.' },
  vacio: { es: 'Todavía no anotaste nada.', en: "You haven't noted anything yet." },
  abrir: { es: 'Abrir la carpeta', en: 'Open the folder' },
  cuantas: { es: (n: number) => cant(n, 'nota', 'notas'), en: (n: number) => cant(n, 'note', 'notes') },
  venias: { es: (v: string) => `Venías de: ${v}`, en: (v: string) => `You came from: ${v}` },
  conCaptura: { es: 'con captura', en: 'with screenshot' },
})

export default function NotasDeUso() {
  const [notas, setNotas] = useState<NotaDeUso[] | null>(null)
  const [habilitado, setHabilitado] = useState(false)
  useEffect(() => { void window.paila.notasHabilitado().then((h) => { setHabilitado(h); if (h) void window.paila.notasLista().then(setNotas) }) }, [])
  if (!habilitado) return null
  return (
    <>
      <h4>{T.titulo} <Info tip={T.tip} /></h4>
      <p className="muted small">{T.intro}</p>
      <div className="actionrow">
        <Boton variant="ghost" size="sm" onClick={() => void window.paila.notasAbrirCarpeta()}>{T.abrir}</Boton>
        {notas && notas.length > 0 && <span className="muted small">{T.cuantas(notas.length)}</span>}
      </div>
      {notas && !notas.length && <p className="muted small">{T.vacio}</p>}
      {notas?.map((n) => (
        <div key={n.hora} className="box" style={{ marginTop: 6 }}>
          <div className="box-head"><b>{n.pantalla}</b><span className="muted small">{fechaHora(n.hora)}{n.version ? ` · ${n.version}` : ''}{n.captura ? ` · ${T.conCaptura}` : ''}</span></div>
          <div className="choice-body keybox small" style={{ whiteSpace: 'pre-wrap' }}>{n.texto}</div>
          {n.acciones.length > 0 && <div className="choice-body keybox muted small">{T.venias(n.acciones.join(' → '))}</div>}
        </div>
      ))}
    </>
  )
}
