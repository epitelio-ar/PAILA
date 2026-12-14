// De dónde son los datos, donde se muestran datos de Discogs: sus condiciones de uso piden decirlo («Data provided by
// Discogs», con su nombre tal cual). Revisión del 13/12/2026, docs/pruebas/2026-12-13-condiciones-de-uso.md. Confirmado en
// sus condiciones el 14/12 (D209b): el enlace va a la página que tiene esos datos (una edición, o la búsqueda del tema si
// salen de varias), no a la portada. (Last.fm salió de PAILA el 14/12, D213.)
import type { PaginaDiscogs } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'

const T = textos({
  // la frase de Discogs va tal cual en inglés: es la que piden sus condiciones
  discogs: { es: 'Datos de Discogs (Data provided by Discogs)', en: 'Data provided by Discogs' },
})

/** `discogs`: true (datos de Discogs sin una página propia: va a su sitio) o la página donde están esos datos. */
export default function Atribucion({ discogs }: { discogs?: boolean | PaginaDiscogs }) {
  if (!discogs) return null
  return (
    <div className="muted small atribucion">
      <button type="button" className="link" onClick={() => void (typeof discogs === 'object' ? window.paila.onlineAbrirDiscogs(discogs) : window.paila.onlineAbrirSitio('discogs'))}>{T.discogs}</button>
    </div>
  )
}
