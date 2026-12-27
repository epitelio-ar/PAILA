// Se aplica (o se descarta) LO QUE SE VIO, o nada de ese renglón (revisión de E192/E199/E200, N1). Las pantallas guardan la lista como
// estaba la última vez que la pidieron y mandan sus números; pero la lista se rearma por atrás (Ordenar, la vuelta de internet) y los
// números se reusan: el número que la barra mostró como «uno (1).mp3 a la papelera» podía ser, al apretar Aplicar, otro archivo que
// nadie eligió (y con «Borrar definitivo» se borraba para siempre), o el mismo dato con otro valor. Por eso cada renglón de la lista
// lleva una HUELLA de lo que dice (qué tema o archivo, qué dato y qué valor), la pantalla la devuelve con el número (`Visto`), y acá
// se compara con la lista de ahora: lo que no coincide (cambió o ya no está) se saltea entero y se dice, sin tocar nada.
// Se eligió la huella por renglón y no una marca de toda la lista: Ordenar la rearma seguido, y con una marca general cualquier
// cambio ajeno frenaba el Aplicar entero; así solo se frena el renglón que de verdad ya no es el que se vio.
// El Aplicar va por pasos y puede tardar minutos: la lista también puede cambiar MIENTRAS corre. Por eso core/aplicar.ts vuelve a
// comparar justo antes de escribir los tags y las tapas, y anota una falla solo si el número sigue siendo de lo mismo (`sigueIgual`).
import { createHash } from 'node:crypto'
import type { Db } from './db'
import { RESULTADOS_DE_APLICAR, type CuentaDeAplicar, type ResultadoDeAplicar } from '@paila/shared/types'
import { leerDato, type Propuesta } from './propuestas'
import type { PropuestaRuta } from './propuestas-rutas'
import type { PendingChange, Visto } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'

export const T = textos({
  cambio: { es: 'Cambió desde que lo viste en la lista: no se tocó. Miralo de nuevo', en: "It changed since you saw it on the list: it wasn't touched. Look at it again" },
  sinLista: { es: 'Falta la lista de lo que se eligió: no se hizo nada', en: 'The list of what was chosen is missing: nothing was done' },
})

const huella = (...partes: unknown[]) => createHash('sha1').update(JSON.stringify(partes)).digest('base64url').slice(0, 16)
/** Lo que va a la papelera, se mueve o se reemplaza: el tema, adónde va y lo que lleva (la copia que se queda, el «(2)» aceptado). */
export const huellaProp = (p: Pick<Propuesta, 'fileId' | 'tipo' | 'despues' | 'dato'>) => huella('p', p.fileId, p.tipo, p.despues, p.dato)
/** Lo que no es un tema (Espacio, ZIP/RAR): la carpeta de música, la ruta y lo que lleva (las partes del comprimido, si está tildado). */
export const huellaRuta = (p: Pick<PropuestaRuta, 'rootId' | 'rel' | 'tipo' | 'dato'>) => huella('r', p.rootId, p.rel, p.tipo, p.dato)
/** Un cambio de tags o de tapa: el tema, el dato y el valor tal cual está guardado (en la tapa, cuál imagen: no «tapa nueva»). */
export const huellaCambio = (c: { fileId: number; field: string; after: string | null }) => huella('c', c.fileId, c.field, c.after)
/** La huella de cada cambio de tags pendiente, por su número. */
export function huellasDeCambios(db: Db): Map<number, string> {
  return new Map((db.prepare('SELECT id, file_id AS fileId, field, after FROM pending_changes').all() as { id: number; fileId: number; field: string; after: string | null }[]).map((c) => [c.id, huellaCambio(c)]))
}

/**
 * De lo que mandó la pantalla, qué sigue siendo lo que mostró (`ids`, para aplicar o descartar) y qué no (`cambiaron`: el número ya
 * es de otra cosa, dice otro valor o ya no está en la lista). Un renglón sin huella nunca coincide: del lado seguro.
 */
export function loQueSigue(hoy: Pick<PendingChange, 'id' | 'huella'>[], vistos: Visto[]): { ids: number[]; cambiaron: Visto[] } {
  const de = new Map(hoy.map((p) => [p.id, p.huella]))
  const ids: number[] = [], cambiaron: Visto[] = []
  for (const v of vistos) if (v.huella && de.get(v.id) === v.huella) ids.push(v.id); else cambiaron.push(v)
  return { ids, cambiaron }
}

/**
 * De esos cambios de tags y tapas, cuáles siguen diciendo lo mismo que al empezar el Aplicar (`alEmpezar`: sus huellas de ese momento).
 * Lo de un tema que ese Aplicar mandó a la papelera salió de la lista con él (core/trash.ts): no va en `ids` ni en `cambiaron`.
 */
export function cambiosQueSiguen(db: Db, cs: PendingChange[], alEmpezar: Map<number, string>): { ids: number[]; cambiaron: Visto[] } {
  const hoy = [...huellasDeCambios(db)].map(([id, huella]) => ({ id, huella }))
  const r = loQueSigue(hoy, cs.map((c) => ({ id: c.id, huella: alEmpezar.get(c.id) ?? '', fileId: c.fileId, rel: c.rel })))
  const enPapelera = db.prepare('SELECT 1 FROM files WHERE id = ? AND trashed_at IS NOT NULL')
  return { ids: r.ids, cambiaron: r.cambiaron.filter((v) => !enPapelera.get(v.fileId)) }
}

