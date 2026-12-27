// Los repetidos como están hoy: qué copia va a la papelera, por cuál, y qué espera a la persona. Es LA cuenta: de acá salen la pantalla
// Duplicados, lo que suma «Ordenar todo», la columna, el Inicio y Espacio (core/repetidos-cuenta.ts), y contra esto se controla la lista de
// Aplicar (core/repetidos-dicho.ts). Es por ARCHIVO, no por grupo: uno mismo puede estar en dos grupos (idénticos y «suenan igual»), y cada
// grupo guardaba lo suyo y pisaba al otro (27/12). Un archivo está en un solo estado, y todos los grupos lo muestran igual:
//   · «va», siempre porque se queda otra (`por`) o porque la persona pidió borrar todas (`por` null). Vale solo mientras esa otra se quede,
//     esté, sea la misma de entonces y sigan juntas en algún grupo. Si no, el archivo «espera»: nada se va por una copia que ya no está.
//   · «queda» o «deja» (la destildó): ningún grupo lo manda, ni PAILA sola. Si el archivo que eligió cambió después, ya no es ese: «espera».
//   · «después»: no se propone hasta que la persona diga. · «dejado»: dijo «No son repetidos», o lo devolvió de la papelera.
//   · sin decir: si está en la lista, vale la lista; si no, lo que PAILA recomienda (core/identidad/politica.ts), sin pisar nada de lo de arriba.
// Puro: no toca la base. Test: tests/repetidos-azar.test.ts, con grupos y decisiones al azar.
import type { CopiaQueVa, DupGroup, DupItem, GrupoAlDia } from '@paila/shared/types'
import { sumaSola } from './identidad/politica'

/** Lo que la persona dijo de un archivo. `por`: la que se queda en su lugar (null: borrar todas). `aparte`: no salió de un grupo de Duplicados (dos que chocan en una carpeta). */
export interface DichoDe { que?: 'queda' | 'deja' | 'va'; por?: number | null; aparte?: true; despues?: true; /** cómo eran él y la que se queda cuando lo dijo: [tamaño, fecha] */ eran?: [Version, Version | null] }
export type Version = [number, number]
export interface Contexto {
  dicho: ReadonlyMap<number, DichoDe>
  /** Lo que ya está en la lista de Aplicar: cuál va y por cuál. */
  lista: ReadonlyMap<number, number | null>
  dejados: ReadonlySet<number>
  esta: (id: number) => boolean
  /** ¿Los dos siguen en un mismo grupo? */
  juntos: (a: number, b: number) => boolean
  /** ¿Los archivos son los mismos que cuando lo dijo? */
  sonLosDeEntonces: (id: number, d: DichoDe) => boolean
}
type Estado = { que: 'va'; por: number | null } | { que: 'queda' | 'deja' | 'despues' | 'espera' | 'dejado' } | null

/** ¿La eligió para quedarse y el archivo cambió después? */
const cambio = (c: Contexto, id: number) => { const d = c.dicho.get(id); return d?.que === 'queda' && !c.sonLosDeEntonces(id, d) }

/** En qué está cada archivo. */
export function estados(c: Contexto): (id: number) => Estado {
  const visto = new Map<number, Estado>(), mirando = new Set<number>()
  const sirve = (id: number, por: number | null, d?: DichoDe) => (!d || c.sonLosDeEntonces(id, d)) && (por == null ? !!d?.aparte || c.juntos(id, id) : (c.esta(por) && !cambio(c, por) && (!!d?.aparte || c.juntos(id, por)) && de(por)?.que !== 'va'))
  const mirar = (id: number): Estado => {
    if (c.dejados.has(id)) return { que: 'dejado' }
    const d = c.dicho.get(id)
    if (d?.despues) return { que: 'despues' }
    if (d?.que === 'va') return sirve(id, d.por ?? null, d) ? { que: 'va', por: d.por ?? null } : { que: 'espera' }
    if (d?.que) return { que: cambio(c, id) ? 'espera' : d.que }
    const por = c.lista.get(id)
    return por !== undefined && sirve(id, por) ? { que: 'va', por } : null
  }
  function de(id: number): Estado {
    if (visto.has(id)) return visto.get(id)!
    if (mirando.has(id)) return { que: 'va', por: null } // una por la otra y la otra por la una: no puede ser, una se queda
    mirando.add(id)
    const e = mirar(id)
    mirando.delete(id); visto.set(id, e)
    return e
  }
  return de
}

/** Un grupo guardado, con las copias que hoy están. */
export interface Entrada { g: DupGroup; hoy: DupItem[] }

