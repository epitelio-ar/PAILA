// Qué está haciendo un Aplicar y cuántos cambios lleva, para el panel de avance («Ver qué está haciendo» solo decía a qué hora
// empezó: el autor, 23/12). El avance de core/aplicar.ts dice el archivo y un número; el paso sale de ese número y de lo que se
// pidió, en el mismo orden en que se aplica. Los nombres, los tags y las tapas avanzan de a un archivo aunque tenga varios cambios:
// acá se pasan a cambios, para que «faltan N de M» no salte al terminar cada paso.
import type { PendingChange } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'

const T = textos({
  preparando: { es: 'Preparando: espera a que nada más esté leyendo los archivos', en: 'Getting ready: waiting until nothing else is reading the files' },
  papelera: { es: 'Mandando a la papelera', en: 'Sending to the trash' },
  tags: { es: 'Escribiendo nombres y datos', en: 'Writing names and details' },
  mover: { es: 'Moviendo a su carpeta', en: 'Moving to their folders' },
  tapas: { es: 'Poniendo tapas', en: 'Adding covers' },
  reemplazos: { es: 'Reemplazando por copias mejores', en: 'Replacing with better copies' },
  terminando: { es: 'Terminando', en: 'Finishing up' },
})

type Paso = 'papelera' | 'tags' | 'mover' | 'tapas' | 'reemplazos'
/** El orden de core/aplicar.ts (`aplicarTodo`). */
const ORDEN: Paso[] = ['papelera', 'tags', 'mover', 'tapas', 'reemplazos']
const PASO: Record<string, Paso> = { papelera: 'papelera', limpieza: 'papelera', comprimido: 'papelera', mover: 'mover', cover: 'tapas', folderCover: 'tapas', reemplazo: 'reemplazos' }

export interface AvanceConPaso { done: number; paso: string }

/** `lista`: lo que se va a aplicar. Devuelve el comienzo y cómo leer cada aviso de avance (`done` y `total` de core/aplicar.ts). */
export function pasosDelAplicar(lista: Pick<PendingChange, 'field' | 'fileId'>[]): { inicio: AvanceConPaso & { total: number }; en: (p: { done: number; total: number }) => Partial<AvanceConPaso> } {
  let desde = 0
  const pasos = ORDEN.map((paso) => {
    const xs = lista.filter((c) => (PASO[c.field] ?? 'tags') === paso)
    const porArchivo = paso === 'tags' || paso === 'tapas'
    const p = { paso, desde, n: xs.length, avisos: porArchivo ? new Set(xs.map((c) => c.fileId)).size : xs.length }
    desde += xs.length
    return p
  }).filter((p) => p.n > 0)
  const total = lista.length
  return {
    inicio: { done: 0, total, paso: T.preparando },
    en({ done, total: suyo }) {
      if (suyo !== total) return {} // el Aplicar cuenta otra cosa (algo cambió en el medio): queda su número, sin inventar un paso
      for (const p of pasos) {
        const va = done - p.desde
        if (va < p.avisos) return { done: p.desde + Math.floor((Math.max(0, va) * p.n) / p.avisos), paso: T[p.paso] }
        if (done < p.desde + p.n) { // este paso ya terminó: lo que viene es el siguiente
          const sig = pasos[pasos.indexOf(p) + 1]
          return { done: p.desde + p.n, paso: sig ? T[sig.paso] : T.terminando }
        }
      }
      return { done: total, paso: T.terminando }
    },
  }
}
