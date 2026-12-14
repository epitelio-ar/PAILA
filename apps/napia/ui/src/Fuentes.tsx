// NAPIA usa los datos de cada resultado de Soulseek (DECISIONES 09/12), en la pantalla de la bajada: un renglón con lo que
// NAPIA aprendió de los usuarios (a cuántos busca primero, deja para el final o no usa), con una ⓘ que explica todo. Las
// palabras, y lo que se dice de cada tema que está bajando (`subAnuncio`), están en anuncio.ts.
import { Info } from '@paila/diseno'
import type { CuentaFama } from '@paila/shared/napia'
import { fraseFuentes, tipFuentes } from './anuncio'

export { subAnuncio } from './anuncio'

/** El renglón de lo que NAPIA aprendió de los usuarios (nada hasta que le bajó a alguno). */
export function ResumenFuentes({ fama }: { fama: CuentaFama | null | undefined }) {
  const frase = fraseFuentes(fama)
  if (!frase) return null
  return <p className="muted small" style={{ margin: 'var(--sp-1) 0 0' }}>{frase}<Info tip={tipFuentes()} /></p>
}
