// Un disco que falta, dicho para que se entienda: con su nombre si lo tiene; si no, con su letra. La ruta sola no decía qué pasaba.
import type { RootInfo } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'

const T = textos({
  nombre: { es: (d: string) => `${d} no está conectado`, en: (d: string) => `${d} isn't connected` },
  letra: { es: (d: string) => `El disco ${d} no está conectado`, en: (d: string) => `Disk ${d} isn't connected` },
  otro: { es: 'Un disco no está conectado', en: "A disk isn't connected" },
})

export function sinConectar(r: Pick<RootInfo, 'path' | 'volumeLabel'>): string {
  const letra = /^[A-Za-z]:/.exec(r.path)?.[0].toUpperCase()
  return r.volumeLabel ? T.nombre(r.volumeLabel) : letra ? T.letra(letra) : T.otro
}
