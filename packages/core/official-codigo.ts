// Nombres oficiales: el tema de Deezer que tiene el código de grabación (ISRC) del archivo, como una evidencia más (D227, paso 4).
// El código ya se lee siempre (core/isrc.ts, `file_isrc`) y Deezer conoce casi todos (medido el 22/12: 98,5 % de 1.006). A Deezer se
// le manda solo el código (`track/isrc:<código>`), si está prendido, y su respuesta se guarda 24 h (online/vence.ts), en la misma
// clave que usa «Traer una lista» (listdeezer.ts, `isrcKey`): una sola pregunta sirve para las dos cosas.
// No es un atajo: el tema que vuelve entra con los demás de Deezer y pasa por el mismo filtro de título, artista y duración
// (official.ts, `bestRec`). Un código mal puesto o repetido, que trae otra canción, no confirma nada y no cambia nada.
import type { Db } from './db'
import { deEstaVersion } from './fecha-archivo'
import { isrcKey } from './listdeezer'
import type { NameRow } from './official-findings'
import type { RecHit } from './online/hits'
import type { OnlineCache } from './online/http'
import type { Pedido } from './online/motor'
import type { Deezer } from './online/sources'

/** El código de grabación de cada tema (id → código): los leídos de un archivo que no cambió desde entonces. */
export function codigosDeTemas(db: Db): Map<number, string> {
  const filas = db.prepare(`SELECT i.file_id AS id, i.isrc FROM file_isrc i JOIN files f ON f.id = i.file_id AND ${deEstaVersion('i', 'f')} WHERE i.isrc IS NOT NULL`).all() as { id: number; isrc: string }[]
  return new Map(filas.map((r) => [r.id, r.isrc.toUpperCase()]))
}

/** Un código por preguntar: con qué clave se guarda, de qué tema es (su clave de nombres oficiales) y qué se ve mientras se pregunta. */
export interface CodigoDeTema { isrc: string; clave: string; tema: string; label: string }

/** Los códigos de los temas con nombre, sin repetir: cada código se pregunta una vez, por el primer tema que lo trae. */
export function codigosPorTema(byKey: Map<string, NameRow[]>, codigos: Map<number, string>): CodigoDeTema[] {
  const out = new Map<string, CodigoDeTema>()
  if (!codigos.size) return []
  for (const [tema, grupo] of byKey) for (const g of grupo) {
    const isrc = codigos.get(g.id)
    if (isrc && !out.has(isrc)) out.set(isrc, { isrc, clave: isrcKey(isrc), tema, label: `${g.artist} - ${g.title}` })
  }
  return [...out.values()]
}

/** Los pedidos a Deezer de esos códigos, para la fila del motor común (online/motor.ts). `item`: el tema, para contar encontrados. */
export const pedidosPorCodigo = (cs: CodigoDeTema[], dz: Deezer): Pedido[] =>
  cs.map((c) => ({ area: 'deezer', key: c.clave, item: c.tema, label: c.label, ask: () => dz.byIsrc(c.isrc) }))

/**
 * Suma a lo que Deezer contestó por el nombre de un tema lo que contestó por su código, si está guardado: va primero y sin
 * repetir el mismo tema de Deezer. Si no hay nada guardado por código (o venció), devuelve lo mismo que recibió. Solo lee.
 */
export function conLoDelCodigo(db: Db, cache: OnlineCache): (id: number, deezer: RecHit[] | undefined) => RecHit[] | undefined {
  // sin ningún código guardado no hace falta leer `file_isrc` (la mayoría de las bibliotecas, antes de la primera búsqueda)
  if (![...cache.known('deezer')].some((k) => k.startsWith('isrc:'))) return (_id, deezer) => deezer
  const codigos = codigosDeTemas(db)
  return (id, deezer) => {
    const isrc = codigos.get(id)
    const g = isrc ? cache.get<RecHit | null>('deezer', isrcKey(isrc)) : null
    const h = g?.status === 'ok' ? g.data : null
    return h ? [h, ...(deezer ?? []).filter((x) => !x.id || x.id !== h.id)] : deezer
  }
}
