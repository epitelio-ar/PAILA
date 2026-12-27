// La cuenta de la franja «Nombres oficiales» (Nombres y tags): cuántos temas hay, cuánto falta preguntar a cada fuente, cuánto va a
// tardar y de qué depende, y cuántas propuestas hay para revisar. Calcularla recorre toda la biblioteca con "Arreglar nombres" y mira lo
// guardado de cada tema (unos 5 s con los 3.000 temas del autor): con la 1.1.0, mientras buscaba, la ventana quedaba trabada de 1 a
// 3,5 s varias veces por minuto (tropiezos del 14/12). Ahora se calcula en el hilo de Arreglar nombres (core/tidyworker.ts) y la
// ventana recibe al instante lo último calculado (`PorMarca`); si la base cambió, se recalcula por detrás y se avisa cuando está.
// Tests: tests/nombres-oficiales-ventana.test.ts.
import type { Db } from './db'
import type { NamesStatus } from '@paila/shared/types'
import type { TidyRule } from '@paila/shared/tidy-profiles'
import { cleanedRows, OfficialSearch, type FuentesActivas } from './official-run'
import { OnlineCache } from './online/http'
import { dejadosDe } from './estado-dejar'
import { oficialesParaRevisar } from './tidy-official'

/** La cuenta de la franja con estas reglas (las elegidas en Arreglar nombres) y estas fuentes (según las claves). Solo lee la base. */
export function estadoNombres(db: Db, rules: TidyRule[], activas: FuentesActivas): NamesStatus {
  const rows = cleanedRows(db, rules)
  const busca = new OfficialSearch(db, { ua: '', keys: () => ({}), activas }), t = busca.todo(rows), dejados = dejadosDe(db, 'internet')
  return {
    tracks: t.tracks, artists: t.artists, unnamed: t.unnamed, reconocer: t.reconocer,
    // por tema, sin los que dejaste como están: el número del Inicio (core/estado-grupos.ts, `internet`)
    temas: [...busca.porBuscar(rows)].filter((id) => !dejados.has(id)).length,
    left: { musicbrainz: t.musicbrainz, deezer: t.deezer, discogs: t.discogs, acoustid: t.acoustid, audd: t.audd },
    done: new OnlineCache(db).counts(),
    minutes: Math.ceil(t.seconds / 60), // lo de la fuente más lenta (core/official-run.ts, SEG)
    limita: t.limita,
    // cuántos temas tienen algo que Arreglar nombres va a mostrar de verdad (nada si su perfil no usa los nombres oficiales)
    proposals: rules.includes('oficial') ? oficialesParaRevisar(db, rows) : 0,
  }
}

/**
 * Lo calculado mientras la marca no cambie (core/marca-base.ts, más lo de afuera que cuente). Si cambió y ya hay algo calculado, `pedir`
 * lo devuelve al instante y recalcula por detrás; lo nuevo llega por `avisar`. La primera vez (o con `esperar`) espera el cálculo.
 * Nunca hay dos cálculos a la vez: lo pedido mientras uno corre se calcula una vez más al terminar, si la marca siguió cambiando.
 */
export class PorMarca<T> {
  private g: { marca: string; valor: T } | null = null
  private enCurso: Promise<T> | null = null
  constructor(private marca: () => string, private calcular: () => Promise<T>, private avisar: (v: T) => void = () => {}) {}

  /** `esperar`: si cambió algo, esperar lo nuevo (después de un cambio hecho a mano, que la pantalla no muestre lo de antes). */
  pedir(esperar = false): Promise<T> {
    const m = this.marca()
    if (this.g && this.g.marca === m) return Promise.resolve(this.g.valor)
    const p = this.lanzar()
    return this.g && !esperar ? Promise.resolve(this.g.valor) : p
  }

  /** Que lo próximo se calcule de nuevo (aunque la marca no haya cambiado). */
  olvidar() { this.g = null }

  private siguiente: { p: Promise<T>; res: (v: T) => void; rej: (e: unknown) => void } | null = null
  private lanzar(): Promise<T> {
    if (this.enCurso) {
      // ya se está calculando con la base de antes: lo pedido ahora espera el cálculo que sigue
      if (!this.siguiente) { let res!: (v: T) => void, rej!: (e: unknown) => void; const p = new Promise<T>((a, b) => { res = a; rej = b }); void p.catch(() => {}); this.siguiente = { p, res, rej } }
      return this.siguiente.p
    }
    const m = this.marca()
    const p = this.calcular().then((v) => { this.g = { marca: m, valor: v }; this.avisar(v); return v })
    this.enCurso = p
    void p.catch(() => {}).finally(() => {
      this.enCurso = null
      const w = this.siguiente
      this.siguiente = null
      if (!w) return
      if (this.g && this.g.marca === this.marca()) w.res(this.g.valor) // no cambió nada mientras: lo recién calculado vale
      else this.lanzar().then(w.res, w.rej)
    })
    return p
  }
}
