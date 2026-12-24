// El cover.jpg de un disco cuyos temas ya llevan su tapa adentro: sale de esa misma imagen, nunca de otra. Con «Eye In The Sky» de The
// Alan Parsons Project los 10 temas tenían la tapa original (500×499) y se proponía la de una reedición (599×591) solo para la
// carpeta, que quedaba con una tapa y los temas con otra (el autor, 23/12). Lo usa core/covers.ts (`decide`).
// Y en qué carpetas se pone: un disco doble tiene una por CD, y en la que ya tiene una igual o más grande no se escribe.
import path from 'node:path'
import { side, type CoverStore } from './coverstore'
import { SAME_COVER, coverDistance, thumb } from './coversimilar'
import { mejoraCarpeta } from './foldercover'
import { tapaDeAdentro, unoPorCarpeta } from './tapa-adentro'
import type { CoverProposal } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'

const T = textos({
  deLosTemas: { es: 'la que ya llevan los temas', en: 'the one the tracks already have' },
  distintas: { es: 'Los temas no llevan todos la misma tapa: para no elegir una al azar, la carpeta queda como está', en: "The tracks don't all have the same cover: rather than pick one at random, the folder stays as it is" },
  png: { es: 'Los temas ya llevan su tapa, pero en PNG, y el cover.jpg tiene que ser JPG: la carpeta queda como está', en: 'The tracks already have their cover, but as a PNG, and cover.jpg has to be a JPG: the folder stays as it is' },
})

type Tapa = NonNullable<ReturnType<typeof tapaDeAdentro>>

/** Lo que suelta la ventana entre un paso y otro (core/ops/run.ts, `breather`). */
type Ceder = () => Promise<void>

/** ¿Son todas la misma imagen? Con otro tamaño u otra compresión también vale; si no se pueden comparar, no. */
async function lasMismas(tapas: Tapa[], ffmpeg: string | null, ceder: Ceder): Promise<boolean> {
  if (tapas.length < 2) return true
  const primera = ffmpeg ? thumb(ffmpeg, tapas[0].bytes) : null
  if (!primera) return false
  for (const t of tapas.slice(1)) {
    await ceder() // achicar cada una lleva hasta 0,4 s: 12 seguidas trababan la ventana 4,9 s (revisión de E202)
    const otra = thumb(ffmpeg!, t.bytes)
    if (!otra || coverDistance(primera, otra) > SAME_COVER) return false
  }
  return true
}

/** Un tema por cada carpeta del disco donde esa imagen mejora lo que hay: ahí, y solo ahí, se escribe el cover.jpg. */
export function carpetasQueMejoran(ids: number[], pathOf: (id: number) => string | null, store: CoverStore, sha: string): number[] {
  const unos = unoPorCarpeta(ids, pathOf), bytes = unos.length ? store.get(sha) : null
  return bytes ? unos.filter((id) => mejoraCarpeta(path.dirname(pathOf(id)!), bytes)) : []
}

/** La propuesta con la cantidad de carpetas donde de verdad se va a escribir. Si no queda ninguna y los temas no se tocan, no hay nada que proponer (`why`). */
export function conCarpetas(p: CoverProposal, ids: number[], pathOf: (id: number) => string | null, store: CoverStore, why: string): CoverProposal {
  if (!p.proposed || !p.folderFile) return p
  const carpetas = carpetasQueMejoran(ids, pathOf, store, p.proposed.sha).length
  if (carpetas) return { ...p, carpetas }
  return { ...p, folderFile: false, windowsFolder: false, ...(p.embed ? {} : { proposed: null, why }) }
}

/**
 * Lo que se propone para la carpeta cuando los temas no se tocan: la tapa que llevan adentro (la más grande, si la tienen en varios
 * tamaños). Si llevan tapas distintas o está solo en PNG, el motivo y nada más. Vacío = no hay nada que mejorar: no se pudieron leer,
 * o la carpeta ya tiene una igual o más grande (nunca se pisa una buena con una peor).
 */
export async function tapaParaCarpeta(files: (string | null)[], carpeta: CoverProposal['folder'], windowsFolder: boolean, ffmpeg: string | null, store: CoverStore, ceder: Ceder): Promise<Partial<CoverProposal>> {
  const porImagen = new Map<string, Tapa>()
  for (const f of files) {
    await ceder()
    const t = tapaDeAdentro(f)
    if (t) porImagen.set(t.bytes.toString('base64'), t)
  }
  const tapas = [...porImagen.values()].sort((a, b) => side(b.info) - side(a.info))
  if (!tapas.length) return {}
  if (!(await lasMismas(tapas, ffmpeg, ceder))) return { why: T.distintas }
  const jpg = tapas.find((t) => t.info.mime === 'image/jpeg')
  if (!jpg) return { why: T.png }
  if (side(jpg.info) <= side(carpeta)) return {}
  const { width, height } = jpg.info
  return { proposed: { sha: store.put(jpg.bytes), width, height, bytes: jpg.bytes.length, source: T.deLosTemas }, folderFile: true, windowsFolder, why: null }
}
