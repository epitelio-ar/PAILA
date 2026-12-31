// Lo que llega entra al Aplicar único (MASTERPLAN-5, 2.4 y etapa 5): una copia mejor que la Bandeja reconoció y verificó (la misma vara de
// siempre: core/inboxflow.ts) queda propuesta sola, "PAILA propone → vos aplicás → podés deshacer". Va en la barra de arriba con todo
// lo demás y se aplica al final del Aplicar (core/aplicar.ts): la copia nueva hereda los nombres, los tags, el lugar y la tapa que ese
// mismo Aplicar le acaba de poner al tema. Cada reemplazo es el de siempre (papelera, tags, tapa, nombre, playlists); juntos son una
// parte de la tanda del Historial y se deshacen con ella (core/history-cadena.ts). Tests: tests/sonido-reemplazos.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import type { Db } from './db'
import type { InboxFlow } from './inboxflow'
import type { Replacer } from './replace'
import type { Wanted } from './wanted'
import { olvidarFalla, propuestas, proponerReemplazos, sacarPropuestas, type Propuesta } from './propuestas'
import { apagados, apagar, claveProp } from './revision-apagados'
import { fraseLlegada } from '@paila/shared/frases-calidad'
import type { InboxResult, MejoresLlegadas } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'
import { sigueIgual } from './fecha-archivo'
import { sinMirarMezcla } from './inbox-mezcla'

const T = textos({
  yaNoEsta: { es: 'El archivo que llegó ya no está en la Bandeja', en: "The file that arrived isn't in the Inbox anymore" },
  cambio: { es: 'El archivo que llegó cambió desde que PAILA lo revisó: se revisa de nuevo', en: 'The file that arrived changed since PAILA checked it: it gets checked again' },
  sinBandeja: { es: 'No hay carpeta de Bandeja', en: "There's no Inbox folder" },
})

/** Lo que la Bandeja dice hoy que se puede reemplazar (la simulación de "Reemplazar todos") queda propuesto; lo que ya no, sale. */
export function proponerDeLaBandeja(db: Db, flow: InboxFlow, carpeta: string | null): number {
  if (!carpeta) return proponerReemplazos(db, [])
  const plan = flow.plan(carpeta)
  return proponerReemplazos(db, plan.replace.map((p) => {
    const r = flow.cached(p.path)
    return { fileId: p.fileId, archivo: p.path, despues: p.newRel, frase: fraseLlegada(r ?? { decision: 'reemplazar', check: null, ext: p.newRel.split('.').pop() ?? '' }) }
  }))
}

/**
 * Las copias mejores que llegaron, para la Bandeja y Sonido (la misma lista): cuáles van a cambiarse (`decision` 'reemplazar') y cuáles no.
 * La que ya falló sigue a la vista, sin tildar y con su motivo: el número del botón, las casillas y la ventana cuentan lo mismo.
 */
export function mejoresLlegadas(db: Db, flow: InboxFlow): MejoresLlegadas {
  const off = apagados(db), reps = propuestas(db, 'reemplazo'), va = (p: Propuesta) => !p.error && !off.has(claveProp(p.fileId, 'reemplazo'))
  // la frase, en el idioma de hoy: la guardada con la propuesta queda en el de cuando se propuso
  const frase = (p: Propuesta) => { const r = p.dato.archivo ? flow.cached(p.dato.archivo) : null; return r ? fraseLlegada(r) : p.dato.frase ?? '' }
  const enLista = reps.filter(va).length
  return { enLista, apagadas: reps.length - enLista, mejores: reps.map((p) => ({ path: p.dato.archivo ?? '', name: path.basename(p.dato.archivo ?? ''), decision: va(p) ? 'reemplazar' : 'apagado', ...(p.error ? { fallo: true } : {}),
    frase: p.error ?? frase(p), artist: null, title: null, fileId: p.fileId, rel: p.rel })) }
}

