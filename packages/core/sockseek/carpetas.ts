// NAPIA: dónde queda lo bajado y dónde trabaja sockseek, sin mezclar sus archivos con la música.
// - Lo bajado: una carpeta propia (por defecto Música\NAPIA), con una subcarpeta por lista ("80s Mood", sin el día: si la
//   volvés a bajar otro día, lo nuevo se suma ahí y lo que ya estaba no se baja de nuevo, gracias al índice de la lista).
// - Lo que está bajando: en la carpeta de datos de NAPIA (trabajo\<lista>\, con los .incomplete); cada tema pasa a la carpeta
//   de la lista recién cuando termina. El _index.csv de sockseek también va a los datos de NAPIA (indices\<lista>.csv), y al
//   terminar se le corrigen las rutas de lo que se movió: así la próxima vez saltea lo que ya bajó.
// - El disco: cuánto espacio libre queda y si es externo (USB) o de red, para decirlo antes de bajar.
import fs from 'node:fs'
import path from 'node:path'
import { execFile, spawnSync } from 'node:child_process'
import { listFileName } from './args'
import { incompleteFiles } from './indexcsv'
import { mountOf } from '../volumes'
import { nombreDelVolumen } from '../volumes-mac'
import { moverSeguro } from '../safefs'
import { corregirIndice, dentro } from './indice-anotar'
import type { Disco } from '@paila/shared/napia'
import { T } from './control.textos'

/**
 * "80s Mood": la carpeta de una lista, siempre la misma (decidido el 22/10: sin el día). Un disco de un artista entero va en
 * `carpeta`: "Soda StereoSignos" (DECISIONES 09/12), cada parte con un nombre que acepta Windows.
 */
export function carpetaLista(nombre: string, carpeta?: string[] | null): string {
  const partes = (carpeta ?? anidadas.get(listFileName(nombre)) ?? []).map((p) => p.trim()).filter(Boolean)
  return partes.length ? path.join(...partes.map(listFileName)) : listFileName(nombre)
}

/**
 * Las listas que van en otra carpeta (`NapiaList.carpeta`), por su nombre: las anota la tanda al sumarlas o retomarlas, así
 * quien solo tiene el nombre (el que baja tema por tema) la encuentra igual. Un reintento, con el mismo nombre, va a la misma.
 */
const anidadas = new Map<string, string[]>()
export function anotarCarpeta(list: { name: string; carpeta?: string[] }) {
  if (list.carpeta?.length) anidadas.set(listFileName(list.name), list.carpeta)
}

/** Las carpetas de trabajo de sockseek dentro de los datos de NAPIA. sockseek guarda en <trabajo>/<lista>/. */
export const rutasTrabajo = (datos: string, nombre: string) => ({
  trabajo: path.join(datos, 'trabajo'),
  carpeta: path.join(datos, 'trabajo', listFileName(nombre)),
  indice: path.join(datos, 'indices', `${listFileName(nombre)}.csv`),
})

/** Un nombre libre en la carpeta: "tema.mp3", y si ya hay uno, "tema (2).mp3". */
export function nombreLibre(dir: string, base: string): string {
  const ext = path.extname(base), stem = base.slice(0, base.length - ext.length)
  let candidate = path.join(dir, base)
  for (let i = 2; fs.existsSync(candidate); i++) candidate = path.join(dir, `${stem} (${i})${ext}`)
  return candidate
}

/**
 * Mueve un archivo terminado a la carpeta de la lista (sin pisar nada; a otro disco copia, compara el contenido y recién ahí saca el original: core/safefs.ts), con su nombre o con `nombre`
 * (el de la lista: nombres.ts). Devuelve dónde quedó.
 */
export function entregar(archivo: string, carpeta: string, nombre?: string | null): string {
  fs.mkdirSync(carpeta, { recursive: true })
  const destino = nombreLibre(carpeta, nombre || path.basename(archivo))
  moverSeguro(archivo, destino)
  return destino
}

// el índice de la lista (qué se bajó y dónde quedó) va en su archivo; se sigue pidiendo por acá
export { anotarBajados, anotarEnLista, corregirIndice, yaEntregados } from './indice-anotar'

/** La subcarpeta de la lista donde quedan las copias truchas (calidad falsa): no se borran. La Bandeja de PAILA no la mira. */
export const DESCARTADOS = 'descartados'

type Tema = { state: string; path: string | null; archivo?: string | null; sinPasar?: boolean; detail?: string | null; percent?: number | null }

