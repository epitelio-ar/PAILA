// El registro de tropiezos (el autor, 05/12: "que proactivamente revises todos esos problemas que viene teniendo el programa y que
// vengo teniendo yo para usarlo"): solo con el modo creador prendido (core/creador.ts), PAILA y NAPIA anotan solos, sin que haya que
// apretar nada, cada cosa que no salió: búsquedas sin resultado, tareas con errores, archivos que no se pudieron escribir, lo que se
// deshizo y los grupos marcados "No son repetidos". Va a tropiezos/AAAA-MM-DD.jsonl, al lado de las notas de uso; nada sale de la
// compu. Una revisión periódica lo lee, junta lo que se repite y lo arregla (docs/TRASPASO.md, "Tropiezos").
import fs from 'node:fs'
import path from 'node:path'
import { creadorActivo } from './creador'

export const CARPETA_TROPIEZOS = 'tropiezos'
/** Por día, como mucho esto (si algo se repite sin parar, alcanza con ver que se repite). */
const MAX_DIA = 4 * 1024 * 1024

export type TipoTropiezo =
  | 'tarea' // una tarea terminó con error o con archivos que no se pudieron
  | 'deshecho' // se deshizo algo desde el Historial
  | 'noSonRepetidos' // un grupo de Duplicados (u otro grupo del estado) marcado como que no va
  | 'noEncontrado' // NAPIA: temas que no se encontraron o fallaron
  | 'disco' // NAPIA: un disco que no apareció con el nombre escrito, o la carpeta entera que no llegó
  | 'error' // un error suelto anotado en el registro
  | 'lento' // un pedido de la ventana que dejó ocupado el proceso principal (core/vigia.ts)
  | 'clicSuelto' // un clic en algo que no es un botón: tiene la manito o se insistió (@paila/diseno src/uso.ts, vía core/uso.ts; M28)

export interface Tropiezo { tipo: TipoTropiezo; app: 'PAILA' | 'NAPIA'; detalle: Record<string, unknown> }

const dos = (n: number) => String(n).padStart(2, '0')
const dia = (d: Date) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`

/**
 * Anota un tropiezo si el modo creador está prendido en `datos` (la carpeta de datos de PAILA). Nunca falla: un registro que no se
 * pudo escribir no tiene que trabar nada. Devuelve si se anotó.
 */
export function anotarTropiezo(datos: string, t: Tropiezo, version = '', ahora = new Date()): boolean {
  try {
    if (!creadorActivo(datos)) return false
    const dir = path.join(datos, CARPETA_TROPIEZOS)
    fs.mkdirSync(dir, { recursive: true })
    const f = path.join(dir, `${dia(ahora)}.jsonl`)
    try { if (fs.statSync(f).size > MAX_DIA) return false } catch { /* todavía no existe */ }
    fs.appendFileSync(f, `${JSON.stringify({ hora: ahora.toISOString(), app: t.app, version, tipo: t.tipo, ...t.detalle })}\n`)
    return true
  } catch { return false }
}

/** Lo anotado (para la revisión y los tests), del más viejo al más nuevo. */
export function leerTropiezos(datos: string): (Record<string, unknown> & { hora: string; tipo: TipoTropiezo })[] {
  const dir = path.join(datos, CARPETA_TROPIEZOS)
  let archivos: string[] = []
  try { archivos = fs.readdirSync(dir).filter((x) => x.endsWith('.jsonl')).sort() } catch { return [] }
  return archivos.flatMap((a) => fs.readFileSync(path.join(dir, a), 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)] } catch { return [] } }))
}
