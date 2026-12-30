// IPC del Aplicar único (MASTERPLAN-5, etapa 2; core/aplicar.ts y core/propuestas.ts): la lista de lo que vas a aplicar (cambios de
// tags y tapas, papelera y mover), sumarle repetidos o lo de Organizar, descartar y aplicar todo en orden (con «Borrar definitivo»,
// core/aplicar-borrar.ts). Lo registra ipc/tags.ts.
import { nativeImage } from 'electron'
import { pedido } from '../pedidos'
import { tapaPendiente } from '@paila/core/changes-meta'
import { descartarVistos, paraAplicar, tildarVistos } from '@paila/core/aplicar'
import { exigirVistos } from '@paila/core/lista-vista'
import { aplicarYBorrar } from '@paila/core/aplicar-borrar'
import { avanceEnCero } from '@paila/shared/aplicar-cuenta'
import { anotarLaQueQueda, avisoRetiradas, retirarDeOtroCriterio, sacarPropuestas } from '@paila/core/propuestas'
import { anotarFalla } from '@paila/core/fallas'
import { proponerComprimido, proponerLimpieza, sacarRutas } from '@paila/core/propuestas-rutas'
import { moverAlDia, moverElegidos } from '@paila/core/mover-al-dia'
import { reglaElegida } from '@paila/core/estado-dejar'
import { heredar } from '@paila/core/heredar'
import { repetidosAlDia, sumarRepetidos } from '@paila/core/repetidos-guardados'
import { decidirDespues, decir } from '@paila/core/repetidos-dicho'
import { comoCuentaCarpetas, sumarCarpetas } from '@paila/core/carpetas-cuenta'
import { elegirCarpetas } from '@paila/core/revision-armar'
import type { ApplyOptions, ArchiveTrashPlan, Dicho, OrganizeOptions } from '@paila/shared/types'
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
  // Aplicar y descartar piden SIEMPRE la lista de lo que la pantalla mostró, cada renglón con su huella (core/lista-vista.ts): sin
  // lista no hay «todo» (da error), y el renglón que ya no es lo que se vio no se toca y se avisa (revisión de la junta, N1 y N2)
  pedido('changes:discard', (_e, vistos: unknown) => { const cambiaron = descartarVistos(db, changes, exigirVistos(vistos)); return { pendientes: paraAplicar(db, changes), cambiaron } })
  // la tapa nueva de un cambio, chiquita (para verla al lado de la que tiene, tema por tema)
  pedido('changes:tapa', (_e, id: number) => { const b = tapaPendiente(db, changes.covers, id); return b ? nativeImage.createFromBuffer(b).resize({ width: 96, quality: 'good' }).toDataURL() : null })
  // un solo Aplicar: papelera → nombres y tags → mover → tapas → reemplazos (Sonido), con el análisis en pausa y el candado de operaciones tomado
  // «Borrar definitivo» (opts.borrar, el autor 05/12): lo que fue a la papelera en este Aplicar se borra para siempre enseguida
  pedido('changes:apply', (_e, pedidos: unknown, opts?: ApplyOptions) => { const vistos = exigirVistos(pedidos); return c.jobs.run('apply', T.aplicando,
    async (h) => {
      // el avance: cuántos cambios de cada tipo, desde el primer momento y con el mismo total que decía el botón (core/aplicar-avance.ts)
      const borrar = !!opts?.borrar, campo = new Map(paraAplicar(db, changes).map((x) => [x.id, x.field]))
      const enCero = avanceEnCero(vistos.map((v) => ({ ...v, field: v.field ?? campo.get(v.id) })))
      h.update({ done: 0, total: vistos.length, aplicar: { etapa: 'preparando', tipos: enCero, borrar } })
      // solo las carpetas exactas que creó este Aplicar (nunca por un pedazo del nombre: revisión del 13/12, G1); core/aplicar-borrar.ts
      const r = await c.withPaused(() => aplicarYBorrar({ db, changes, trash: c.trash, organizer: c.organizer, reemplazar: c.reemplazar, space: c.space, archiveTrash: c.archiveTrash, rootPath: c.rootPath },
        () => lib.roots(), { vistos, borrar, parte: !!opts?.parte, onProgress: ({ tipos = enCero, ...p }) => h.update({ ...p, aplicar: { etapa: 'aplicando', tipos, borrar } }), isCancelled: h.cancelled }), h)
      h.update({ ...(r.recibo ? { aplicar: { etapa: 'aplicando', tipos: enCero, borrar, recibo: r.recibo } } : {}), errors: r.failed.length, problems: r.failed.map((f) => ({ name: f.rel, error: f.error })) })
      return r
    },
    (r) => T.aplicados(r.applied, r.failed.length)) })

  // Duplicados: lo último encontrado (sin buscar de nuevo) y sumar a la lista las copias que sobran de cada grupo
  pedido('dup:ultimo', () => repetidosAlDia(db))
  // lo elegido se guarda en el momento, por archivo (core/repetidos-dicho.ts): la columna y el Inicio cuentan lo mismo que se ve en la pantalla
  const alDia = () => { c.send('estado:cambio', null); return repetidosAlDia(db) }
  pedido('dup:decir', (_e, cosas: [number, Dicho | null][]) => { decir(db, cosas); heredar({ db, changes }); return alDia() })
  pedido('dup:despues', (_e, ids: number[], si: boolean) => { decidirDespues(db, ids, si); return alDia() })
  // al abrir: lo propuesto como repetido con un criterio anterior sale de la lista (leer no borra: core/propuestas.ts); la ventana lo dice una vez
  try { retirarDeOtroCriterio(db); anotarLaQueQueda(db) } catch (e) { anotarFalla('retirar los repetidos propuestos con otro criterio', e) }
  pedido('dup:retirados', () => avisoRetiradas(db))
  pedido('propuestas:repetidos', (_e, items: [number, number | null][], grupo: number[]) => {
    // lo elegiste acá: entra aunque lo hubieras destildado en Ordenar. Se anota solo lo que entró a la lista, como los tags
    // (`changes.armados`): de lo pedido que no entró (la copia que se queda) no se anota nada, ni se vuelve a tildar lo que PAILA
    // tuviera propuesto de antes para ese tema (revisión de E199)
    sumarRepetidos(db, items, grupo)
    heredar({ db, changes }) // lo que a la que queda le falta y tenía la que se va: su disco, su lugar (core/heredar.ts)
    return paraAplicar(db, changes)
  })
  // Organizar: lo que mueve la regla (sobre cómo van a quedar los temas con lo elegido: lo mismo que mostró la vista previa, org:plan). Los que chocan con otro solo entran si aceptaste el "(2)".
  // el plan (1,6 s) se calcula en el hilo de trabajo (plan-hilo.ts): la ventana no se traba
  const planes = planEnHilo(c)
  pedido('propuestas:mover', async (_e, o: OrganizeOptions, conChoques: boolean) => {
    const plan = await planes(o, ...comoCuentaCarpetas(db))
    // al aplicar, el lugar se vuelve a calcular con esta regla. Y Ordenar pasa a usarla: si ahí habías elegido «No tocar mis
    // carpetas», al entrar borraba sin avisar lo que sumaste acá (auditoría del 09/12)
    elegirCarpetas({ db, organizer: c.organizer }, o, false)
    sumarCarpetas(db, plan, conChoques)
    return paraAplicar(db, changes)
  })
  // La ventana de Aplicar, al abrirse o al cambiar su lista: lo elegido para mover pasa a decir el lugar que le toca con lo demás de la
  // lista (core/mover-al-dia.ts). No agrega ni saca nada; devuelve cuántos cambiaron de lugar
  pedido('propuestas:mover-al-dia', async () => {
    const regla = reglaElegida(db)
    return moverElegidos(db).length ? moverAlDia(db, await planes(regla, ...comoCuentaCarpetas(db))) : 0
  })
  // Espacio y ZIP/RAR (M18): lo que no es un tema también se suma a la lista y se aplica con el mismo Aplicar
  pedido('propuestas:limpieza', (_e, items: { rootId: number; rel: string }[], mirados?: string[]) => {
    const r = proponerLimpieza(db, items, c.rootPath, (it) => c.space.controlar(it), { mirados })
    return { pendientes: paraAplicar(db, changes), failed: r.failed }
  })
  // los restos de Organizar que quedaron sin tildar (videos, PDF, listas): tildarlos los pasa a la papelera al aplicar (M2, 13/12).
  // También con lo visto: el renglón que ya no es el que se mostró no se tilda y se avisa (core/lista-vista.ts)
  pedido('propuestas:tildar', (_e, vistos: unknown) => { const cambiaron = tildarVistos(db, changes, exigirVistos(vistos)); return { pendientes: paraAplicar(db, changes), cambiaron } })
  pedido('propuestas:comprimido', (_e, plan: ArchiveTrashPlan) => { c.archiveTrash.vigente(plan); proponerComprimido(db, plan); return paraAplicar(db, changes) })
  pedido('propuestas:sacar-comprimidos', (_e, archiveIds: number[]) => { sacarRutas(db, { archiveIds }); return paraAplicar(db, changes) })
  pedido('propuestas:sacar', (_e, tipo: 'papelera' | 'mover' | 'reemplazo', fileIds?: number[]) => { sacarPropuestas(db, { tipo, ...(fileIds ? { fileIds } : {}) }); if (tipo === 'papelera') heredar({ db, changes }); return paraAplicar(db, changes) })
}
