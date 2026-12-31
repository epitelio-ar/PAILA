// Los temas de un disco que la persona elige reemplazar, uno por uno (D231): también uno que PAILA no propone (igual, peor, o que solo se
// parece). `planElegidos` mira cómo quedaría cada uno y si se puede, sin tocar nada; `cambiarElegidos` vuelve a mirar cada uno y cambia solo
// los que siguen igual que en la ventana. El cambio es el de siempre (core/replace.ts): la tuya va a la papelera, queda en el Historial y se
// deshace; el archivo que llegó pasa a `usados/`. Nada de acá elige por la persona. Tests: tests/bandeja-elegidos.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import { visible, type Db } from './db'
import { flagList } from './better'
import { motivo } from './changes.textos'
import { fechaDeStat } from './fecha-archivo'
import { comoQueda, puedeSerOtra } from './inbox-como-queda'
import type { InboxFlow } from './inboxflow'
import { breather } from './ops/run'
import { destinoDe } from './reemplazo-destino'
import type { Replacer } from './replace'
import type { Wanted } from './wanted'
import { textos } from '@paila/shared/idioma'
import { notaNueva } from '@paila/shared/llegadas'
import type { ElegidoPlan, ResultadoElegidos } from '@paila/shared/types'

const T = textos({
  yaNoEsta: { es: 'El archivo que llegó cambió o ya no está en la Bandeja', en: 'The file that arrived changed or is no longer in the Inbox' },
  sinPareja: { es: 'No se parece a ningún tema tuyo', en: "It doesn't look like any of your tracks" },
  dosParaUno: { es: 'Elegiste dos archivos para el mismo tema: dejá uno solo', en: 'You chose two files for the same track: leave just one' },
  ocupado: { es: (n: string) => `En esa carpeta ya está «${n}»`, en: (n: string) => `That folder already has «${n}»` },
  cambio: { es: 'Cambió desde que lo viste: no se tocó', en: 'It changed since you saw it: it was not touched' },
})

export interface ElegidosDeps { db: Db; flow: InboxFlow; replacer: Replacer; wanted: Wanted; inRekordbox: (ids: number[]) => number[] }

interface Tuyo { rel: string; title: string | null; size: number; mtime: number; ext: string; kbps: number | null; codec: string | null; grade: string | null; effKbps: number | null; flags: string | null }

/** Qué pasaría con cada uno. `noVa`: por qué ese no se puede (los demás sí). Nada se toca. */
export function planElegidos(d: ElegidosDeps, paths: string[]): ElegidoPlan[] {
  // el tuyo, como está hoy: lo guardado con la llegada es del día en que se revisó
  const tuyo = d.db.prepare(`SELECT f.rel_path AS rel, f.title, f.size, f.mtime, f.ext, f.kbps, f.codec, a.grade, a.eff_kbps AS effKbps, a.flags FROM files f LEFT JOIN analysis a ON a.file_id = f.id WHERE f.id = ? AND ${visible('f')}`)
  const items = [...new Set(paths)].map((p): ElegidoPlan => {
    const r = d.flow.cached(p), vacio = { path: p, name: path.basename(p), fileId: 0, rel: '', newRel: '', title: null, tuya: null, nueva: null, como: 'no-se-sabe' as const, motivo: null, otroTema: false, inRekordbox: false, huella: '' }
    if (!r) return { ...vacio, noVa: T.yaNoEsta }
    if (!r.match) return { ...vacio, noVa: T.sinPareja }
    const m = r.match, st = fs.statSync(p), f = tuyo.get(m.fileId) as unknown as Tuyo | undefined
    if (!f) return { ...vacio, noVa: T.yaNoEsta }
    const ocupa = d.replacer.lugares(m.fileId, p).mismoNombre, { como, motivo } = comoQueda(r, { ...f, flags: flagList(f.flags) })
    return {
      path: p, name: r.name, fileId: m.fileId, rel: f.rel, newRel: destinoDe(f.rel, p, true), title: f.title,
      tuya: { ext: f.ext, kbps: f.kbps, grade: f.grade }, nueva: { ext: r.ext, kbps: r.kbps, grade: notaNueva(r) },
      como, motivo, otroTema: m.kind !== 'mismo' || puedeSerOtra(r.check), inRekordbox: false, noVa: d.flow.noSeToca(p) ?? (ocupa ? T.ocupado(ocupa.name) : null),
      huella: [st.size, fechaDeStat(st), m.fileId, f.rel, f.size, f.mtime, como].join('|'),
    }
  })
  const veces = new Map<number, number>()
  for (const x of items) if (x.fileId) veces.set(x.fileId, (veces.get(x.fileId) ?? 0) + 1)
  const enRb = new Set(d.inRekordbox([...veces.keys()]))
  for (const x of items) { if ((veces.get(x.fileId) ?? 0) > 1) x.noVa ??= T.dosParaUno; x.inRekordbox = enRb.has(x.fileId) }
  return items
}

/** Cambia los de la ventana que se podían (con el candado tomado y el análisis en pausa). Cada uno se vuelve a mirar justo antes: si algo cambió, ese no se toca. */
export async function cambiarElegidos(d: ElegidosDeps, carpeta: string, plan: ElegidoPlan[], on: { progress?: (done: number, total: number, current: string) => void; cancelled?: () => boolean } = {}): Promise<ResultadoElegidos> {
  const out: ResultadoElegidos = { hechos: 0, failed: [] }, van = plan.filter((x) => !x.noVa), batch = `bandeja-${Date.now()}`, breathe = breather()
  const repetido = (x: ElegidoPlan) => van.some((y) => y !== x && y.fileId === x.fileId)
  for (const [i, x] of van.entries()) {
    await breathe()
    if (on.cancelled?.()) { out.sinHacer = van.length - i; break }
    on.progress?.(i, van.length, x.name)
    const [hoy] = planElegidos(d, [x.path]), noVa = hoy.noVa ?? (repetido(x) ? T.dosParaUno : hoy.huella !== x.huella ? T.cambio : null)
    if (noVa) { out.failed.push({ name: x.name, error: noVa }); continue }
    try {
      const r = await d.replacer.replace(x.fileId, x.path, { keepTags: true, keepCover: true, sameName: true, batch })
      out.hechos++
      const u = await d.flow.aUsados(carpeta, x.path)
      if (u.falla) out.failed.push({ name: x.name, error: u.falla })
      d.wanted.replaced(x.fileId, r.replacementId, u.quedo, x.path)
    } catch (e) { out.failed.push({ name: x.name, error: motivo(e) }) }
  }
  if (on.cancelled?.()) out.cancelado = true // también si se apretó durante el último: lo que venga después no se hace
  if (out.hechos) out.failed.push(...await d.flow.zipsUsados(carpeta))
  return out
}
