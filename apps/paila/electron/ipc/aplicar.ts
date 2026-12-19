// IPC del Aplicar único (MASTERPLAN-5, etapa 2; core/aplicar.ts y core/propuestas.ts): la lista de lo que vas a aplicar (cambios de
// tags y tapas, papelera y mover), sumarle repetidos o lo de Organizar, descartar y aplicar todo en orden. Lo registra ipc/tags.ts.
import { nativeImage } from 'electron'
import { pedido } from '../pedidos'
import { tapaPendiente } from '@paila/core/changes-meta'
import { aplicarTodo, descartar, paraAplicar } from '@paila/core/aplicar'
import { proponerMover, proponerPapelera, sacarPropuestas } from '@paila/core/propuestas'
import { esIdRuta, proponerComprimido, proponerLimpieza, rutaDeId, sacarRutas, tildarRutas } from '@paila/core/propuestas-rutas'
import { sumadoAMano } from '@paila/core/revision-apagados'
import { repetidosAlDia } from '@paila/core/repetidos-guardados'
import { elegirCarpetas, quietosPorPares } from '@paila/core/revision-armar'
import type { ApplyOptions, ArchiveTrashPlan, OrganizeOptions } from '@paila/shared/types'
import { purgeCarpetas } from '@paila/core/purge'
import type { Ctx } from '../context'
import { planEnHilo } from '../plan-hilo'
import { cant, textos } from '@paila/shared/idioma'

const T = textos({
  aplicando: { es: 'Aplicando', en: 'Applying' },
  aplicados: {
    es: (n: number, fallaron: number) => `${cant(n, 'cambio aplicado', 'cambios aplicados')}${fallaron ? `, ${cant(fallaron, 'no se pudo', 'no se pudieron')}` : ''}`,
    en: (n: number, fallaron: number) => `${cant(n, 'change', 'changes')} applied${fallaron ? `, ${cant(fallaron, "couldn't be done", "couldn't be done")}` : ''}`,
  },
})

export function registerAplicar(c: Ctx) {
  const { lib, changes } = c
  const db = lib.db
  pedido('changes:list', () => paraAplicar(db, changes))
  pedido('changes:discard', (_e, ids?: number[]) => { descartar(db, changes, ids); return paraAplicar(db, changes) })
  // la tapa nueva de un cambio, chiquita (para verla al lado de la que tiene, tema por tema)
  pedido('changes:tapa', (_e, id: number) => { const b = tapaPendiente(db, changes.covers, id); return b ? nativeImage.createFromBuffer(b).resize({ width: 96, quality: 'good' }).toDataURL() : null })
  // un solo Aplicar: papelera → nombres y tags → mover → tapas → reemplazos (Sonido), con el análisis en pausa y el candado de operaciones tomado
  // «Borrar definitivo» (opts.borrar, el autor 05/12): lo que fue a la papelera en este Aplicar se borra para siempre enseguida
  pedido('changes:apply', (_e, ids?: number[], opts?: ApplyOptions) => c.jobs.run('apply', T.aplicando,
    async (h) => {
      const r = await c.withPaused(async () => {
        const a = await aplicarTodo({ db, changes, trash: c.trash, organizer: c.organizer, reemplazar: c.reemplazar, space: c.space, archiveTrash: c.archiveTrash, rootPath: c.rootPath },
          { ids, onProgress: (p) => h.update(p), isCancelled: h.cancelled })
        // solo las carpetas exactas que creó este Aplicar (nunca por un pedazo del nombre: revisión del 13/12, G1)
        if (opts?.borrar && a.papeleraCarpetas?.length) {
          const p = purgeCarpetas(db, () => lib.roots(), a.papeleraCarpetas)
          a.borrado = { deleted: p.deleted, bytes: p.bytes }
          a.failed.push(...p.failed.map((f) => ({ fileId: 0, rel: f.rel, error: f.error })))
        }
        return a
      }, h)
      h.update({ errors: r.failed.length, problems: r.failed.map((f) => ({ name: f.rel, error: f.error })) })
      return r
    },
    (r) => T.aplicados(r.applied, r.failed.length)))

  // Duplicados: lo último encontrado (sin buscar de nuevo) y sumar a la lista las copias que sobran de cada grupo
  pedido('dup:ultimo', () => repetidosAlDia(db))
  pedido('propuestas:repetidos', (_e, items: [number, number | null][], grupo: number[]) => {
    proponerPapelera(db, items.map(([id, kept]) => ({ id, kept })), 'Duplicados', grupo) // idioma-ok: el motivo de la tanda
    sumadoAMano(db, { papelera: items.map(([id]) => id) }) // lo elegiste acá: entra aunque lo hubieras destildado en Ordenar
    return paraAplicar(db, changes)
  })
  // Organizar: lo que mueve la regla (sobre cómo van a quedar los temas). Los que chocan con otro solo entran si aceptaste el "(2)".
  // el plan (1,6 s) se calcula en el hilo de trabajo (plan-hilo.ts): la ventana no se traba
  const planes = planEnHilo(c)
  pedido('propuestas:mover', async (_e, o: OrganizeOptions, conChoques: boolean) => {
    const plan = await planes(o, true, quietosPorPares(db))
    const choque = new Map((plan.clashes ?? []).map((x) => [x.fileId, x.with]))
    // al aplicar, el lugar se vuelve a calcular con esta regla. Y Ordenar pasa a usarla: si ahí habías elegido «No tocar mis
    // carpetas», al entrar borraba sin avisar lo que sumaste acá (auditoría del 09/12)
    elegirCarpetas({ db, organizer: c.organizer }, o, false)
    sacarPropuestas(db, { tipo: 'mover' })
    const mueve = plan.moves.filter((m) => conChoques || !choque.has(m.fileId))
    proponerMover(db, mueve.map((m) => ({ ...m, ...(choque.has(m.fileId) ? { choque: choque.get(m.fileId) } : {}) })))
    sumadoAMano(db, { mover: mueve.map((m) => m.fileId) })
    return paraAplicar(db, changes)
  })
  // Espacio y ZIP/RAR (M18): lo que no es un tema también se suma a la lista y se aplica con el mismo Aplicar
  pedido('propuestas:limpieza', (_e, items: { rootId: number; rel: string }[], mirados?: string[]) => {
    const r = proponerLimpieza(db, items, c.rootPath, (it) => c.space.controlar(it), { mirados })
    return { pendientes: paraAplicar(db, changes), failed: r.failed }
  })
  // los restos de Organizar que quedaron sin tildar (videos, PDF, listas): tildarlos los pasa a la papelera al aplicar (M2, 13/12)
  pedido('propuestas:tildar', (_e, ids: number[]) => { tildarRutas(db, ids.filter(esIdRuta).map(rutaDeId)); return paraAplicar(db, changes) })
  pedido('propuestas:comprimido', (_e, plan: ArchiveTrashPlan) => { c.archiveTrash.vigente(plan); proponerComprimido(db, plan); return paraAplicar(db, changes) })
  pedido('propuestas:sacar-comprimidos', (_e, archiveIds: number[]) => { sacarRutas(db, { archiveIds }); return paraAplicar(db, changes) })
  pedido('propuestas:sacar', (_e, tipo: 'papelera' | 'mover' | 'reemplazo', fileIds?: number[]) => { sacarPropuestas(db, { tipo, ...(fileIds ? { fileIds } : {}) }); return paraAplicar(db, changes) })
}