/** ¿Ese número sigue siendo de la misma propuesta (mismo tema, mismo destino)? No, si en el medio se sacó, se pisó o el número se reusó. */
export function sigueIgual(db: Db, p: Propuesta): boolean {
  const hoy = db.prepare('SELECT file_id AS fileId, tipo, despues, dato FROM propuestas WHERE id = ?').get(p.id) as (Pick<Propuesta, 'fileId' | 'tipo' | 'despues'> & { dato: string | null }) | undefined
  return !!hoy && huellaProp({ ...hoy, dato: leerDato(hoy.dato).dato }) === huellaProp(p)
}

/** Como falla de un Aplicar, con el nombre que la persona vio en la lista (no el de lo que hoy tiene ese número). */
export const fallaPorCambio = (v: Visto) => ({ fileId: v.fileId, rel: v.rel, error: T.cambio })

/**
 * Lo que llega de la ventana para aplicar o descartar: tiene que ser una lista de renglones vistos. Sin lista NO es «todo» (antes sí:
 * un llamado sin lista aplicaba o descartaba todo lo pendiente, también lo que nadie eligió). Quien quiera todo, pide la lista y la manda.
 */
export function exigirVistos(x: unknown): Visto[] {
  if (!Array.isArray(x)) throw new Error(T.sinLista)
  return x.map((v: Partial<Visto> | null) => {
    if (!v || !Number.isInteger(v.id) || typeof v.huella !== 'string') throw new Error(T.sinLista)
    return { id: v.id as number, huella: v.huella, fileId: Number.isInteger(v.fileId) ? (v.fileId as number) : 0, rel: typeof v.rel === 'string' ? v.rel : '', ...(typeof v.field === 'string' ? { field: v.field } : {}) }
  })
}

/**
 * Las cuentas de un Aplicar, en renglones, que es lo que cuenta la barra («Para aplicar: N»): cada renglón pedido termina en un
 * resultado con nombre (`ResultadoDeAplicar`), y la suma de todos es lo pedido (E206). Antes se contaba «aplicados» y «fallas por
 * tema», y lo demás era el resto de una resta: un mover que ya no correspondía se decía dos veces, una como falla y otra como «ya no
 * hacía falta». Acá nada se resta: core/aplicar.ts va diciendo qué mandó a cada paso y qué falló, y al cerrar se mira la lista. Lo
 * que no cae en ningún nombre queda en `sinExplicar`, a la vista: es una falla de PAILA y hay un test que la espera en 0.
 */
export class Cuenta {
  /** Cada renglón pedido, con su tema (0 si no es de un tema). */
  private filas = new Map<number, number>()
  private dicho = new Map<number, ResultadoDeAplicar>()
  private enviados = new Set<number>()
  private temasMal = new Set<number>()
  private aPapelera = new Set<number>()
  private antes = 0
  /** Cómo terminó cada renglón, después de `cerrar` (para el comprobante, core/aplicar-recibo.ts). */
  readonly finales = new Map<number, ResultadoDeAplicar>()
  /** `alMarcar`: avisa cuando un renglón termina sin aplicarse (para el avance, core/aplicar-avance.ts). */
  constructor(private alMarcar?: (ids: number[]) => void) {}
  pedir(filas: { id: number; fileId: number }[]) { for (const f of filas) this.filas.set(f.id, f.fileId) }
  /** Lo que la pantalla mandó y ya no era lo que mostraba: se cuenta, pero su número ya puede ser de otro renglón. */
  cambiaronAntes(n: number) { this.antes += n }
  /** Esos renglones terminaron así, pase lo que pase después. */
  marcar(r: ResultadoDeAplicar, ids: number[]) { for (const id of ids) if (this.filas.has(id)) this.dicho.set(id, r); this.alMarcar?.(ids) }
  /** Esos renglones llegaron al paso que los aplica: el que después ya no está en la lista, se aplicó. */
  enviar(ids: number[]) { for (const id of ids) this.enviados.add(id) }
  /** Los temas en los que falló escribir (la falla viene por tema: son todos sus renglones que sigan en la lista). */
  fallaronTemas(fileIds: number[]) { for (const f of fileIds) this.temasMal.add(f) }
  /** Los temas que fueron a la papelera: sus otros renglones salen de la lista sin aplicarse (core/trash.ts). */
  fueronALaPapelera(fileIds: number[]) { for (const f of fileIds) this.aPapelera.add(f) }
  /** ¿Ese tema fue a la papelera en esta tanda? */
  seFue(fileId: number) { return this.aPapelera.has(fileId) }
  /** `lista`: la de después de aplicar. `cancelado`: solo entonces puede quedar un renglón sin tocar. */
  cerrar(lista: { id: number }[], cancelado: boolean): CuentaDeAplicar {
    const sigue = new Set(lista.map((p) => p.id))
    const c = Object.fromEntries(RESULTADOS_DE_APLICAR.map((r) => [r, 0])) as Record<ResultadoDeAplicar, number>
    c.cambiaron = this.antes
    for (const [id, tema] of this.filas) {
      const enLista = (): ResultadoDeAplicar => (this.enviados.has(id) && this.temasMal.has(tema) ? 'fallaron' : cancelado ? 'sinTocar' : 'sinExplicar')
      const fuera = (): ResultadoDeAplicar => (this.enviados.has(id) ? 'aplicados' : this.aPapelera.has(tema) ? 'conSuTema' : 'sinExplicar')
      const r = this.dicho.get(id) ?? (sigue.has(id) ? enLista() : fuera())
      this.finales.set(id, r); c[r]++
    }
    return { ...c, pedidos: this.filas.size + this.antes }
  }
}
