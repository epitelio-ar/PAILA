// Qué opciones manda la barra de arriba al aplicar (ChangesBar.tsx) y qué dice después de cómo se deshace. La casilla «Borrar definitivo» vale para lo que se aplica con el
// botón Aplicar, haya o no una lista de cambios elegidos: antes, con lista (en Ordenar, o con cosas propuestas sin tildar), no se
// mandaba y no se borraba nada aunque la pantalla dijera «no vuelve» (E190). «Probar de nuevo» (lo que falló) no borra nunca.
import { vaEnOrdenar, type ApplyOptions, type ApplyResult, type CuentaDeAplicar, type PendingChange, type Visto } from '@paila/shared/types'
import type { ComoDeshacer } from './Confirmar'
import { T } from './ChangesBar.textos'
import { bytes } from './format'

/**
 * LO QUE APLICA LA BARRA DE ARRIBA, en un solo lugar: es lo que cuenta en «Para aplicar: N», lo que muestra en su lista y lo que
 * mandan su Aplicar, su Descartar y «Borrar definitivo». La usan la barra y cada pantalla que dice «ya está en lo que vas a
 * aplicar» o cuenta algo de esa lista (Duplicados, Organizar, Espacio, Comprimidos; Discos y tapas, con la misma cuenta hecha en el
 * núcleo: core/covers-guardadas.ts): así no pueden contar distinto
 * (revisión de E200: la barra aplicaba 1 y Duplicados decía «ya están los 3»). Quedan afuera lo que falló (va aparte, con
 * «Probar de nuevo»), lo que quedó sin tildar y lo que Ordenar armó sola (`sola`: nadie lo eligió, se aplica desde Ordenar).
 * `enOrdenar`: mientras estás en «Ordenar todo», la barra lleva solo lo que esa pantalla no muestra (`vaEnOrdenar`: lo demás lo aplica ella).
 */
export const aplicaLaBarra = (p: Pick<PendingChange, 'field' | 'error' | 'sola' | 'sinTildar'>, enOrdenar = false): boolean =>
  !p.error && !p.sinTildar && (enOrdenar ? !vaEnOrdenar(p) : !p.sola)
export const loQueAplicaLaBarra = (todos: PendingChange[], enOrdenar = false): PendingChange[] => todos.filter((p) => aplicaLaBarra(p, enOrdenar))

/**
 * Lo que se manda a aplicar o a descartar: cada renglón como la pantalla lo mostró, con su número y su huella. La app compara la
 * huella con la lista de ese momento y lo que cambió no lo toca (core/lista-vista.ts). Nunca se manda «todo» ni números sueltos.
 */
export const vistosDe = (ps: (Pick<PendingChange, 'id' | 'huella' | 'fileId' | 'rel'> & { field?: string; campo?: string })[]): Visto[] =>
  ps.map((p) => { const field = p.field ?? p.campo; return { id: p.id, huella: p.huella ?? '', fileId: p.fileId, rel: p.rel, ...(field ? { field } : {}) } })

/**
 * Lo que no es un tema (Espacio: 'limpieza'; ZIP/RAR: 'comprimido'), por «carpeta de música|ruta»: `enLista` es todo lo de ese tipo que
 * está en la lista (para dejarlo tildado o sacarlo) y `elegidas`, lo que la barra va a aplicar. De lo segundo dice la pantalla «ya
 * está en lo que vas a aplicar»: lo que falló está en la lista, pero aparte y con «Probar de nuevo».
 */
export function rutasEnLista(pending: PendingChange[], field: 'limpieza' | 'comprimido'): { enLista: Set<string>; elegidas: Set<string> } {
  const clave = (p: PendingChange) => `${p.rootId}|${p.rel}`
  const de = pending.filter((p) => p.field === field && !p.sinTildar) // sin los restos de Organizar sin tildar: se ven sin tildar
  return { enLista: new Set(de.map(clave)), elegidas: new Set(de.filter((p) => aplicaLaBarra(p)).map(clave)) }
}

