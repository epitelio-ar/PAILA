// Arriba de Espacio: lo que guarda PAILA y ocupa lugar (la papelera, los respaldos viejos y dónde se guardan), con el enlace adonde se
// mira cada cosa. Qué renglones van: EspacioPaila.lista.ts. Sin nada guardado no se muestra.
import { useEffect, useState } from 'react'
import type { BackupInfo } from '@paila/shared/types'
import { Boton, Rico } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'
import { Icon } from './icons'
import { irASeccion, type PageKey } from './nav'
import { useLibrePapelera, usePapelera } from './papelera'
import { guardaPaila, type Accion } from './EspacioPaila.lista'

const T = textos({
  titulo: { es: 'Lo que guarda PAILA', en: 'What PAILA keeps' },
  verPapelera: { es: 'Ver la papelera', en: 'See the trash' },
  verRespaldos: { es: 'Ver los respaldos', en: 'See the backups' },
  elegirCarpeta: { es: 'Elegir otra…', en: 'Choose another…' },
  carpetaOk: { es: 'Así está bien', en: "That's fine" },
})

const CARPETA_OK = 'paila.paraHacer.carpetaOk' // el nombre de cuando estaba en «Para hacer»: lo que ya contestó sigue valiendo
const leerCarpetaOk = () => { try { return localStorage.getItem(CARPETA_OK) === '1' } catch { return false } }

export default function EspacioPaila({ onGo }: { onGo: (p: PageKey) => void }) {
  const papelera = usePapelera(), papeleraLibre = useLibrePapelera(papelera)
  const [respaldos, setRespaldos] = useState<BackupInfo[] | null>(null)
  const [carpeta, setCarpeta] = useState<string | null | undefined>(undefined)
  const [carpetaOk, setCarpetaOk] = useState(leerCarpetaOk)
  // los respaldos cambian cuando algo va a la papelera o vuelve (papeleraCambio): se piden junto con ella
  useEffect(() => {
    void window.paila.backups().then(setRespaldos, () => setRespaldos([]))
    void window.paila.backupDir().then(setCarpeta, () => setCarpeta(undefined))
  }, [papelera?.bytes, papelera?.files])
  const filas = guardaPaila({ papelera, papeleraLibre, respaldos, carpetaRespaldos: carpeta, carpetaOk })
  if (!filas.length) return null
  const respaldosDe = () => irASeccion('cfg-respaldos', () => onGo('settings'))
  const hacer: Record<Accion, () => void> = {
    verPapelera: () => onGo('trash'), verRespaldos: respaldosDe, elegirCarpeta: respaldosDe,
    carpetaOk: () => { setCarpetaOk(true); try { localStorage.setItem(CARPETA_OK, '1') } catch { /* sin almacenamiento: vuelve a aparecer al abrir */ } },
  }
  return (
    <ul className="guarda-paila" aria-label={T.titulo}>
      {filas.map((f) => (
        <li key={f.key} data-guarda={f.key}><Icon name={f.icono} size={16} /><span><Rico texto={f.texto} /></span>
          <span className="guarda-botones">{f.acciones.map((a) => <Boton key={a} size="sm" variant="ghost" onClick={hacer[a]}>{T[a]}</Boton>)}</span>
        </li>
      ))}
    </ul>
  )
}
