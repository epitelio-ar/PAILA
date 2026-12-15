// Espacio → «Lo que no es música»: cómo se llama cada clase de archivo que no es un tema y cuál entra tildada de entrada (va a
// la papelera de PAILA al aplicar, y se deshace). La lista la arma core/space.ts (Space.junk); la pantalla es Space.tsx.
import { useEffect, useState } from 'react'
import type { JunkFile } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'
import { Boton } from '@paila/diseno'

const T = textos({
  basura: { es: 'Archivos auxiliares y temporales', en: 'Helper and temporary files' },
  lista: { es: 'Playlists viejas (.m3u)', en: 'Old playlists (.m3u)' },
  imagen: { es: 'Imágenes sueltas', en: 'Loose images' },
  tapaSola: { es: 'Tapas en carpetas que ya no tienen música', en: 'Covers in folders with no music left' },
  proyecto: { es: 'Análisis de otros programas (.asd…)', en: 'Analysis files from other programs (.asd…)' },
  video: { es: 'Videos', en: 'Videos' },
  comprimido: { es: 'Comprimidos sin abrir', en: 'Unopened compressed files' },
  mostrar: { es: 'Ver en la carpeta', en: 'Show in folder' },
  mostrarTip: { es: 'Abre la carpeta en el Explorador, con la imagen marcada', en: 'Opens the folder in Explorer, with the picture selected' },
})

/** El nombre de una clase de archivo (como sale en el resumen y al lado de cada uno). */
export const etiquetaResto = (kind: string): string => (Object.hasOwn(T, kind) ? (T as Record<string, string>)[kind] : kind)

/**
 * Lo que entra tildado: solo lo auxiliar que arma Windows (también las miniaturas del Reproductor en carpetas sin temas). Lo demás
 * (videos, imágenes, comprimidos, playlists y las tapas de carpetas que quedaron sin música) puede ser tuyo: se ve, sin tildar
 * (el autor, 15/12: «¿pensaste bien esa decisión?», sobre tildarlas).
 */
export const vaTildado = (f: JunkFile): boolean => f.kind === 'basura'

/** La imagen chiquita de una tapa que quedó en una carpeta sin música, para decidir mirándola, y el botón para verla en su carpeta. */
export function MiniTapa({ f }: { f: JunkFile }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => { let vivo = true; void window.paila.spaceImagen(f.rootId, f.rel).then((x) => { if (vivo) setSrc(x) }).catch(() => {}); return () => { vivo = false } }, [f.rootId, f.rel])
  return (
    <span className="row" style={{ gap: 6, display: 'inline-flex', verticalAlign: 'middle' }}>
      {src && <img src={src} alt="" width={40} height={40} style={{ objectFit: 'cover', borderRadius: 4 }} />}
      <Boton size="sm" variant="ghost" title={T.mostrarTip} onClick={(e) => { e.preventDefault(); void window.paila.spaceMostrar(f.rootId, f.rel) }}>{T.mostrar}</Boton>
    </span>
  )
}