export function mirarGrupos(entradas: Entrada[], c: Contexto): GrupoAlDia[] {
  const de = estados(c), van = new Map<number, CopiaQueVa>()
  const deCopias = entradas.filter((x) => x.g.level !== 'version'), grupos = new Map<number, Entrada[]>()
  for (const x of entradas) for (const { id } of x.hoy) {
    if (x.g.level !== 'version') grupos.set(id, [...(grupos.get(id) ?? []), x])
    const e = de(id)
    if (e?.que === 'va' && !van.has(id)) van.set(id, { id, por: e.por, ...(c.lista.has(id) && c.lista.get(id) === e.por ? { ya: 'lista' } : {}) })
  }
  const estaEn = (hoy: DupItem[], id: number | null | undefined) => id != null && hoy.some((i) => i.id === id)
  const deAfuera = (hoy: DupItem[], id: number) => { const por = van.get(id)?.por; return por != null && !estaEn(hoy, por) }
  const adentro = (hoy: DupItem[]) => hoy.filter((i) => van.has(i.id) && !deAfuera(hoy, i.id))
  /**
   * ¿La persona ya dijo algo de este grupo? Entonces lo que no nombró espera su palabra: no lo resuelve PAILA. Que se quede la misma que PAILA
   * recomienda no alcanza (puede venir de otro grupo suyo), y en las versiones tampoco que se quede una sola.
   */
  const hablo = ({ g, hoy }: Entrada) => adentro(hoy).some((i) => c.dicho.has(i.id)) || (g.level === 'version'
    ? hoy.some((i) => de(i.id)?.que === 'queda') && hoy.some((i) => de(i.id)?.que === 'deja')
    : hoy.some((i) => { const q = de(i.id)?.que; return q === 'deja' || q === 'espera' || (q === 'queda' && g.keep != null && i.id !== g.keep) }))

  // lo que dijo que va y todavía no está en la lista: de lo idéntico, lo suma «Ordenar todo»; lo demás, el botón «Sumar»
  for (const { g, hoy } of deCopias) for (const i of adentro(hoy)) { const v = van.get(i.id)!; if (!v.ya && v.por != null && sumaSola({ ...g, keep: v.por })) v.ya = 'sola' }
  // y lo que recomienda PAILA, primero lo que se suma solo: nunca una que se queda por otra, ni la última que le queda a otro grupo. Lo de un
  // grupo puede resolver otro que comparte copias: se repasa hasta que no cambia nada (así «Sumar» no hace aparecer algo que no se veía)
  const quedan = new Set([...c.dicho.keys(), ...c.lista.keys()].flatMap((id) => { const e = de(id); return e?.que === 'va' ? e.por ?? [] : [] }))
  const laUltima = (id: number) => grupos.get(id)!.some((x) => x.hoy.every((i) => i.id === id || van.has(i.id)))
  for (const solas of [true, false]) for (let antes = -1; antes !== van.size;) {
    antes = van.size
    for (const x of deCopias) {
      const { g, hoy } = x, ya = adentro(hoy).map((i) => van.get(i.id)!.por)
      if (g.decidir || g.keep == null || (solas && !sumaSola(g)) || ya.includes(null) || hablo(x)) continue
      const k = ya.length && !ya.includes(g.keep) ? ya[0]! : g.keep
      if (!estaEn(hoy, k) || van.has(k) || hoy.some((i) => i.id !== k && ['despues', 'dejado'].includes(de(i.id)?.que ?? ''))) continue
      for (const { id } of hoy) if (id !== k && !de(id) && !van.has(id) && !quedan.has(id) && !laUltima(id)) { van.set(id, { id, por: k, ...(solas ? { ya: 'sola' } : {}) }); quedan.add(k) }
    }
  }

  const cambiada = (id: number) => cambio(c, id)
  /** Lo que ya dijo de las que no se van. Otra que «se queda» vale solo si acá ya hay una elegida: si no, elegir cuál es justo la pregunta. Una que cambió, y ella confirma otra, se deja. */
  const dichas = (items: DupItem[], queda: number | null): [number, 'queda' | 'deja'][] => items.flatMap(({ id }): [number, 'queda' | 'deja'][] => {
    const que = c.dicho.get(id)?.que
    return que === 'deja' ? [[id, 'deja']] : que === 'queda' && queda && id !== queda ? [[id, cambiada(id) ? 'deja' : 'queda']] : []
  })

  const ver = (x: Entrada): GrupoAlDia | null => {
    const g = verGrupo(x); if (!g) return null
    const d = dichas(g.items, g.queda), cambiadas = g.items.filter((i) => cambiada(i.id)).map((i) => i.id)
    return { ...g, ...(d.length ? { dichas: d } : {}), ...(cambiadas.length ? { cambiadas } : {}) }
  }
  const verGrupo = (x: Entrada): GrupoAlDia | null => {
    const { g, hoy } = x, version = g.level === 'version'
    // la que ya va por una de otro grupo acá no cuenta ni puede quedarse; si sin ella no hay dos, el grupo se muestra igual, sin recomendar ninguna
    const siguen = hoy.filter((i) => !deAfuera(hoy, i.id)), sinPar = siguen.length < 2 && siguen.length < hoy.length
    const items = sinPar ? hoy : siguen, dentro = adentro(hoy).map((i) => van.get(i.id)!), si = hablo(x)
    // (de «Borrar todas» puede quedar una sola a la vista: sigue yendo, así que se ve)
    if (!dentro.length && (!siguen.length || (version && sinPar) || items.length < 2 || items.every((i) => de(i.id)?.que === 'dejado'))) return null
    const una = (ids: number[]) => (g.keep != null && ids.includes(g.keep) ? g.keep : ids[0] ?? null)
    const porEllas = dentro.flatMap((v) => v.por ?? []), elegidas = siguen.filter((i) => de(i.id)?.que === 'queda').map((i) => i.id)
    const todas = dentro.length > 0 && !porEllas.length && !elegidas.length
    const queda = todas ? 0 : porEllas.length ? una(porEllas) : si ? una(elegidas) : !sinPar && estaEn(items, g.keep) && !van.has(g.keep!) ? g.keep : null
    const base = { ...g, items, keep: queda || null }

    const despues = siguen.filter((i) => de(i.id)?.que === 'despues' && i.id !== queda)
    if (!dentro.length && despues.length >= (queda == null ? 2 : 1)) { // lo que había elegido antes de dejarlo para después se sigue viendo, pero no propone nada
      const antes = siguen.filter((i) => c.dicho.get(i.id)?.que), van2 = antes.filter((i) => c.dicho.get(i.id)!.que === 'va')
      const k = una(antes.filter((i) => c.dicho.get(i.id)!.que === 'queda' && !cambiada(i.id)).map((i) => i.id)) ?? (van2.length && van2.every((i) => c.dicho.get(i.id)!.por === null) ? 0 : null)
      const nuevas = siguen.filter((i) => !c.dicho.get(i.id)?.que).map((i) => i.id)
      return { ...base, ...(antes.length ? { keep: k || null, elegida: { queda: k, van: van2.map((i) => i.id) }, ...(nuevas.length ? { nuevas } : {}) } : {}), queda: antes.length ? k : queda, van: [], espera: !version, decidir: true, despues: true }
    }
    // lo que falta que diga: lo que no nombró, lo que quedó sin la que se quedaba, y lo que tildó (o vino tildado) y nadie suma solo
    const pendiente = version ? [] : siguen.filter((i) => { const v = van.get(i.id), e = de(i.id); return i.id !== queda && (v ? !v.ya : !e || e.que === 'espera' || e.que === 'despues') }).map((i) => i.id)
    const enLista = dentro.some((v) => v.ya === 'lista'), nuevas = si || hoy.some((i) => van.has(i.id) && c.dicho.has(i.id)) ? siguen.filter((i) => i.id !== queda && !van.has(i.id) && !de(i.id)).map((i) => i.id) : []
    const falta = [...pendiente, ...(enLista ? dentro.filter((v) => v.ya === 'sola').map((v) => v.id) : [])]
    return {
      ...base, queda, van: dentro, espera: pendiente.length > 0,
      ...(si ? { elegida: { queda, van: dentro.map((v) => v.id) } } : {}), ...(nuevas.length ? { nuevas } : {}),
      ...(enLista ? (todas ? { todas: true } : { propuesto: queda! }) : {}), ...(falta.length && (enLista || si) ? { falta } : {}),
      ...(pendiente.length && (todas || pendiente.some((id) => !van.has(id))) ? { decidir: true } : {}),
    }
  }
  return entradas.flatMap((x) => { const g = ver(x); return g ? [g.van.some((v) => v.ya === 'sola') ? { ...g, sola: true as const } : g] : [] })
}

/** Los grupos recién buscados, sin nada dicho ni en la lista (Espacio antes de la primera búsqueda guardada). */
export const recienBuscados = (grupos: DupGroup[], dejados: ReadonlySet<number>): GrupoAlDia[] =>
  mirarGrupos(grupos.map((g) => ({ g, hoy: g.items })), { dicho: new Map(), lista: new Map(), dejados, esta: () => true, juntos: () => true, sonLosDeEntonces: () => true })
