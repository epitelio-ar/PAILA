// NAPIA: lo que una lista apartó a «descartados», guardado al lado de su índice (`<lista>.apartadas.json`): qué tema, por qué, en qué archivo
// y de quién vino. Hasta el 26/12 vivía solo en la memoria del control (control.ts): si la lista se cortaba, se cerraba la ventana o se
// apagaba la PC, al seguirla el índice de sockseek decía «ya estaba» de una copia que no está en tu carpeta, y la buena quedaba escondida.
// De acá salen las tres cosas: seguir la lista (`ControlCalidad.retomar`: el tema sigue pendiente, sin repetir a esos usuarios), el índice
// (`olvidarRutas`) y la entrega de la que es para que escuches (para-escuchar.ts).
// - Se anota antes de mover: si se corta en el medio y el archivo no llegó, ese renglón no vale (`de` mira que esté).
// - Vale mientras el tema siga pendiente: si llegó una buena, o la lista terminó de buscar, se olvida, y pedirla otra vez busca todo de nuevo.
// - Si el archivo está tomado, el cambio espera al lado (datos/archivo-cuidado.ts). Tests: tests/napia-apartadas.test.ts.
import fs from 'node:fs'
import type { MotivoTrucho, RevisionCalidad, TrackProgress } from '@paila/shared/napia'
import type { OtraMezcla } from '@paila/shared/canales'
import { archivoCuidado, type ArchivoCuidado, type Definicion } from '../datos/archivo-cuidado'
import { mejorQueLaOtra, type Revision } from './calidad'
import { clave } from './control-partes'
import { dentro, enElIndice, olvidarRutas } from './indice-anotar'
import { sinValor } from '@paila/shared/napia-en-curso'

type Tema = { artist: string; title: string }
export interface Apartada extends Tema {
  /** Dónde la dejó sockseek (lo que dice su índice) y dónde quedó. */
  de: string
  archivo: string
  /** Por qué se apartó. null: no se pudo revisar, y ya había una para que escuches. */
  motivo: MotivoTrucho | null
  /** Se apartó SOLO por ser otra mezcla que la tuya: lo demás lo pasó. */
  mezcla?: OtraMezcla
  otra?: string
  nota: string | null
  es: string | null
  /** Lo medido, para quedarse con la mejor (calidad.ts, mejorQueLaOtra). */
  medido?: Pick<Revision, 'nota' | 'effKbps' | 'marcas'>
  format: string | null
  fuente: string | null
  /** No se pudo mirar en ese momento (en uso): se mira otra vez al terminar la lista (mirar-de-nuevo.ts). Con qué nombre venía y qué nota se le esperaba. */
  ahora?: boolean
  remoto?: string | null
  anunciada?: string | null
  /** Ya se entregó para escuchar, y sigue anotada porque de ese tema queda otra sin mirar. */
  entregada?: boolean
}

/** Un renglón que se entiende: uno vacío o a medio escribir se saltea (hasta el 26/12 un `null` frenaba la lista cada vez que se seguía). */
const vale = (x: Apartada | null): x is Apartada => [x?.artist, x?.title, x?.de, x?.archivo].every((v) => typeof v === 'string')

type Cambio = { suma?: Apartada; olvida?: string[]; quita?: string }
const APARTADAS: Definicion<Apartada[], Cambio> = {
  que: 'memoria', vacio: () => [], valido: Array.isArray,
  aplicar: (hay, { suma, olvida, quita }) => {
    const queda = hay.filter((x) => vale(x) && x.archivo !== suma?.archivo && x.archivo !== quita && !olvida?.includes(clave(x)))
    return suma ? [...queda, suma] : queda.length === hay.length ? hay : queda
  },
}
export const archivoApartadas = (indice: string) => indice.replace(/\.csv$/i, '') + '.apartadas.json'

export class Apartadas {
  private archivo: ArchivoCuidado<Apartada[], Cambio> | null = null
  private enMemoria: Apartada[] = [] // sin índice (quien usa el control suelto), solo mientras corre

