// El disco entero por carpeta (05/12, lo que hacen bien Picard y beets): los temas de una misma carpeta casi siempre son del mismo
// disco. En vez de elegir el disco tema por tema (y que uno quede en el vivo, otro en una recopilación y otro en el de estudio),
// se elige el disco que comparten más temas de la carpeta y se les propone a todos el mismo nombre y el mismo año.
import { normalize } from './duplicates'

/** Un disco donde aparece una grabación que coincide con el tema (por el sonido o por el nombre). */
export interface DiscoCandidato { id: string; titulo: string; anio: string | null; grupo: string | null; /** oficial y de estudio (no vivo, recopilación ni pirata) */ normal: boolean }
export interface TemaCarpeta { fileId: number; carpeta: string; discos: DiscoCandidato[]; /** el disco que ya dice su tag */ albumHoy: string | null }
export interface DiscoElegido { album: string; year: string | null; releaseId: string; /** cuántos temas de la carpeta están en ese disco */ temas: number; deCarpeta: number; normal: boolean }

/** Con menos temas no se puede decir que la carpeta es un disco. */
export const MIN_TEMAS = 3
/** Qué parte de la carpeta tiene que estar en el disco elegido. */
export const PARTE = 0.6

const claveDisco = (d: DiscoCandidato) => d.grupo ?? `t:${normalize(d.titulo)}`

/**
 * Para cada carpeta con 3 temas o más: el disco que comparten más temas (si son el 60 % o más de la carpeta). A igual cantidad,
 * el que coincide con el tag de disco que ya tienen, después el oficial de estudio, después el más viejo. Devuelve, por tema, el
 * disco elegido (solo los temas que aparecen en él).
 */
export function discoPorCarpeta(temas: TemaCarpeta[]): Map<number, DiscoElegido> {
  const out = new Map<number, DiscoElegido>()
  const porCarpeta = new Map<string, TemaCarpeta[]>()
  for (const t of temas) porCarpeta.set(t.carpeta, [...(porCarpeta.get(t.carpeta) ?? []), t])
  for (const grupo of porCarpeta.values()) {
    if (grupo.length < MIN_TEMAS) continue
    const votos = new Map<string, { temas: Set<number>; discos: DiscoCandidato[] }>()
    for (const t of grupo) for (const d of t.discos) {
      const k = claveDisco(d)
      const v = votos.get(k) ?? { temas: new Set(), discos: [] }
      v.temas.add(t.fileId); v.discos.push(d); votos.set(k, v)
    }
    const tags = new Set(grupo.map((t) => t.albumHoy && normalize(t.albumHoy)).filter(Boolean))
    const anio = (v: { discos: DiscoCandidato[] }) => v.discos.map((d) => d.anio ?? '9999').sort()[0]
    const coincideTag = (v: { discos: DiscoCandidato[] }) => (v.discos.some((d) => tags.has(normalize(d.titulo))) ? 1 : 0)
    const normal = (v: { discos: DiscoCandidato[] }) => (v.discos.some((d) => d.normal) ? 1 : 0)
    const mejor = [...votos.values()].sort((a, b) => b.temas.size - a.temas.size || coincideTag(b) - coincideTag(a) || normal(b) - normal(a) || anio(a).localeCompare(anio(b)))[0]
    if (!mejor || mejor.temas.size < MIN_TEMAS || mejor.temas.size < grupo.length * PARTE) continue
    // el nombre y el id del disco: la edición oficial más vieja de ese disco; el año, el más viejo de todas sus ediciones
    const ed = [...mejor.discos].sort((a, b) => Number(b.normal) - Number(a.normal) || (a.anio ?? '9999').localeCompare(b.anio ?? '9999'))[0]
    const year = anio(mejor) === '9999' ? null : anio(mejor)
    for (const id of mejor.temas) out.set(id, { album: ed.titulo, year, releaseId: ed.id, temas: mejor.temas.size, deCarpeta: grupo.length, normal: ed.normal })
  }
  return out
}
