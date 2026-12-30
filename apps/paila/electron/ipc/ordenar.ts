// IPC de Ordenar, la revisión única (MASTERPLAN-5, etapa 3; core/revision.ts y core/revision-armar.ts): leerla, que PAILA la arme
// sola, tildar y destildar, contestar lo dudoso y elegir cómo van las carpetas. Nada de esto toca archivos: escribe Aplicar
// (ipc/aplicar.ts). Lo registra ipc/tags.ts.
// Armar llevaba 4 s con 5.000 temas y trababa la ventana (13/11): ahora va en partes, los nombres en un hilo aparte
// (core/tidyworker.ts) y la cuenta de las carpetas se hace una sola vez por pedido.
// Tildar, decidir y elegir la regla trababan ~0,9 s por clic recalculando las carpetas (08/12): ahora el plan va en otro hilo
// (electron/plan-hilo.ts); la lista contesta ya con el plan de antes y, cuando llega el nuevo, avisa ('ordenar:listo') y se relee.
// Entrar a Ordenar tardaba 6,7 s en mostrar algo, también la segunda vez (banco de velocidad del 14/12): leer no calcula las carpetas
// (la pantalla muestra lo guardado mientras arma) y, si la base no cambió desde la última vez, armar no rehace nada.
import { anotarFalla } from '@paila/core/fallas'
import { marcaBase } from '@paila/core/marca-base'
import { UltimoArmado } from '@paila/core/ultimo-armado'
import path from 'node:path'
import { pedido } from '../pedidos'
import { leerRevision } from '@paila/core/revision'
import { armarCarpetas, armarRepetidos, cerrarArmado, decidir, elegirCarpetas, modoCarpetas, proponerNombres, quietosPorPares, sumarNombres } from '@paila/core/revision-armar'
import { reglaElegida } from '@paila/core/estado-dejar'
import { cuantosEnRecibidos, esperanRepetidos, lugaresDeHoy } from '@paila/core/arreglar-hoy'
import { cualesEnRekordbox } from '@paila/core/rbmoving'
import { listasGuardadas } from '@paila/core/listas-rotas'
import { heredar } from '@paila/core/heredar'
import { apagar } from '@paila/core/revision-apagados'
import { elegirInternet } from '@paila/core/revision-internet'
import { marcarOrdenado, revisionAlDia } from '@paila/core/ordenar-nuevos'
import { reglasGuardadas } from '@paila/core/tidy-reglas'
import { TidyArmarRunner } from '@paila/core/tidyserver'
import { idioma } from '@paila/shared/idioma'
import type { EleccionRevision, LecturaArreglar, OrganizeOptions, OrganizePlan, RevisionOrdenar } from '@paila/shared/types'
import type { Ctx } from '../context'
import { internetDeOrdenar } from './ordenar-internet'
import { ejemplosEnHilo, planEnHilo } from '../plan-hilo'

/** Le da paso a lo demás (la ventana, otros pedidos) entre una parte y otra. */
const respirar = () => new Promise<void>((r) => setImmediate(r))

