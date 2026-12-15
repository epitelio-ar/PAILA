// NAPIA: un tema no se clava en la cola de alguien. Cuando sockseek elige una copia, le pide el archivo a esa persona; si tiene
// muchos pedidos antes (una cola de cientos o miles), el tema queda «bajando» sin recibir nada, a veces horas, y sockseek no lo
// suelta: su --max-stale-time solo mira lo que ya empezó a llegar. El autor, 15/12: «pq clavarse con esos dos?». Antes, NAPIA
// solo podía cortar la corrida entera cuando no quedaba otra cosa (lentitud.ts). Con la conexión única, sockseek deja pedir «probá
// la copia siguiente» para un tema solo (servidor-temas.ts, next-candidate): si un tema lleva COLA_MAX sin recibir ni un byte de
// esa persona, se le pide eso una vez por copia, y lo demás sigue igual. Puro (recibe la hora). Tests: tests/napia-1-1-6.test.ts.
import type { TrackProgress } from '@paila/shared/napia'

/** Cuánto se espera en la cola de una persona antes de probar otra copia (lo mismo que se observa una fuente lenta: lentitud.ts). */
export const COLA_MAX = 60_000

/** Qué copia está pidiendo ese tema (si sockseek pasa a otra, empieza de cero). */
const copia = (t: TrackProgress) => `${t.fuente ?? ''}|${t.archivo ?? ''}`

export class VigiaCola {
  private desde = new Map<TrackProgress, { copia: string; desde: number; pedida: boolean }>()
  constructor(private readonly max = COLA_MAX) {}

  /** Los temas que llevan `max` esperando en la cola de alguien sin recibir nada, una sola vez por copia. */
  aOtraCopia(tracks: TrackProgress[], ahora: number): TrackProgress[] {
    const salen: TrackProgress[] = []
    for (const t of tracks) {
      if (t.state !== 'bajando' || (t.bytes ?? 0) > 0 || !t.fuente) { this.desde.delete(t); continue }
      let s = this.desde.get(t)
      if (!s || s.copia !== copia(t)) { s = { copia: copia(t), desde: ahora, pedida: false }; this.desde.set(t, s) }
      if (!s.pedida && ahora - s.desde >= this.max) { s.pedida = true; salen.push(t) }
    }
    return salen
  }
}