/** Tilda o destilda copias mejores (siguen en la lista, a la vista; Aplicar saltea las destildadas). Tildar una que falló es probarla de nuevo. */
export function tildarMejores(db: Db, fileIds: number[], on: boolean) {
  apagar(db, fileIds.map((id) => claveProp(id, 'reemplazo')), !on)
  if (on) olvidarFalla(db, 'reemplazo', fileIds)
}

/** ¿El archivo que llegó sigue siendo el que se revisó y para ese tema? (Sin mirar el tema de la biblioteca: lo pudo cambiar este Aplicar.) */
function sigueValiendo(db: Db, flow: InboxFlow, p: Propuesta): string | null {
  const archivo = p.dato.archivo ?? ''
  let st: fs.Stats
  try { st = fs.statSync(archivo) } catch { return T.yaNoEsta }
  const noVa = flow.noSeToca(archivo) // una propuesta de antes: un tema de tu música no reemplaza a nada ni sale de su lugar
  if (noVa) return noVa
  const r = db.prepare('SELECT size, mtime, result FROM inbox_items WHERE path = ?').get(archivo) as { size: number; mtime: number; result: string } | undefined
  if (!r || !sigueIgual(st, r)) return T.cambio
  const res = JSON.parse(r.result) as InboxResult
  return res.decision === 'reemplazar' && !sinMirarMezcla(res) && res.match?.fileId === p.fileId ? null : T.cambio
}

export interface ReemplazarDeps { db: Db; flow: InboxFlow; replacer: Replacer; wanted: Wanted; carpeta: () => string | null }
type Avance = { done: number; total: number; current: string; errors: number }
export interface ResultadoReemplazos { hechos: number; tanda: number | null; failed: { p: Propuesta; error: string }[] }

/**
 * Aplica los reemplazos propuestos (llamar con el candado tomado y el análisis en pausa, como todo el Aplicar). Todos van a la misma tanda
 * del Historial (`sonido-<hora>`); `tanda` es el número del primero, el que usa el Historial para nombrar la tanda.
 */
export async function aplicarReemplazos(d: ReemplazarDeps, props: Propuesta[], avance?: (p: Avance) => void, isCancelled?: () => boolean): Promise<ResultadoReemplazos> {
  const out: ResultadoReemplazos = { hechos: 0, tanda: null, failed: [] }
  const carpeta = d.carpeta()
  const batch = `sonido-${Date.now()}`
  for (const [i, p] of props.entries()) {
    if (isCancelled?.()) break
    avance?.({ done: i, total: props.length, current: p.rel, errors: out.failed.length })
    if (!carpeta) { out.failed.push({ p, error: T.sinBandeja }); continue }
    const motivo = sigueValiendo(d.db, d.flow, p)
    if (motivo) { out.failed.push({ p, error: motivo }); continue }
    try {
      const r = await d.replacer.replace(p.fileId, p.dato.archivo!, { keepTags: true, keepCover: true, sameName: true, batch })
      out.tanda ??= r.replacementId
      out.hechos++
      const u = await d.flow.aUsados(carpeta, p.dato.archivo!)
      if (u.falla) out.failed.push({ p, error: u.falla })
      d.wanted.replaced(p.fileId, r.replacementId, u.quedo, p.dato.archivo!)
      sacarPropuestas(d.db, { ids: [p.id] })
    } catch (e) { out.failed.push({ p, error: (e as Error).message }) }
  }
  return out
}

/**
 * El «Reemplazar» a mano (la ficha del tema, con un archivo que elegiste vos). Se anota en «Mejorar calidad» igual que uno de la Bandeja:
 * sin esto el tema seguía «Pedido» y NAPIA lo volvía a buscar aunque ya lo hubieras cambiado (E206).
 */
export async function reemplazarAMano(d: Pick<ReemplazarDeps, 'replacer' | 'wanted'>, id: number, archivo: string, o: Parameters<Replacer['replace']>[2]) {
  const r = await d.replacer.replace(id, archivo, o)
  d.wanted.replaced(id, r.replacementId, archivo)
  return r
}
