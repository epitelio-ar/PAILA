// La parte del Aplicar único (core/aplicar.ts, paso 1b) que no es de temas: los archivos que no son música (Espacio) y los
// comprimidos ya abiertos (ZIP/RAR) van a la papelera, cada uno en su tanda (core/propuestas-rutas.ts, M18). Salió de aplicar.ts
// para que entre en el tope de renglones. Tests: tests/aplicar.test.ts, tests/barra-cuenta-caminos.test.ts.
import path from 'node:path'
import { textos } from '@paila/shared/idioma'
import type { CarpetaPapelera } from '@paila/shared/types'
import type { AplicarDeps, Parte, ResultadoAplicar } from './aplicar'
import type { Marcha } from './aplicar-avance'
import type { Cuenta } from './lista-vista'
import type { Db } from './db'
import { cambioDesde } from './propuestas'
import { idDeRuta, marcarFalladaRuta, type PropuestaRuta } from './propuestas-rutas'
import { vaciarOrigen } from './restos'

const T = textos({
  sinHerramienta: { es: 'Esta parte no se puede aplicar desde acá', en: "This part can't be applied from here" },
})

/**
 * Lo de Espacio y ZIP/RAR a la papelera. Lo que cambió desde que se miró no se toca y vuelve con el motivo (riesgo 2); lo que llegó a
 * la papelera sale de la lista en el momento en que se anota (organizer.ts, `logMove`; archive/papelera.ts); lo que no se pudo queda
 * aparte, con el motivo; y si se cancela, lo que no llegó a irse queda en la lista como estaba.
 */
export async function papeleraRutas(d: AplicarDeps, rutas: PropuestaRuta[], res: ResultadoAplicar, lotes: Partial<Record<Parte | 'carpetas', number>>, cuenta: Cuenta, marcha: Marcha, isCancelled?: () => boolean) {
  const { db } = d
  cuenta.enviar(rutas.map(idDeRuta))
  const falla = (p: PropuestaRuta, error: string) => { marcarFalladaRuta(db, p.id, error); res.failed.push({ fileId: 0, rel: p.rel, error }); cuenta.marcar('fallaron', [idDeRuta(p)]) }
  const limp = rutas.filter((p) => p.tipo === 'limpieza'), zips = rutas.filter((p) => p.tipo === 'comprimido')
  if (limp.length) {
    marcha.ahora(limp[0].rel)
    if (!d.space || !d.rootPath) for (const p of limp) falla(p, T.sinHerramienta)
    else {
      const van: PropuestaRuta[] = []
      for (const p of limp) {
        const root = d.rootPath(p.rootId)
        const cambio = cambioDesde(root ? path.join(root, ...p.rel.split('/')) : null, p)
        if (cambio) falla(p, cambio); else van.push(p)
      }
      if (van.length) {
        // por carpeta de música y ruta: con dos carpetas y la misma ruta adentro, el que sí se movió no se lleva el error del otro (m4)
        const k = (x: { rootId: number; rel: string }) => `${x.rootId}|${x.rel}`
        const ids = new Map(van.map((p) => [k(p), idDeRuta(p)]))
        const r = await d.space.trashFiles(van.map((p) => ({ rootId: p.rootId, rel: p.rel })), { onStep: marcha.porArchivo((s) => ids.get(k({ rootId: s.rootId!, rel: s.src }))), isCancelled })
        const mal = new Map(r.failed.map((f) => [k(f), f.error]))
        for (const p of van) if (mal.has(k(p))) falla(p, mal.get(k(p))!)
        const hechos = new Set(r.hechos.map(k)), fueron = van.filter((p) => hechos.has(k(p))) // lo anotado, no «lo que no falló»
        marcha.listo(fueron.map(idDeRuta), true)
        res.partes.limpieza = r.moved
        if (r.batchId) lotes.limpieza = r.batchId
        carpetasDe(res, r.carpetas)
        // las carpetas que quedaron vacías al sacar lo que no era música (los restos de un Organizar: V55) se sacan, como al mover
        const carpetas = fueron.length ? vaciarOrigen(db, d.rootPath, fueron.map((p) => ({ rootId: p.rootId, from: p.rel }))) : null
        if (carpetas) lotes.carpetas = carpetas
      }
    }
  }
  if (zips.length && !isCancelled?.()) {
    marcha.ahora(zips[0].rel)
    if (!d.archiveTrash) for (const p of zips) falla(p, T.sinHerramienta)
    else {
      const conPlan = zips.filter((p) => p.dato.plan)
      for (const p of zips) if (!p.dato.plan) falla(p, T.sinHerramienta)
      const de = new Map(conPlan.map((p) => [p.dato.plan!.archiveId, p]))
      const r = await d.archiveTrash.applyMany(conPlan.map((p) => p.dato.plan!), { onStep: marcha.porArchivo((s) => { const p = de.get(s.data.archiveId); return p && idDeRuta(p) }), isCancelled })
      const hechos = new Set(r.hechos)
      for (const [aid, p] of de) { const f = r.failed.find((x) => x.archiveId === aid); if (f) falla(p, f.error) }
      marcha.listo([...hechos].map((aid) => idDeRuta(de.get(aid)!)), true)
      res.partes.comprimidos = hechos.size
      if (r.batch) lotes.comprimidos = r.batch
      carpetasDe(res, r.carpetas)
    }
  }
}

/** Las carpetas que creó en la papelera cada parte de este Aplicar: «Borrar definitivo» borra esas y ninguna otra. */
export function carpetasDe(res: ResultadoAplicar, cs: CarpetaPapelera[] | undefined) { if (cs?.length) (res.papeleraCarpetas ??= []).push(...cs) }

/** Una sola tanda de carpetas por Aplicar: las de la limpieza y las que vació el mover (un solo deshacer). */
export function juntarCarpetas(db: Db, lotes: Partial<Record<Parte | 'carpetas', number>>, tanda: number) {
  if (lotes.carpetas && lotes.carpetas !== tanda) db.prepare('UPDATE empty_dirs_log SET batch = ? WHERE batch = ?').run(lotes.carpetas, tanda)
  else lotes.carpetas = tanda
}