/**
 * De lo que la barra va a aplicar, los cambios que escriben adentro de un archivo (tags, tapas…): son los de número positivo (lo que
 * va a la papelera o se mueve lleva número negativo y no necesita respaldo). De esos habla «Respaldo: de N archivos».
 */
export const idsConRespaldo = (pending: Pick<PendingChange, 'id'>[]): number[] => pending.filter((p) => p.id > 0).map((p) => p.id)

export const opcionesAplicar = (borrar: boolean, reintento: boolean): ApplyOptions | undefined => (borrar && !reintento ? { borrar: true } : undefined)

/** Lo que va a la papelera: temas, lo que no es música y comprimidos ya abiertos. Es lo que «Borrar definitivo» borra. */
export const vaALaPapelera = (p: Pick<PendingChange, 'field'>) => p.field === 'papelera' || p.field === 'limpieza' || p.field === 'comprimido'

/**
 * Lo que hay que decir después de un Aplicar, igual en la barra de arriba y en el botón de Ordenar: cuánto se borró para siempre;
 * que NO se borró nada si se canceló con «Borrar definitivo» tildado (lo que llegó a la papelera sigue ahí: nunca vienen las dos
 * cosas); y cuántos renglones no se tocaron porque la lista cambió desde que se mostró (core/lista-vista.ts). Vacío = nada que decir.
 */
export function avisosDeAplicar(r: ApplyResult | string | null): { borrados: string; sinBorrar: string; cambiaron: string; cuenta: string } {
  if (r == null || typeof r === 'string') return { borrados: '', sinBorrar: '', cambiaron: '', cuenta: '' }
  const entera = cuentaEntera(r)
  return {
    cuenta: entera ? T.cuenta(entera) : '',
    borrados: r.borrado?.deleted ? T.borrados(r.borrado.deleted, bytes(r.borrado.bytes)) : '',
    sinBorrar: r.sinBorrar ? T.sinBorrar(r.sinBorrar) : '',
    // con la cuenta entera, lo que cambió ya está dicho ahí, con su número
    cambiaron: r.cambiaron && !entera ? T.cambiaron(r.cambiaron) : '',
  }
}

/**
 * La cuenta de cómo terminó cada cambio (core/lista-vista.ts, `Cuenta`), solo si hace falta decirla: cuando «Se aplicaron N» y las
 * fallas de abajo no explican todo lo que decía la barra. Eso pasa si algún cambio salió de la lista sin aplicarse (su tema fue a
 * la papelera, ya estaba en su lugar, ya no se mueve), o si lo que falló no es una falla por renglón (las de abajo van por tema:
 * dos cambios de un tema que falla se ven como «1 no se pudo»). Lo que quedó sin tocar porque se canceló no la dispara: eso ya lo
 * dice el Aplicar cancelado, también cuando lo cancelado era un reintento.
 */
export function cuentaEntera(r: ApplyResult): CuentaDeAplicar | null {
  const c = r.cuenta
  if (!c) return null
  // de las fallas de abajo, las que son de un renglón que falló (no las de «la lista cambió» ni las del mover que ya no va)
  const porTema = r.failed.length - (r.cambiaron ?? 0) - c.yaNoVan
  return c.conSuTema + c.yaEstaban + c.yaNoVan + c.destildados + c.sobraron + c.sinExplicar > 0 || c.fallaron !== porTema ? c : null
}

/**
 * Cómo se deshace lo que se acaba de aplicar. Si se borró algo para siempre, eso no vuelve y lo demás sí (D229): el resultado ya dice
 * cuántos se borraron, y acá va «lo demás se puede deshacer», solo si se aplicó algo más que lo que iba a la papelera (un tema con
 * alguna falla no cuenta: mejor callar que prometer de más).
 */
export function comoQuedo(r: ApplyResult, aplicados: Pick<PendingChange, 'field' | 'fileId'>[]): ComoDeshacer | undefined {
  if (!r.borrado?.deleted) return 'historial'
  const fallaron = new Set(r.failed.map((f) => f.fileId))
  return aplicados.some((p) => !vaALaPapelera(p) && !fallaron.has(p.fileId)) ? 'resto' : undefined
}
