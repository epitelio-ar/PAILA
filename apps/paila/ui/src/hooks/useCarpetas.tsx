// Las pantallas de carpetas, que van en lugar de toda la ventana (Wizard.tsx): la primera vez, agregar otra y ajustar una. Devuelve cuál toca ver
// (o null) y cómo pedirla. También se piden desde cualquier pantalla con `pedirAjustar` (InicioRecien.tsx, que el Inicio muestra sin
// pasarle nada), y `avisarCambioDeCarpetas` hace leer de nuevo la biblioteca cuando una cambió de tipo.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { AppState, RootInfo, ScanStatus } from '@paila/shared/types'
import type { LibraryStats } from '@paila/shared/tableview'
import { pedirRecorrido } from '../Recorrido'
import UpdateNotice from '../UpdateNotice'
import Wizard from '../Wizard'

const AJUSTAR = 'paila:ajustar-carpeta', CAMBIARON = 'paila:carpetas-cambiaron'
export const pedirAjustar = (rootId: number) => { window.dispatchEvent(new CustomEvent(AJUSTAR, { detail: rootId })) }
export const avisarCambioDeCarpetas = () => { window.dispatchEvent(new CustomEvent(CAMBIARON)) }

interface Biblioteca { state: AppState | null; scan: ScanStatus | null; stats: LibraryStats; refresh: () => Promise<void> }

export function useCarpetas({ state, scan, stats, refresh }: Biblioteca): { pantalla: ReactNode; agregar: () => void; ajustar: (r: RootInfo) => void } {
  const [ver, setVer] = useState<'agregar' | RootInfo | null>(null)
  /** La primera vez sigue ahí mientras mira, aunque la carpeta ya esté agregada: se entra con «Entrar a PAILA». */
  const [empezando, setEmpezando] = useState(false)
  const pedidos = useRef((_id: number | null) => {})
  pedidos.current = (id) => { if (id == null) void refresh(); else setVer(state?.roots.find((r) => r.id === id) ?? null) }
  useEffect(() => {
    const ajustar = (e: Event) => pedidos.current((e as CustomEvent<number>).detail), cambiaron = () => pedidos.current(null)
    window.addEventListener(AJUSTAR, ajustar); window.addEventListener(CAMBIARON, cambiaron)
    return () => { window.removeEventListener(AJUSTAR, ajustar); window.removeEventListener(CAMBIARON, cambiaron) }
  }, [])
  const salir = () => setVer(null), listo = () => { setEmpezando(false); salir(); void refresh() }
  const primera = empezando || !state?.roots.length
  let pantalla: ReactNode = null
  if (state && (primera || ver === 'agregar')) pantalla = <><Wizard key="agregar" primera={primera} scan={scan} stats={stats} onEmpezar={() => { pedirRecorrido(); setEmpezando(true) }} onDone={listo} onCancel={primera ? undefined : salir} /><UpdateNotice /></>
  else if (ver && ver !== 'agregar') pantalla = <Wizard key={ver.id} existing={ver} onDone={listo} onCancel={salir} />
  return { pantalla, agregar: () => setVer('agregar'), ajustar: setVer }
}
