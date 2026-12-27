// El aviso que aparece solo cuando algo falla al usar PAILA (un disco lleno, una clave que el servicio no aceptó, la base
// dañada): el mismo control del Chequeo, con su arreglo, abajo a la derecha. Lo manda el proceso principal (electron/chequeo.ts).
// Y, al abrir, una sola vez: cuántas copias salieron de la lista porque cambió el criterio de Duplicados (core/propuestas.ts).
import { useEffect, useState } from 'react'
import type { Control } from '@paila/shared/types'
import { Boton } from '@paila/diseno'
import { cant, textos } from '@paila/shared/idioma'
import { toast } from './toast'
import { Icon } from './icons'
import { ControlFila, irAl } from './Chequeo'
import type { PageKey } from './nav'

const T = textos({
  titulo: { es: 'PAILA se dio cuenta de algo', en: 'PAILA noticed something' },
  verChequeo: { es: 'Ver el Chequeo', en: 'See the health check' },
  cerrar: { es: 'Cerrar', en: 'Close' },
  repetidosRetirados: {
    es: (k: number) => `PAILA cambió cómo reconoce los duplicados y ${k === 1 ? 'sacó de la lista 1 copia que iba' : `sacó de la lista ${k} copias que iban`} a la papelera. No se tocó ningún archivo: miralas de nuevo en Duplicados.`,
    en: (k: number) => `PAILA changed how it recognises duplicates and took ${cant(k, 'copy', 'copies')} off the list of what was going to the Trash. No file was touched: check them again in Duplicates.`,
  },
})

export default function AvisoChequeo({ onGo }: { onGo: (p: PageKey) => void }) {
  const [c, setC] = useState<Control | null>(null)
  useEffect(() => window.paila.onChequeoAviso(setC), [])
  useEffect(() => { void window.paila.repetidosRetirados?.().then((k) => { if (k) toast(T.repetidosRetirados(k), 'info') }).catch(() => null) }, [])
  if (!c) return null
  return (
    <div className="update-notice chequeo-aviso" role="status">
      <div className="update-head"><Icon name="alert" size={16} /><b>{T.titulo}</b></div>
      <ControlFila key={c.id} c={c} onCambio={setC} onGo={onGo} abierto />
      <div className="row">
        <Boton size="sm" variant="ghost" onClick={() => { irAl(onGo, 'settings', 'cfg-chequeo'); setC(null) }}>{T.verChequeo}</Boton>
        <Boton size="sm" variant="ghost" onClick={() => setC(null)}>{T.cerrar}</Boton>
      </div>
    </div>
  )
}
