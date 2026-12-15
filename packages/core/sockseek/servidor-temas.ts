// NAPIA: actuar sobre un tema de una lista que está bajando por la conexión única (servidor.ts), sin cortar la lista. El servidor
// de sockseek ya sabe hacerlo por cada trabajo («job»): cancelarlo (`/api/jobs/{id}/cancel`, sirve también para uno que espera
// su turno: probado el 15/12 en modo simulado) o dejar la copia que está bajando y probar la siguiente (`/next-candidate`). Acá
// se encuentra el trabajo de un tema entre los de la lista (GET /api/jobs?workflowId=…&includeAll=true): cada tema es un trabajo
// «song» cuya `queryText` es «Artista - Título», como lo arma sockseek. El autor, 15/12: «sacar de los siguientes de la lista con
// una x»; y que una cola enorme no clave un tema. Puro: tests/napia-1-1-6.test.ts.

export type AccionTema = 'sacar' | 'otraFuente'

/** La ruta de la API para cada acción. */
export const RUTA_ACCION: Record<AccionTema, string> = { sacar: 'cancel', otraFuente: 'next-candidate' }

/** Lo que importa de cada trabajo de la lista (JobSummaryDto de sockseek). */
export interface TrabajoTema { jobId: string; kind?: string; lifecycleState?: string; queryText?: string | null; itemName?: string | null }

/** Para comparar: minúsculas, sin tildes, sin «feat. Fulano» ni lo que va entre paréntesis, con un espacio entre palabras. */
export function normal(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/\s*[([][^)\]]*[)\]]/g, ' ')
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s.*?(?=\s-\s|$)/g, '')
    .replace(/[^\p{L}\p{N}-]+/gu, ' ').replace(/\s+/g, ' ').trim()
}

/**
 * El trabajo de ese tema: primero el que se llama exactamente «Artista - Título»; si no, uno que tenga el título entero y el
 * artista (sockseek puede sacar el «feat.» o lo de entre paréntesis). Nunca uno ya terminado. null: no está (o no se sabe cuál).
 */
export function trabajoDeTema(jobs: TrabajoTema[], artist: string, title: string): TrabajoTema | null {
  const temas = jobs.filter((j) => (j.kind ?? 'song').toLowerCase() === 'song' && j.lifecycleState !== 'Terminal')
  const nombre = (j: TrabajoTema) => normal(j.queryText ?? j.itemName ?? '')
  const a = normal(artist), t = normal(title)
  const exacto = temas.filter((j) => nombre(j) === `${a} - ${t}`)
  if (exacto.length === 1) return exacto[0]
  const parecidos = temas.filter((j) => { const n = ` ${nombre(j)} `; return n.includes(` ${t} `) && n.includes(` ${a} `) })
  return parecidos.length === 1 ? parecidos[0] : null
}

/**
 * Busca el trabajo del tema entre los de la lista (`workflowId`) y le pide al servidor la acción. `pedir`: la API del servidor con
 * la clave (null si falló). false: no está, ya terminó o el servidor no lo aceptó.
 */
export async function actuarSobreTema(pedir: (ruta: string, metodo?: string) => Promise<unknown>, workflowId: string, artist: string, title: string, accion: AccionTema): Promise<boolean> {
  const jobs = await pedir(`/api/jobs?workflowId=${workflowId}&includeAll=true`)
  const j = Array.isArray(jobs) ? trabajoDeTema(jobs as TrabajoTema[], artist, title) : null
  return !!j && (await pedir(`/api/jobs/${j.jobId}/${RUTA_ACCION[accion]}`, 'POST')) !== null
}
