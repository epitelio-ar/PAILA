// Al volver a mirar una lista con casillas (después de proponer, aplicar o descartar), lo que destildaste sigue destildado: entra
// tildado solo lo nuevo. Lo usa Arreglar nombres, que re-tildaba todos los pasos en cada vuelta (auditoría del 09/12).

/** `todos`: lo que hay ahora. `antes`: lo que había la vez anterior. `tildados`: lo que estaba tildado entonces. */
export function tildesQueQuedan<K>(todos: readonly K[], antes: ReadonlySet<K> | null, tildados: ReadonlySet<K>): Set<K> {
  return new Set(todos.filter((k) => !antes || !antes.has(k) || tildados.has(k)))
}
