// Ayuda de los tests de la carpeta entera de un disco (tests/napia-disco-avance.test.ts y napia-disco-bajada.test.ts): un sockseek
// contado a mano que manda los avisos de una carpeta EN LA FORMA REAL (leída en el código de sockseek v3.1.0, RunAlbumDownloads):
// - un download_start por archivo, todos juntos al empezar (tapas y .cue incluidos), con la ruta entera en la compu del otro, el
//   peso, y el artista y el título sacados del NOMBRE DEL ARCHIVO, sin el número de pista (dos archivos pueden tener el mismo);
// - download_progress con jobId, bytes y el peso total (no dice de qué archivo es: se reconoce por el peso);
// - un track_state por archivo al terminar, con `filename` si terminó bien; si falla, sin `filename`, y de los demás de esa
//   carpeta no avisa (la deja y prueba la de otra persona).
import path from 'node:path'
import { buildArgs } from '@paila/core/sockseek/args'
import { rutasTrabajo } from '@paila/core/sockseek/carpetas'
import { ListaContinua } from '@paila/core/sockseek/continua'
import { escribirEntrada } from '@paila/core/sockseek/entrada'
import { LENTITUD } from '@paila/core/sockseek/lentitud'
import { Progress } from '@paila/core/sockseek/progress'
import { ArchivosCarpeta } from '@paila/core/sockseek/progress-carpeta'
import { archivosDeCarpeta } from '@paila/core/sockseek/disco-avance'
import { SockseekRun } from '@paila/core/sockseek/run'
import type { NapiaList, NapiaOptions, TemaDisco } from '@paila/shared/napia'

export const ev = (type: string, data: Record<string, unknown>) => JSON.stringify({ type, data })
export const tema = (n: number, title: string, artist = 'Los Redondos'): TemaDisco => ({ n, artist, title, duration: null })

/** El título que sockseek le pone a un archivo: su nombre sin la carpeta, la extensión ni el número de pista. */
export const tituloDe = (f: string) => f.split('/').pop()!.replace(/\.[a-z0-9]+$/i, '').replace(/^\s*\d{1,3}[\s.\-_)]+/, '').trim()

export class Carpeta {
  p = new Progress([])
  usuario = 'ana'
  /** La carpeta del disco en la compu del otro (cambiarla: otra carpeta de la misma persona). */
  disco = 'Disco'
  constructor(private artista = 'Los Redondos') { this.p.carpeta = new ArchivosCarpeta() }
  /** Cómo se llama el archivo en la compu del otro («Mono/01 - X.flac» queda en su subcarpeta). */
  ruta(f: string) { return `@@${this.usuario}\\Musica\\${this.artista} - ${this.disco}\\${f.replace(/\//g, '\\')}` }
  /** Pide los archivos, todos juntos: [nombre, peso]. */
  pide(...archivos: [string, number][]) {
    for (const [f, size] of archivos) this.p.stdout(ev('download_start', { artist: this.artista, title: tituloDe(f), username: this.usuario, filename: this.ruta(f), size, extension: f.split('.').pop() }))
  }
  llega(size: number, percent: number) { this.p.stdout(ev('download_progress', { jobId: `j${size}`, bytesTransferred: Math.round((size * percent) / 100), totalBytes: size, percent })) }
  termina(f: string) { this.p.stdout(ev('track_state', { artist: this.artista, title: tituloDe(f), filename: this.ruta(f), lifecycleState: 'Terminal', terminalOutcome: 'Succeeded', extension: f.split('.').pop() })) }
  falla(f: string) {
    this.p.stdout(ev('download_failed', { artist: this.artista, title: tituloDe(f), username: this.usuario, filename: this.ruta(f), error: 'Soulseek.TransferException', message: 'cortado' }))
    this.p.stdout(ev('track_state', { artist: this.artista, title: tituloDe(f), lifecycleState: 'Terminal', terminalOutcome: 'Failed', failureReason: 'AllDownloadsFailed' }))
  }
  archivos() { return archivosDeCarpeta(this.p.tracks) }
}

/** La lista tema por tema, como la baja NAPIA después de la carpeta entera (continua.ts), con el sockseek de mentira: cómo terminó cada tema. */
export async function listaTemaPorTema(disco: NapiaList, datos: string, alCorrer = () => {}) {
  const opc: NapiaOptions = { calidad: 'cualquiera', sacarRemaster: true, primeros: null, saltearTenes: false, arreglarNombres: false }
  const falso = path.join(__dirname, 'fixtures', 'sockseek-falso.mjs'), rt = rutasTrabajo(datos, disco.name)
  const lista: ListaContinua<(NapiaList['tracks'])[number]> = new ListaContinua({
    rows: disco.tracks, indice: rt.indice, frenar: () => false, lentitud: LENTITUD, atasco: { espera: 60_000 }, ventanaPropia: true,
    control: { ver() {}, vacio: async () => {}, reintentos: () => [], terminar() {}, reabrir() {}, cerrarReintentos() {}, retomar() {}, cerrarApartadas: async () => {}, vetadosDe: () => [] } as never,
    correr: (c) => {
      alCorrer()
      const args = buildArgs({ csvPath: escribirEntrada(path.join(datos, 'listas'), 'L', c.filas, c.reintentos, c.dirigidos), outputDir: rt.trabajo, options: opc, indexPath: rt.indice, sinAcciones: true, lista: true })
      return new SockseekRun({ command: process.execPath, args: [falso, ...args], env: process.env }, c.tracks, () => {})
    },
  })
  await lista.bajar()
  return Object.fromEntries(lista.tracks.map((t) => [t.title, t.state]))
}