  private indice: string | null = null
  abrir(indice: string) { this.indice = indice; this.archivo = archivoCuidado(archivoApartadas(indice), APARTADAS) }
  todas(): Apartada[] { return (this.archivo?.leer() ?? this.enMemoria).filter(vale) }
  private cambiar(c: Cambio) { if (this.archivo) this.archivo.cambiar(c); else this.enMemoria = APARTADAS.aplicar(this.enMemoria, c) }

  /** Las de un tema que siguen en «descartados», de la primera a la última. */
  de(t: Tema): Apartada[] { const k = clave(t); return this.todas().filter((x) => clave(x) === k && fs.existsSync(x.archivo)) }
  /** De las apartadas solo por ser otra mezcla, la mejor (si son iguales, la primera). */
  paraEscuchar(t: Tema): (Apartada & { mezcla: OtraMezcla }) | null {
    const l = this.de(t).filter((x): x is Apartada & { mezcla: OtraMezcla } => !!x.mezcla && !!x.medido)
    return l.reduce<(typeof l)[number] | null>((m, x) => (!m || mejorQueLaOtra(x.medido!, m.medido!) ? x : m), null)
  }
  /** Las de un tema que no se pudieron mirar, y dónde está cada una (si tampoco se dejó mover, sigue en la carpeta de trabajo). */
  sinMirar(t: Tema): (Apartada & { esta: string })[] {
    const k = clave(t)
    return this.todas().filter((x) => x.ahora && clave(x) === k).flatMap((x) => { const esta = [x.archivo, x.de].find((f) => fs.existsSync(f)); return esta ? [{ ...x, esta }] : [] })
  }
  quitar(a: Apartada) { this.cambiar({ quita: a.archivo }) }
  anotar(a: Apartada) { this.cambiar({ suma: a }) }
  olvidar(temas: Tema[]) { const k = new Set(temas.map(clave)); if (this.todas().some((x) => k.has(clave(x)))) this.cambiar({ olvida: [...k] }) }

  /** Lo apartado no está donde dice el índice de sockseek: sin sacarlo de ahí, la próxima vez lo daría por «ya estaba». `movidos`: lo que sí llegó. */
  sacarDelIndice(movidos: ReadonlyMap<string, string>) {
    try { if (this.indice) olvidarRutas(this.indice, this.todas().map((x) => x.de).filter((f) => !movidos.has(f))) } catch { /* tomado: se prueba al seguirla */ }
  }

  /** Se sigue una lista cortada: cada tema con algo apartado queda como estaba, pendiente de otra fuente (va a las vueltas: continua.ts), sin los usuarios que ya mandaron una que no sirvió. */
  retomar(filas: TrackProgress[], trabajo: string, nueva: (f: TrackProgress) => RevisionCalidad, vetar: (f: TrackProgress, usuario: string | null) => void) {
    if (!this.indice || !this.todas().length) return
    let estan = new Map<string, string>()
    try { estan = enElIndice(this.indice) } catch { /* tomado: se sigue con lo anotado */ }
    for (const f of filas) {
      const l = this.de(f), u = l.at(-1), esta = estan.get(`${f.artist.trim()}|${f.title.trim()}`.toLowerCase())
      if (!u) continue
      if (esta && !dentro(esta, trabajo)) { this.olvidar([f]); continue } // después llegó por otro lado (la carpeta entera de un disco)
      for (const x of l) vetar(f, x.fuente)
      f.calidad = { ...nueva(f), nota: u.nota, es: u.es, motivo: u.motivo, otra: u.otra, mezcla: u.mezcla, descartadas: l.length, estado: 'trucho' }
      Object.assign(f, { path: u.archivo, format: u.format, fuente: u.fuente })
      // otra copia quedó bajada sin revisar: va con la corrida principal, que la da por «ya estaba», y se revisa
      if (esta) Object.assign(f.calidad, { estado: 'otraFuente', intentos: 1 })
      else Object.assign(f, { state: 'bajado', percent: 100 })
    }
  }

  /** La lista terminó de buscar: lo que no se consiguió ya no espera nada. Queda anotado solo lo que no se dejó mover o mirar. */
  terminar(filas: TrackProgress[]) { this.olvidar(filas.filter((f) => sinValor(f) && !f.sacado && !this.paraEscuchar(f) && !this.sinMirar(f).length)) }
}
