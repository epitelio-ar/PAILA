// La carpeta entera de un disco, como la cuenta sockseek (leído en su código, v3.1.0): cada archivo de la carpeta es un tema
// propio, con el artista y el título sacados del NOMBRE del archivo (sin el número de pista); pide todos juntos al empezar (un
// download_start por archivo, tapas y .cue incluidos, con la ruta entera en la compu del otro) y después esperan en la cola de esa
// persona; al terminar cada uno, un track_state (con la misma ruta en `filename` si terminó bien; sin nombre si falló o se canceló).
// Si un archivo falla, deja esa carpeta y prueba otra, de otra persona o de la misma. Por eso acá cada archivo se reconoce por su
// ruta y no por artista y título, como en una lista común (progress.ts): «Mono\01 - X.flac» y «Stereo\01 - X.flac» tienen el mismo
// título y eran un solo renglón (el segundo pisaba al primero; el disco del 22/12, con mezcla mono y estéreo). Y cuando sockseek
// cambia de carpeta, los archivos de la que dejó ya no cuentan. Es otra carpeta si el archivo nuevo es de otra persona, si queda
// fuera de la carpeta del disco (la parte común de las rutas del primer pedido, que llega todo junto: «Disco\Mono» y «Disco\Stereo»
// son el mismo disco; «Disco (1966)» y «Disco [FLAC]», no), o si aparece después de que falló un archivo de audio (una tapa o un
// .cue que fallan no cambian nada). Lo enchufa disco-correr.ts en el Progress de esa corrida. Tests: tests/napia-disco-avance.test.ts.
import { AUDIO_EXT } from '../files'
import type { TrackProgress } from '@paila/shared/napia'

const clave = (artist: string, title: string) => `${artist}\u0000${title}`.toLowerCase().replace(/\s+/g, ' ').trim()
const partes = (ruta: string) => ruta.replace(/\\/g, '/').toLowerCase().split('/').filter(Boolean)
const base = (ruta: string) => partes(ruta).pop() ?? ''
const TERMINO = new Set(['bajado', 'yaEstaba', 'noEncontrado', 'fallo', 'cancelado'])
const FALLO = new Set(['noEncontrado', 'fallo', 'cancelado'])
/** Un renglón que es de audio (o del que no se sabe el archivo): la tapa, el .cue y el .log no. */
const esAudio = (r: TrackProgress) => !r.archivo || AUDIO_EXT.has(/\.([a-z0-9]{1,5})$/i.exec(r.archivo)?.[1].toLowerCase() ?? '')
const adentro = (dir: string[], raiz: string[]) => raiz.every((p, i) => dir[i] === p)

export class ArchivosCarpeta {
  private porRuta = new Map<string, TrackProgress>()
  /** La carpeta del disco en la compu del otro: lo que tienen en común las rutas del primer pedido (null: todavía no se sabe). */
  private raiz: string[] | null = null
  /** Cuántas carpetas se probaron en esta corrida (1: la primera). */
  carpetas = 0
  /** Si sockseek cambió de carpeta: la nueva es de otra persona o es otra carpeta (de la misma, o no se sabe de quién). */
  cambio: 'persona' | 'carpeta' | null = null
  /** Por qué no se consiguió el disco, si sockseek lo dijo (su failureReason del disco entero, un aviso sin título; progress.ts). */
  motivo: string | null = null

  /**
   * El renglón del archivo de un aviso. `filas`: los renglones del Progress (acá se agregan y, si sockseek cambió de carpeta, se
   * vacían). `empieza`: el aviso es un download_start (el único que puede traer un archivo nuevo).
   */
  tema(filas: TrackProgress[], d: { artist?: string; title?: string; filename?: unknown; username?: unknown }, empieza: boolean): TrackProgress {
    const ruta = typeof d.filename === 'string' ? d.filename : '', k = clave(d.artist ?? '', d.title ?? '')
    const visto = this.porRuta.get(ruta)
    if (visto) return visto
    if (!empieza) {
      // un aviso que no trae la ruta tal cual (o no la trae): por el nombre del archivo si es uno solo, o por el título, el que todavía no terminó
      const mismos = ruta ? filas.filter((r) => r.archivo && base(r.archivo) === base(ruta)) : []
      const t = (mismos.length === 1 ? mismos[0] : undefined) ?? filas.find((r) => clave(r.artist, r.title) === k && !TERMINO.has(r.state)) ?? filas.find((r) => clave(r.artist, r.title) === k)
      if (t) return t
    } else {
      const persona = filas.filter((r) => r.fuente).at(-1)?.fuente, dir = ruta ? partes(ruta).slice(0, -1) : null
      const otraPersona = !!persona && typeof d.username === 'string' && persona !== d.username
      // el primer pedido llega todo junto, antes de que se mueva nada: mientras tanto, cada archivo ajusta cuál es la carpeta del disco
      const quieta = !filas.some((r) => (r.bytes ?? 0) > 0 || TERMINO.has(r.state))
      const afuera = !!dir && !!this.raiz && !quieta && !adentro(dir, this.raiz)
      if (otraPersona || afuera || filas.some((r) => FALLO.has(r.state) && esAudio(r))) {
        filas.length = 0; this.porRuta.clear(); this.raiz = null; this.carpetas++
        this.cambio = otraPersona ? 'persona' : 'carpeta'
      }
      this.carpetas ||= 1
      if (dir) this.raiz = this.raiz ? this.raiz.filter((p, i) => adentro(dir.slice(0, i + 1), this.raiz!.slice(0, i + 1))) : dir
    }
    // un aviso anterior de ese título que todavía no tenía archivo: es este
    let t = empieza ? filas.find((r) => !r.archivo && !TERMINO.has(r.state) && clave(r.artist, r.title) === k) : undefined
    if (!t) { t = { artist: d.artist ?? '', title: d.title ?? '', state: 'espera', percent: null, detail: null, path: null, format: null }; filas.push(t) }
    if (ruta) this.porRuta.set(ruta, t)
    return t
  }
}