/** Para comparar nombres de archivo: minúsculas y sin lo que Windows no deja poner en un nombre. */
const nombreDe = (f: string) => (f.split(/[\\/]/).pop() ?? '').toLowerCase().replace(/[<>:"|?*]/g, '').replace(/\s+/g, ' ').trim()

/**
 * sockseek 4.0 no dice dónde dejó lo bajado (su track_state no trae downloadPath): se busca en la carpeta de trabajo por el
 * nombre que tenía en Soulseek (`archivo`, del aviso download_start). Si hay varios, el más nuevo. null: todavía no está.
 */
export function ubicar(trabajo: string, archivo: string): string | null {
  const nombre = nombreDe(archivo)
  if (!nombre) return null
  let mejor: { f: string; t: number } | null = null
  const recorrer = (dir: string) => {
    let es: fs.Dirent[]
    try { es = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of es) {
      const f = path.join(dir, e.name)
      if (e.isDirectory()) recorrer(f)
      else if (nombreDe(e.name) === nombre) { const t = fs.statSync(f).mtimeMs; if (!mejor || t > mejor.t) mejor = { f, t } }
    }
  }
  recorrer(trabajo)
  return (mejor as { f: string } | null)?.f ?? null
}

/**
 * Durante una corrida: cada tema bajado que todavía está en la carpeta de trabajo pasa a la carpeta de la lista (se llama
 * en cada aviso de sockseek; si el archivo está ocupado, se reintenta en el próximo). Al terminar, `cerrar` corrige el índice.
 * `listo`: si está, solo pasa lo que ya revisó la calidad real (calidad.ts); lo trucho lo aparta `apartar`. También pasa lo
 * que sockseek da por "ya estaba" y quedó en la carpeta de trabajo (de una vez que NAPIA se cerró antes de moverlo).
 * Lo que no se pudo pasar lleva `sinPasar` hasta que pasa (hasta el 25/12 figuraba como llegado sin estar en la carpeta: E211); si al
 * cerrar sigue así, termina como «no se pudo», con el porqué. El archivo queda en la carpeta de trabajo (qué hace sockseek con él la
 * próxima vez que se baje la lista no está medido: si lo da por «ya estaba», pasa).
 * Pasar es de la carpeta de trabajo a la de la lista, y lo intentan dos: quien revisó el tema (control.ts, con unos reintentos cortos) y
 * cada aviso de sockseek (`repartir`). Lo que ya no está en la carpeta de trabajo ya pasó: el que llega segundo no lo mueve de nuevo
 * (hasta el 25/12 lo movía sobre sí mismo: quedaba «Tema (2).mp3» y el índice apuntando a un archivo que no existía; E211).
 */
export class Reparto {
  readonly movidos = new Map<string, string>()
  /** El nombre con el que va cada uno que todavía no se pudo pasar (para el intento siguiente). */
  private readonly nombres = new WeakMap<Tema, string>()
  constructor(private readonly trabajo: string, readonly carpeta: string, private readonly listo?: (t: Tema) => boolean) {}

  /** Está terminado y todavía en la carpeta de trabajo. */
  enTrabajo(t: Tema): boolean {
    if (t.state === 'bajado' && !t.path && t.archivo) t.path = ubicar(this.trabajo, t.archivo) // sockseek 4.0
    return (t.state === 'bajado' || t.state === 'yaEstaba') && !!t.path && dentro(t.path, this.trabajo) && fs.existsSync(t.path)
  }

  repartir(tracks: Tema[]) {
    for (const t of tracks) if (this.enTrabajo(t) && (!this.listo || this.listo(t))) this.pasar(t)
  }

  /** Pasa un tema a la carpeta de la lista (con `nombre`, se llama así). false si está ocupado (se reintenta después). */
  pasar(t: Tema, nombre?: string | null): boolean {
    if (!t.path) return false
    if (!dentro(t.path, this.trabajo)) { delete t.sinPasar; return true } // ya pasó: lo hizo el otro camino
    const con = nombre ?? this.nombres.get(t)
    try { const nuevo = entregar(t.path, this.carpeta, con); this.movidos.set(t.path, nuevo); t.path = nuevo; delete t.sinPasar; return true } catch {
      if (con) this.nombres.set(t, con)
      t.sinPasar = true
      return false
    }
  }

  /** Aparta una copia trucha a <lista>/descartados. `antes`: a dónde va, para anotarlo antes de moverla (apartadas.ts). */
  apartar(t: Tema, antes?: (destino: string) => void): boolean {
    if (!t.path) return false
    const dir = path.join(this.carpeta, DESCARTADOS), destino = nombreLibre(dir, path.basename(t.path))
    antes?.(destino)
    try { fs.mkdirSync(dir, { recursive: true }); moverSeguro(t.path, destino); t.path = destino; return true } catch { return false }
  }

  /** Lo último y el índice con las rutas nuevas (así la próxima vez sockseek saltea lo que ya bajó). */
  cerrar(tracks: { state: string; path: string | null }[], indice: string): number {
    this.repartir(tracks)
    for (const t of tracks as Tema[]) if (t.sinPasar) { delete t.sinPasar; Object.assign(t, { state: 'fallo', percent: null, detail: t.path && fs.existsSync(t.path) ? T.noPaso : T.yaNoEsta }) }
    return corregirIndice(indice, this.movidos)
  }
}

/**
 * Borra los pedazos a medio bajar (.incomplete) que quedaron en esas carpetas de trabajo: los de una fuente muy lenta que se
 * cortó (lentitud.ts) o de un usuario que se fue a la mitad. Solo cuando la lista terminó sola: si la cortaste, quedan para
 * retomarse la próxima vez. Son datos de NAPIA, nunca música. Devuelve cuántos borró.
 */
export function limpiarAMedias(carpetas: string[]): number {
  let n = 0
  for (const f of carpetas.flatMap(incompleteFiles)) { try { fs.rmSync(f); n++ } catch { /* tomado: queda para la próxima */ } }
  return n
}

export type { Disco }

/** Qué dice Windows del tipo de disco ("USB", "Removable"…). */
export function esExterno(busType: string, driveType: string): boolean | null {
  if (!busType && !driveType) return null
  return /usb|1394|sd|mmc/i.test(busType) || /removable/i.test(driveType)
}

/** La carpeta existente más cercana (para medir el espacio de una que todavía no se creó). */
function existente(p: string): string {
  let d = path.resolve(p)
  while (!fs.existsSync(d) && path.dirname(d) !== d) d = path.dirname(d)
  return d
}

const cache = new Map<string, { etiqueta: string | null; externo: boolean | null }>()

/** El disco de una carpeta: espacio libre (statfs) y su nombre; en Windows, también si es externo (Get-Disk, sin administrador). */
export function infoDisco(carpeta: string): Disco {
  const abs = path.resolve(carpeta)
  const red = abs.startsWith('\\\\')
  const raiz = red ? abs.split('\\').slice(0, 4).join('\\') : mountOf(abs) // en Mac, "/Volumes/SSD" (no "/")
  let libre: number | null = null, total: number | null = null
  try { const s = fs.statfsSync(existente(abs)); libre = s.bavail * s.bsize; total = s.blocks * s.bsize } catch { /* sin acceso */ }
  const letra = /^([a-z]):/i.exec(raiz)?.[1]?.toUpperCase()
  if (letra && process.platform === 'win32' && !cache.has(letra)) {
    const ps = `$v = Get-Volume -DriveLetter ${letra} -ErrorAction SilentlyContinue; $d = Get-Partition -DriveLetter ${letra} -ErrorAction SilentlyContinue | Get-Disk -ErrorAction SilentlyContinue; "$($d.BusType)|$($v.DriveType)|$($v.FileSystemLabel)"`
    const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', windowsHide: true, timeout: 15_000 })
    const [bus = '', tipo = '', etiqueta = ''] = (r.stdout ?? '').trim().split('|')
    cache.set(letra, { etiqueta: etiqueta.trim() || null, externo: esExterno(bus.trim(), tipo.trim()) })
  }
  const c = letra ? cache.get(letra) : undefined
  const etiqueta = process.platform === 'darwin' ? nombreDelVolumen(raiz) || null : c?.etiqueta ?? null
  return { raiz, etiqueta, libre, total, externo: red ? null : c?.externo ?? null, red }
}

/**
 * Lo mismo sin trabar: la etiqueta y si es externo se le preguntan a Windows por detrás (PowerShell tarda ~2 s la primera vez, y en
 * PAILA eso dejaba la ventana clavada al abrir el Inicio). Después va de la memoria, como `infoDisco`.
 */
export async function infoDiscoLuego(carpeta: string): Promise<Disco> {
  const letra = /^([a-z]):/i.exec(path.parse(path.resolve(carpeta)).root)?.[1]?.toUpperCase()
  if (letra && process.platform === 'win32' && !cache.has(letra)) {
    // dos pedidos a la vez del mismo disco (NAPIA al abrir: por detrás y la pantalla) esperan la misma respuesta
    let p = preguntando.get(letra)
    if (!p) {
      const ps = `$v = Get-Volume -DriveLetter ${letra} -ErrorAction SilentlyContinue; $d = Get-Partition -DriveLetter ${letra} -ErrorAction SilentlyContinue | Get-Disk -ErrorAction SilentlyContinue; "$($d.BusType)|$($v.DriveType)|$($v.FileSystemLabel)"`
      p = new Promise<void>((r) => execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', windowsHide: true, timeout: 15_000 }, (_e, o) => {
        const [bus = '', tipo = '', etiqueta = ''] = String(o ?? '').trim().split('|')
        cache.set(letra, { etiqueta: etiqueta.trim() || null, externo: esExterno(bus.trim(), tipo.trim()) })
        r()
      })).finally(() => preguntando.delete(letra))
      preguntando.set(letra, p)
    }
    await p
  }
  return infoDisco(carpeta)
}
const preguntando = new Map<string, Promise<void>>()

/** ¿Se le está preguntando a Windows por el disco de esa carpeta (`infoDiscoLuego`)? Mientras, `infoDisco` lo preguntaría otra vez, parado. */
export function discoPreguntando(carpeta: string): boolean {
  const letra = /^([a-z]):/i.exec(path.parse(path.resolve(carpeta)).root)?.[1]?.toUpperCase()
  return !!letra && preguntando.has(letra)
}
