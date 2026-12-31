// Los temas anotados que faltan, buscados por su nombre limpio (lo usa core/wanted.ts para no anotar dos veces el mismo). Se guarda el índice
// entre un tema y el otro: leerlos a todos por cada uno trababa 13 s la ventana al traer una lista de 2.000 que no tenés (30/12).
import type { Db } from './db'
import { limpio } from './falta-del-disco'

const clave = (artist: string, title: string) => `${limpio(artist)}|${limpio(title)}`

export class FaltanPorNombre {
  private indice: { marca: string; por: Map<string, number> } | null = null
  constructor(private db: Db) {}

  /** Cambia si entró, salió o se tocó alguno (también desde otro lado, o si se deshizo una transacción). */
  private marca(): string {
    const r = this.db.prepare('SELECT COUNT(*) AS n, MAX(id) AS id, MAX(updated_at) AS at FROM wanted WHERE file_id IS NULL').get() as { n: number; id: number | null; at: string | null }
    return `${r.n}|${r.id}|${r.at}`
  }

  /** La fila (la más vieja) de un tema que falta con ese nombre. */
  buscar(artist: string, title: string): number | null {
    const marca = this.marca()
    if (this.indice?.marca !== marca) {
      const por = new Map<string, number>()
      for (const w of this.db.prepare('SELECT id, artist, title FROM wanted WHERE file_id IS NULL ORDER BY id').all() as { id: number; artist: string; title: string }[]) {
        const k = clave(w.artist, w.title)
        if (!por.has(k)) por.set(k, w.id)
      }
      this.indice = { marca, por }
    }
    return this.indice!.por.get(clave(artist, title)) ?? null
  }

  /** Recién anotado (después de buscarlo): entra al índice sin leer los demás. */
  sumar(artist: string, title: string, id: number) {
    if (!this.indice) return
    const k = clave(artist, title)
    if (!this.indice.por.has(k)) this.indice.por.set(k, id)
    this.indice.marca = this.marca()
  }
}
