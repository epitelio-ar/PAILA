// Lo de abajo de todo en Bajando (NAPIA): adónde van los temas y su carpeta, cuántos se descartaron por calidad falsa o baja (Calidad.tsx),
// lo que NAPIA aprendió de quién baja (Fuentes.tsx), los cortes normales y, para quien lo busque, el detalle: la conexión y lo que dice
// sockseek. Nada de esto hace falta mirarlo para bajar: por eso va al final, en letra chica.
import { useState, type ReactNode } from 'react'
import { Info } from '@paila/diseno'
import type { FirewallDiag, PuertoInfo, RunStatus } from '@paila/shared/napia'
import { textos } from '@paila/shared/idioma'
import { ResumenCalidad } from './Calidad'
import { ResumenFuentes } from './Fuentes'
import Puerto from './Puerto'
import { TIP, n } from './textos'

const T = textos({
  cortes: {
    es: (c: string) => `sockseek tuvo ${c} ${c === '1' ? 'corte' : 'cortes'} con otros usuarios: es normal, prueba solo con otro.`,
    en: (c: string) => `sockseek had ${c} dropped ${c === '1' ? 'connection' : 'connections'} with other users: that's normal, it tries another one on its own.`,
  },
  abrirCarpeta: { es: 'Abrir la carpeta', en: 'Open folder' },
  ocultarDetalle: { es: 'Ocultar el detalle', en: 'Hide the details' },
  verDetalle: { es: 'Ver el detalle (la conexión y lo que dice sockseek)', en: 'See the details (the connection and what sockseek says)' },
  verConexion: { es: 'Ver cómo está la conexión', en: 'See how the connection is doing' },
})

interface Props {
  status: RunStatus | null
  running: boolean
  puerto: PuertoInfo | null
  onProbarPuerto: () => void
  onFirewall: (f: FirewallDiag | null) => void
  vanA?: ReactNode
  folder?: string | null
  /** Más cosas para hacer, antes del detalle (lo que terminó: Termino.tsx). */
  children?: ReactNode
}

export default function PieBajada({ status, running, puerto, onProbarPuerto, onFirewall, vanA, folder, children }: Props) {
  const [detalle, setDetalle] = useState(false)
  // no se conectó con nadie o el router se trabó: no se dice «cortes normales»
  const sinConexion = status?.problem?.kind === 'noConecta' || status?.problem?.kind === 'routerTrabado'
  return (
    <footer className="pie-bajada small">
      {status?.calidad && <ResumenCalidad cuenta={status.calidad} />}
      <ResumenFuentes fama={status?.fama} />
      {!!status?.peerErrors && !sinConexion && <p className="muted">{T.cortes(n(status.peerErrors))}<Info tip={TIP.cortes} /></p>}
      <div className="pie-bajada-links">
        {vanA && <span className="muted">{vanA}</span>}
        {folder && <button type="button" className="link" onClick={() => window.napia.openFolder(folder)}>{T.abrirCarpeta}</button>}
        {children}
        <button type="button" className="link" aria-expanded={detalle} onClick={() => setDetalle(!detalle)}>{detalle ? T.ocultarDetalle : status?.log.length ? T.verDetalle : T.verConexion}</button>
      </div>
      {/* el puerto de esta corrida (con la prueba desde afuera) o, antes de bajar, el de la última prueba */}
      {detalle && status?.problem?.kind !== 'noConecta' && <Puerto puerto={status?.puerto ?? (running ? null : puerto)} onProbar={running ? undefined : onProbarPuerto} onFirewall={onFirewall} />}
      {detalle && !!status?.log.length && <pre className="registro">{status.log.join('\n')}</pre>}
    </footer>
  )
}
