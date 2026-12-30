// Lo que guarda PAILA y ocupa lugar, en la pantalla Espacio (hasta el 29/12 estaba en «Para hacer», en el Inicio): la papelera, los
// respaldos de hace más de un mes y la carpeta de respaldos. Dice cuánto es y dónde mirarlo; no invita a vaciar nada (E176). Acá solo
// se decide qué renglones van y qué dicen (tests/espacio-paila.test.ts); los dibuja EspacioPaila.tsx.
import type { BackupInfo, TrashSummary } from '@paila/shared/types'
import type { LibrePapelera } from '@paila/shared/papelera-vaciar'
import { cant, plural, textos } from '@paila/shared/idioma'
import type { IconName } from './icons'
import { bytes } from './format'

const T = textos({
  papelera: {
    es: (b: string, n: number) => `La papelera ocupa **${b}** (${cant(n, 'archivo', 'archivos')}).`,
    en: (b: string, n: number) => `The trash takes up **${b}** (${cant(n, 'file', 'files')}).`,
  },
  // versiones que PAILA reemplazó, reemplazos deshechos…: lo primero que hay que saber antes de vaciarla
  sinCopia: {
    es: (n: number) => ` **${cant(n, 'archivo', 'archivos')}** no ${plural(n, 'tiene', 'tienen')} otra copia en tu música: si la vaciás, se ${plural(n, 'pierde', 'pierden')}.`,
    en: (n: number) => ` **${cant(n, 'file', 'files')}** ${plural(n, 'has', 'have')} no other copy in your music: emptying it loses ${plural(n, 'it', 'them')}.`,
  },
  sinPerder: { es: (b: string) => ` Sin perder nada se puede borrar **${b}**.`, en: (b: string) => ` You can delete **${b}** without losing anything.` },
  respaldos: {
    es: (n: number, b: string) => `**${cant(n, 'respaldo', 'respaldos')}** de hace más de un mes: **${b}**.`,
    en: (n: number, b: string) => `**${cant(n, 'backup', 'backups')}** older than a month: **${b}**.`,
  },
  carpeta: {
    es: 'Los respaldos se guardan al lado de tu música, en la carpeta _PAILA de cada disco. Si ese disco está justo de lugar, elegí otra carpeta.',
    en: 'Backups are kept next to your music, in the _PAILA folder on each disk. If that disk is short on space, choose another folder.',
  },
})

/** Lo que hace cada botón (EspacioPaila.tsx los conecta). */
export type Accion = 'verPapelera' | 'verRespaldos' | 'elegirCarpeta' | 'carpetaOk'
export interface Renglon { key: string; icono: IconName; texto: string; acciones: Accion[] }
export interface DatosEspacio {
  papelera: TrashSummary | null
  /** Cuánto se borra de la papelera sin perder nada (papelera.ts `useLibrePapelera`); null = todavía no se sabe. */
  papeleraLibre: LibrePapelera | null
  respaldos: BackupInfo[] | null
  /** null = la de fábrica (al lado de la música); undefined = todavía no se sabe */
  carpetaRespaldos: string | null | undefined
  /** la persona dijo "Así está bien" a la carpeta de fábrica */
  carpetaOk: boolean
  ahora?: number
}

/**
 * Un respaldo "viejo": de hace más de un mes y todavía en su lugar (no en la papelera, y con su carpeta a mano). **Una sola regla**
 * para el renglón de Espacio y para el botón «Borrar respaldos viejos» de Configuración: antes el renglón contaba solo los enteros y
 * el botón sumaba los que se cortaron a la mitad y las copias completas de cualquier fecha, y daban números distintos (09/12).
 * Los cortados cuentan: ocupan lugar igual y el botón también los manda a la papelera.
 */
export const VIEJO_MS = 30 * 24 * 3600_000
export const respaldosViejos = (r: BackupInfo[], ahora = Date.now()) =>
  r.filter((b) => b.exists && !b.trashDir && ahora - Date.parse(b.createdAt) > VIEJO_MS)

/** Los renglones que tienen algo para decir. Vacío: no se muestra nada. */
export function guardaPaila(d: DatosEspacio): Renglon[] {
  const out: Renglon[] = [], p = d.papelera, l = d.papeleraLibre
  // mientras no se sabe qué tiene otra copia, dice cuánto ocupa y nada más
  if (p && (p.bytes > 0 || p.files > 0)) {
    out.push({ key: 'papelera', icono: 'trash', texto: T.papelera(bytes(p.bytes), p.files) + (l?.sinCopia ? T.sinCopia(l.sinCopia) : '') + (l && l.bytes > 0 ? T.sinPerder(bytes(l.bytes)) : ''), acciones: ['verPapelera'] })
  }
  const viejos = d.respaldos ? respaldosViejos(d.respaldos, d.ahora) : []
  if (viejos.length) out.push({ key: 'respaldos', icono: 'history', texto: T.respaldos(viejos.length, bytes(viejos.reduce((a, x) => a + x.bytes, 0))), acciones: ['verRespaldos'] })
  // la carpeta de fábrica solo se menciona si ya hay respaldos ocupando lugar al lado de la música
  if (d.carpetaRespaldos === null && !d.carpetaOk && (d.respaldos ?? []).some((b) => b.exists && !b.trashDir)) {
    out.push({ key: 'carpeta', icono: 'folder', texto: T.carpeta, acciones: ['elegirCarpeta', 'carpetaOk'] })
  }
  return out
}
