// El comprobante de un Aplicar: de los cambios que se mandaron, cuántos se hicieron, por tipo, y por qué no los que no. Sale de la
// cuenta del motor (core/lista-vista.ts, `Cuenta`), que le pone un resultado a cada renglón: por eso suma siempre lo pedido, y es el
// mismo número que decía la ventana antes de apretar. Lo arma core/aplicar.ts al terminar. Test: tests/aplicar-un-numero.test.tsx.
import { contarCambios, tipoDe, type NoAplicados, type ReciboAplicar, type TipoAplicar } from '@paila/shared/aplicar-cuenta'
import type { ResultadoDeAplicar } from '@paila/shared/types'

/** Cuántos nombres viajan por motivo: alcanzan para mostrarlos; el número va siempre entero. */
const NOMBRES = 200

export interface FilaDeRecibo { id: number; fileId: number; rel: string; field?: string; resultado: ResultadoDeAplicar; motivo?: string | null }

export function armarRecibo(filas: FilaDeRecibo[], tanda: number | null): ReciboAplicar {
  const no = new Map<TipoAplicar, Map<string, NoAplicados & { vistos: Set<string> }>>(), hechos = new Map<TipoAplicar, number>()
  for (const f of filas) {
    const tipo = tipoDe(f.field)
    if (f.resultado === 'aplicados') { hechos.set(tipo, (hechos.get(tipo) ?? 0) + 1); continue }
    const grupos = no.get(tipo) ?? new Map<string, NoAplicados & { vistos: Set<string> }>(), clave = `${f.resultado}|${f.motivo ?? ''}`
    const g = grupos.get(clave) ?? { resultado: f.resultado, motivo: f.motivo ?? null, cuantos: 0, temas: 0, rels: [], ids: [], vistos: new Set<string>() }
    g.cuantos++; g.ids.push(f.id)
    if (!g.vistos.has(f.rel)) { g.vistos.add(f.rel); g.temas++; if (g.rels.length < NOMBRES) g.rels.push(f.rel) } // un tema con dos cambios que no se pudieron, una vez
    grupos.set(clave, g); no.set(tipo, grupos)
  }
  const tipos = contarCambios(filas).tipos.map(({ tipo, total }) => ({ tipo, total, hechos: hechos.get(tipo) ?? 0, no: [...(no.get(tipo)?.values() ?? [])].map(({ vistos: _, ...x }): NoAplicados => x).sort((a, b) => b.cuantos - a.cuantos) }))
  return {
    tanda, pedidos: filas.length, aplicados: filas.filter((f) => f.resultado === 'aplicados').length, tipos,
    cancelado: filas.some((f) => f.resultado === 'sinTocar'), // solo queda algo sin tocar si se canceló
  }
}
