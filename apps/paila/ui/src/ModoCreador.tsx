// Configuración → Si algo anda mal → "Tengo una clave": prende el modo creador (core/creador.ts) en esta compu. Es solo para quien hace
// PAILA: con él aparecen Opinar y el registro de tropiezos. Discreto a propósito: a cualquier otra persona no le sirve de nada.
import { useEffect, useState } from 'react'
import { Boton } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'
import { toast } from './toast'

const T = textos({
  tengo: { es: 'Tengo una clave', en: 'I have a key' },
  clave: { es: 'Clave', en: 'Key' },
  prender: { es: 'Prender', en: 'Turn on' },
  mal: { es: 'Esa no es la clave.', en: "That's not the key." },
  prendido: { es: 'Modo creador prendido en esta compu: Opinar y el registro de tropiezos.', en: 'Creator mode is on for this computer: Feedback and the stumble log.' },
  apagar: { es: 'Apagar', en: 'Turn off' },
})

export default function ModoCreador() {
  const [activo, setActivo] = useState<boolean | null>(null)
  const [abierto, setAbierto] = useState(false)
  const [clave, setClave] = useState('')
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => { window.paila.creadorActivo().then(setActivo, () => setActivo(false)) }, [])
  // Opinar y las notas se fijan al abrir: se recarga la ventana para que aparezcan (o desaparezcan) ya
  const recargar = () => setTimeout(() => window.location.reload(), 600)
  const prender = async () => {
    setOcupado(true)
    try {
      if (await window.paila.creadorPrender(clave)) { toast(T.prendido, 'ok'); recargar() } else toast(T.mal, 'error')
    } finally { setOcupado(false) }
  }
  if (activo == null) return null
  if (activo) return <p className="muted small">{T.prendido} <Boton size="sm" variant="ghost" onClick={() => void window.paila.creadorApagar().then(recargar)}>{T.apagar}</Boton></p>
  if (!abierto) return <p className="small"><button className="link muted" onClick={() => setAbierto(true)}>{T.tengo}</button></p>
  return (
    <div className="row">
      <input type="password" aria-label={T.clave} placeholder={T.clave} value={clave} autoFocus style={{ width: 220 }}
        onChange={(e) => setClave(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && clave.trim()) void prender() }} />
      <Boton size="sm" disabled={!clave.trim() || ocupado} onClick={prender}>{T.prender}</Boton>
    </div>
  )
}
