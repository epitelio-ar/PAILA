// Desde qué nota un tema cuenta como mala, guardado en la base (el autor, 09/12; la escala está en @paila/shared/nota-mala).
// La leen «Mejorar calidad» (ipc/inbox.ts → core/wanted.ts), el estado de la colección (core/estado-grupos.ts) y, por ellos, el
// Inicio, Sonido de un vistazo y la exportación. Hasta el 09/12 la lista tenía la casilla "También nota C": si estaba tildada,
// se respeta (desde C) hasta que se elija otra cosa.
import type { Db } from './db'
import { CLAVE_NOTA_DESDE, leerNotaDesde, NOTA_DESDE_FABRICA, type NotaDesde } from '@paila/shared/nota-mala'

const valor = (db: Db, k: string) => (db.prepare('SELECT value FROM settings WHERE key = ?').get(k) as { value: string } | undefined)?.value

/** La nota desde la que cuenta como mala (de fábrica, D). */
export function notaDesde(db: Db): NotaDesde {
  const v = valor(db, CLAVE_NOTA_DESDE)
  if (v != null) return leerNotaDesde(v)
  try { if ((JSON.parse(valor(db, 'wanted.criterios') ?? '{}') as { fair?: boolean }).fair) return 'C' } catch { /* lo viejo roto: de fábrica */ }
  return NOTA_DESDE_FABRICA
}

/** La guarda (cualquier otra cosa queda en la de fábrica). */
export function guardarNotaDesde(db: Db, d: NotaDesde) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(CLAVE_NOTA_DESDE, leerNotaDesde(d))
}
