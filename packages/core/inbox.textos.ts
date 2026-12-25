// Qué hacer con un ZIP de la Bandeja que no se pudo abrir (core/inbox.ts), según por qué no abrió (core/causas.ts), en castellano y en inglés.
import { textos } from '@paila/shared/idioma'
import type { Causa } from './causas'

const T = textos({
  otroPrograma: { es: 'Abrilo con otro programa y dejá los temas en la Bandeja.', en: 'Open it with another program and leave the tracks in the Inbox.' },
  bajalo: { es: 'Bajalo de nuevo.', en: 'Download it again.' },
  sueltalo: { es: 'Cerrá ese programa y PAILA lo abre.', en: 'Close that program and PAILA will open it.' },
  haceLugar: { es: 'Hacé lugar y PAILA lo abre.', en: 'Free up some room and PAILA will open it.' },
  miraElDisco: { es: 'Fijate que el disco esté bien enchufado.', en: 'Check that the disk is properly plugged in.' },
  nose: { es: 'Probá abrirlo con otro programa o bajalo de nuevo.', en: 'Try opening it with another program, or download it again.' },
  dejo: { es: 'PAILA ya no prueba cada rato.', en: 'PAILA is no longer trying every so often.' },
})

const QUE: Partial<Record<Causa, keyof typeof T>> = {
  clave: 'otroPrograma', formato: 'otroPrograma', roto: 'bajalo', tomado: 'sueltalo', 'sin-lugar': 'haceLugar', 'sin-respuesta': 'miraElDisco', danado: 'miraElDisco',
}
export const consejoZip = (c: Causa) => T[QUE[c] ?? 'nose']
export const dejoZip = () => ` ${T.dejo}`
