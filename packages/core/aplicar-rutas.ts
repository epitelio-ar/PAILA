// La parte del Aplicar único (core/aplicar.ts, paso 1b) que no es de temas: los archivos que no son música (Espacio) y los
// comprimidos ya abiertos (ZIP/RAR) van a la papelera, cada uno en su tanda (core/propuestas-rutas.ts, M18). Salió de aplicar.ts
// para que entre en el tope de renglones. Tests: tests/aplicar.test.ts, tests/barra-cuenta-caminos.test.ts.
import path from 'node:path'
import { textos } from '@paila/shared/idioma'
import type { CarpetaPapelera } from '@paila/shared/types'
import type { AplicarDeps, Avance, Parte, ResultadoAplicar } from './aplicar'
import type { Cuenta } from './lista-vista'
import { cambioDesde } from './propuestas'
import { idDeRuta, marcarFalladaRuta, sacarRutas, type PropuestaRuta } from './propuestas-rutas'
import { vaciarOrigen } from './restos'

const T = textos({
  sinHerramienta: { es: 'Esta parte no se puede aplicar desde acá', en: "This part can't be applied from here" },
})

/**
 * Lo de Espacio y ZIP/RAR a la papelera. Lo que cambió desde que se miró no se toca y vuelve con el motivo (riesgo 2); lo que llegó a
 * la papelera sale de la lista; lo que no se pudo queda aparte, con el motivo.
 */
export async function papeleraRutas(d: AplicarDeps, rutas: PropuestaRuta[], res: ResultadoAplicar, lotes: Partial<Record<Parte | 'carpetas', number>>, avance: (p: Avance) => void, cuenta: Cuenta) {
  const { db } = d
  cuenta.enviar(rutas.map(idDeRuta))
  const falla = (p: PropuestaRuta, error: string) => { marcarFalladaRuta(db, p.id, error); res.failed.push({ fileId: 0, rel: p.rel, error }); cuenta.marcar('fallaron', [idDeRuta(p)]) }
  const limp = rutas.filter((p) => p.tipo === 'limpieza'), zips = rutas.filter((p) => p.tipo === 'comprimido')
  if (limp.length) {
    avance({ done: 0, total: 0, current: limp[0].rel, errors: res.failed.length })
    if (!d.space || !d.rootPath) for (const p of limp) falla(p, T.sinHerramienta)
    else {
      const van: PropuestaRuta[] = []
      for (const p of limp) {
        const root = d.rootPath(p.rootId)
        const cambio = cambioDesde(root ? path.join(root, ...p.rel.split('/')) : null, p)
        if (cambio) falla(p, cambio); else van.push(p)
      }
      if (van.length) {
        const r = await d.space.trashFiles(van.map((p) => ({ rootId: p.rootId, rel: p.rel })))
        // por carpeta de música y ruta: con dos carpetas y la misma ruta adentro, el que sí se movió no se lleva el error del otro (m4)
        const k = (x: { rootId: number; rel: string }) => `${x.rootId}|${x.rel}`
        const mal = new Map(r.failed.map((f) => [k(f), f.error]))
        for (const p of van) if (mal.has(k(p))) falla(p, mal.get(k(p))!)
        const fueron = van.filter((p) => !mal.has(k(p)))
        sacarRutas(db, { ids: fueron.map((p) => p.id) })
        res.partes.limpieza = r.moved
        if (r.batchId) lotes.limpieza = r.batchId
        carpetasDe(res, r.carpetas)
        // las carpetas que quedaron vacías al sacar lo que no era música (los restos de un Organizar: V55) se sacan, como al mover
        const carpetas = fueron.length ? vaciarOrigen(db, d.rootPath, fueron.map((p) => ({ rootId: p.rootId, from: p.rel }))) : null
        if (carpetas) lotes.carpetas = carpetas
      }
    }
  }
  if (zips.length) {
    avance({ done: 0, total: 0, current: zips[0].rel, errors: res.failed.length })
    if (!d.archiveTrash) for (const p of zips) falla(p, T.sinHerramienta)
    else {
      const conPlan = zips.filter((p) => p.dato.plan)
      for (const p of zips) if (!p.dato.plan) falla(p, T.sinHerramienta)
      const r = await d.archiveTrash.applyMany(conPlan.map((p) => p.dato.plan!))
      const de = new Map(conPlan.map((p) => [p.dato.plan!.archiveId, p]))
      const hechos = new Set(r.hechos)
      for (const [aid, p] of de) if (!hechos.has(aid)) falla(p, r.failed.find((f) => f.archiveId === aid)?.error ?? T.sinHerramienta)
      sacarRutas(db, { ids: [...hechos].map((aid) => de.get(aid)!.id) })
      res.partes.comprimidos = hechos.size
      if (r.batch) lotes.comprimidos = r.batch
      carpetasDe(res, r.carpetas)
    }
  }
}

/** Las carpetas que creó en la papelera cada parte de este Aplicar: «Borrar definitivo» borra esas y ninguna otra. */
export function carpetasDe(res: ResultadoAplicar, cs: CarpetaPapelera[] | undefined) { if (cs?.length) (res.papeleraCarpetas ??= []).push(...cs) }
