// "Dónde buscar": con más de una carpeta de música, elegir si una herramienta mira todo o solo una (nota del autor, 31/10:
// "duplicados busca en todos los temas, no solo en la carpeta que le di"). Con una sola carpeta no se muestra.
import type { RootInfo } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'

const T = textos({
  donde: { es: 'Buscar en', en: 'Look in' },
  todas: { es: 'Todas tus carpetas', en: 'All your folders' },
  noEsta: { es: '(no está conectada)', en: '(not connected)' },
})

/** El nombre corto de una carpeta: la última parte de la ruta y, si es un disco aparte, su nombre. */
export const nombreCarpeta = (r: RootInfo) => {
  const ult = r.path.split(/[\\/]/).filter(Boolean).pop() ?? r.path
  return r.volumeLabel && !ult.includes(r.volumeLabel) ? `${ult} · ${r.volumeLabel}` : ult
}

export function DondeBuscar({ roots, value, onChange, disabled }: { roots: RootInfo[]; value: number | null; onChange: (id: number | null) => void; disabled?: boolean }) {
  if (roots.length < 2) return null
  return (
    <label className="small donde-buscar">
      {T.donde}{' '}
      <select value={value ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
        <option value="">{T.todas}</option>
        {roots.map((r) => <option key={r.id} value={r.id} disabled={!r.available} title={r.path}>{nombreCarpeta(r)}{r.available ? '' : ` ${T.noEsta}`}</option>)}
      </select>
    </label>
  )
}