export function registerOrdenar(c: Ctx) {
  const { lib, changes } = c
  const db = lib.db
  const deps = () => ({ db, changes, organizer: c.organizer, pathOf: (i: number) => lib.trackPath(i), reglas: reglasGuardadas((k) => c.setting(k)) })
  const leer = (plan?: OrganizePlan | null): RevisionOrdenar => {
    if (plan) cache = { firma: firma(), plan }
    const r = leerRevision(db, changes, c.organizer, plan === undefined ? planGuardado() : plan)
    return { ...r, internet: { ...r.internet, buscando: net.corriendo() } }
  }
  // el último plan de carpetas, con la marca de la base cuando se calculó: si la base cambió, sirve igual mientras llega el nuevo
  const planes = planEnHilo(c)
  const firma = () => marcaBase(db)
  // el de hoy, con los tags ya escritos: no depende de lo que está para aplicar, así que tildar un nombre o rearmar las carpetas no lo cambia
  const deHoy = new UltimoArmado<OrganizePlan>(firma)
  let cache: { firma: string; plan: OrganizePlan } | null = null
  const planGuardado = () => {
    if (modoCarpetas(db) !== 'regla') return undefined
    if (!cache) return null // todavía no se armó: sin la cuenta (la trae armar, en el hilo; antes se hacía acá y trababa ~1 s)
    if (cache.firma !== firma() && !calc) void recalcular(false)
    return cache.plan
  }
  const planNuevo = () => planes(reglaElegida(db), true, quietosPorPares(db))
  // de a uno: si algo cambia mientras calcula, se vuelve a calcular al terminar (lo de antes ya no sirve)
  let calc: Promise<void> | null = null
  let otra = false
  let escribir = false
  const recalcular = (yEscribir: boolean) => {
    otra = true; escribir ||= yEscribir
    return (calc ??= (async () => {
      while (otra) {
        otra = false
        const p = await planNuevo()
        if (otra || modoCarpetas(db) !== 'regla') continue
        const e = escribir; escribir = false
        if (e) deHoy.sinCambiar(() => armarCarpetas(deps(), p))
        cache = { firma: firma(), plan: p }
        if (e) c.send('ordenar:listo', null)
      }
    })().catch((e) => console.warn('Ordenar: no se pudieron recalcular las carpetas:', e)).finally(() => { calc = null }))
  }
  /** Algo de la lista cambió adónde van los temas: las carpetas, en el hilo; la lista contesta ya. */
  const despues = () => {
    if (modoCarpetas(db) !== 'regla') return leer(armarCarpetas(deps()))
    void recalcular(true)
    return leer()
  }
  const hilo = new TidyArmarRunner(path.join(__dirname, 'tidy-worker.js'))
  /** Los nombres, en el hilo; si el hilo no puede (o se cortó), acá mismo. */
  const nombres = async () => {
    const d = deps()
    const roots = Object.fromEntries(lib.roots().filter((r) => r.available).map((r) => [r.id, r.path]))
    const p = await hilo.run({ file: path.join(c.userData, 'paila.db'), roots, idioma: idioma(), rules: d.reglas, armar: true }).catch(() => null)
    return p ?? proponerNombres(d)
  }
  // dos pedidos de armar a la vez (entrar y volver a entrar rápido) esperan al mismo
  let armando: Promise<RevisionOrdenar> | null = null
  // lo último armado (core/ultimo-armado.ts): si la base, las carpetas conectadas y el idioma no cambiaron, armar de nuevo da lo mismo
  const armado = new UltimoArmado<OrganizePlan | null>(() => `${firma()}|${lib.roots().map((r) => `${r.id}${r.available ? '+' : '-'}`).join(',')}|${idioma()}`)
  const armar = () => (armando ??= (async () => {
    const ya = armado.vigente()
    if (ya) return leer(ya.plan)
    armarRepetidos(db)
    const p = await nombres()
    sumarNombres(deps(), p)
    await respirar()
    const plan = cerrarArmado(deps(), modoCarpetas(db) === 'regla' ? await planNuevo() : undefined)
    await respirar()
    const r = leer(plan)
    armado.anotar(plan)
    return r
  })().finally(() => { armando = null }))
  // Arreglar y el renglón del Inicio: la revisión y adónde iría hoy cada tema, sin contar los nombres sin escribir (core/arreglar-hoy.ts)
  const arreglar = async (conArmar: boolean): Promise<LecturaArreglar> => {
    if (conArmar) await armar()
    let plan: OrganizePlan | null = null
    if (modoCarpetas(db) === 'regla' && !(plan = deHoy.vigente()?.plan ?? null)) {
      const antes = firma()
      plan = await planes(reglaElegida(db), false, quietosPorPares(db))
      if (firma() === antes) deHoy.anotar(plan) // si algo cambió mientras calculaba, sirve para mostrar y la próxima se hace de nuevo
    }
    const revision = leer()
    return { revision, hoy: lugaresDeHoy(db, plan), enRecibidos: cuantosEnRecibidos(db), enRekordbox: cualesEnRekordbox(db, revision.grupos.mov.map((f) => f.fileId)), esperanRepetidos: esperanRepetidos(plan) }
  }
  const net = internetDeOrdenar(c, armar, () => c.send('ordenar:listo', null))

  pedido('ordenar:leer', () => leer())
  pedido('arreglar:leer', (_e, conArmar: boolean) => arreglar(conArmar))
  // las listas .m3u que nombran temas tuyos: aparte, para que recorrer las carpetas no demore la pantalla
  const listas = listasGuardadas(db, () => lib.roots())
  pedido('arreglar:listas', () => listas())
  // al entrar: se arma y, con el OK de internet, busca sola lo nuevo (una vez por día)
  pedido('ordenar:armar', async () => {
    let r = await armar()
    if (!net.corriendo()) net.correr(true)
    // armada entera y sin nada para mostrar: lo que llegó ya está ordenado y deja de contar como nuevo (core/ordenar-nuevos.ts)
    // la marca de «ya ordenaste» no cambia lo que se arma: lo armado sigue valiendo
    if (revisionAlDia(r) && !net.corriendo()) { armado.sinCambiar(() => marcarOrdenado(db)); r = { ...r, nuevos: 0 } }
    return { ...r, internet: { ...r.internet, buscando: net.corriendo() } }
  })
  // destildar un nombre cambia adónde va el tema: las carpetas se vuelven a calcular
  pedido('ordenar:tildar', (_e, claves: string[], on: boolean) => {
    const poner = () => apagar(db, claves, !on)
    // la copia que ya no se va no le deja nada a la que queda (core/heredar.ts)
    if (claves.some((k) => k.endsWith('|papelera'))) { poner(); heredar({ db, changes }) } else deHoy.sinCambiar(poner)
    // lo que se mueve se tilda sin cambiar adónde va nadie: no hay nada para recalcular
    return claves.every((k) => k.endsWith('|mover')) ? leer() : despues()
  })
  pedido('ordenar:decidir', (_e, clave: string, e: EleccionRevision) => { decidir(deps(), clave, e, false); return despues() })
  pedido('ordenar:decidirVarias', (_e, lista: [string, EleccionRevision][]) => {
    for (const [k, e] of lista) try { decidir(deps(), k, e, false) } catch (e) { anotarFalla('Ordenar: decidir una carta al aceptar todas', e) } // esa carta cambió: queda para decidir
    return despues()
  })
  pedido('ordenar:internet', (_e, si: boolean) => { elegirInternet(db, si); if (si) net.correr(); return leer() })
  // unos pocos temas y en el hilo: acá, el plan entero por cada opción clavaba la ventana 36 s con 20.000 temas (27/12)
  const ejemplos = ejemplosEnHilo(c)
  pedido('ordenar:ejemplos', (_e, o: OrganizeOptions) => ejemplos.pedir(o))
  // otra regla: la lista espera el plan nuevo (la cuenta de antes sería de la otra regla), pero en el hilo
  pedido('ordenar:carpetas', async (_e, o: OrganizeOptions | null) => {
    elegirCarpetas(deps(), o, false)
    if (modoCarpetas(db) !== 'regla') return leer(armarCarpetas(deps()))
    await recalcular(true)
    return leer()
  })
}
