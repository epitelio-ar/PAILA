// Dónde hay música en un disco o una carpeta, mirando SOLO NOMBRES: no abre ningún archivo ni pregunta su tamaño (primera pantalla, D239).
// Lee carpetas de una en una y frena por tiempo o por cantidad: entonces dice «más de». No entra a las carpetas del sistema, de
// programas ni de juegos. De un disco elige qué carpeta proponer; un pendrive con los discos sueltos se propone entero.
// Corre en un hilo aparte por disco (encontrarworker.ts), porque un disco dormido deja parado a quien lo lee.
import fs from 'node:fs'
import path from 'node:path'
import { PRODUCTION } from './collections'
import { isAudio, isSystemDir } from './files'

export interface PedidoMirar {
  ruta: string
  /** true: un disco, hay que elegir la carpeta. false: la carpeta Música, se cuenta entera. */
  disco: boolean
  /** El disco donde está el sistema: no se entra a las carpetas de las personas (la Música de esta va aparte). */
  sistema?: boolean
  /** Carpetas que ya se cuentan por otro lado o ya son de la biblioteca. */
  saltear?: string[]
  /** Cuánto se mira, en ms. */
  tiempo: number
  /** Cuántos temas se cuentan como mucho. */
  tope: number
}

export interface Hallazgo { ruta: string; temas: number; mas: boolean; rekordbox: boolean }

/** Lo que se usa de cada entrada de una carpeta. */
export interface Entrada { name: string; isDirectory(): boolean; isFile(): boolean }
export interface ConQueMirar {
  leer?: (dir: string) => Entrada[]
  ahora?: () => number
  /** Lo encontrado hasta ahora, cada tanto: si el disco deja de contestar, vale lo último. */
  parcial?: (h: Hallazgo[]) => void
}

const NO_ENTRAR = new Set([
  'windows', 'windows.old', 'program files', 'program files (x86)', 'programdata', 'appdata', 'recovery', 'perflogs', 'msocache', 'config.msi',
  'steamapps', 'steamlibrary', 'xboxgames', 'epic games', 'gog games', 'riot games', 'games', 'juegos',
  'pioneer', 'ableton project info', 'library', 'applications',
])
const DE_PERSONAS = new Set(['users', 'documents and settings'])
/** Un nombre que dice «acá hay música»: se mira primero y no se sigue bajando a buscar una carpeta más justa. */
const MUSICAL = /(?<!\p{L})(m[uú]sicas?|music|mp3s?|flacs?|wavs?|temas|tracks|canciones|songs|discos|discograf[ií]as?|[aá]lbum(?:e?s)?|playlists?|napia|itunes|beatport|bandcamp|vinilos?|sets?)(?!\p{L})/iu
/** Menos que esto en un disco no es «tu música»: es un tono o el sonido de un programa. En el del sistema, con tantos programas, más. */
const MINIMO_EN_DISCO = 5, MINIMO_CON_SISTEMA = 50
const HONDO_MAXIMO = 14
const CADA_PARCIAL_MS = 300

interface Nodo { nombre: string; ruta: string; hondo: number; padre: Nodo | null; musical: boolean; esMuestra: boolean; propios: number; temas: number; muestras: number; conAudio: Nodo[] }

const igual = (p: string) => { const r = path.resolve(p); return process.platform === 'win32' ? r.toLowerCase() : r }
const musica = (n: Nodo) => n.temas - n.muestras

/** Mira un disco o una carpeta. Si no se deja leer ni la primera carpeta, tira el error. */
export function mirarLugar(p: PedidoMirar, { leer = (d) => fs.readdirSync(d, { withFileTypes: true }), ahora = Date.now, parcial }: ConQueMirar = {}): Hallazgo[] {
  const saltear = new Set((p.saltear ?? []).map(igual))
  const hasta = ahora() + p.tiempo
  const raiz: Nodo = { nombre: path.basename(p.ruta), ruta: p.ruta, hondo: 0, padre: null, musical: !p.disco, esMuestra: false, propios: 0, temas: 0, muestras: 0, conAudio: [] }
  const primero: Nodo[] = [raiz], despues: Nodo[] = []
  let sigue = 0, corto = false, programas = false, rekordbox = false, ultimo = ahora()
  const resultado = (mas: boolean): Hallazgo[] => (p.disco ? elegir(raiz, !p.sistema && !programas, p.sistema ? MINIMO_CON_SISTEMA : MINIMO_EN_DISCO) : raiz.temas ? [raiz] : [])
    .map((n) => ({ ruta: n.ruta, temas: n.temas, mas, rekordbox: rekordbox && exportada(n) }))

  for (;;) {
    const n = primero.pop() ?? despues[sigue++]
    if (!n) break
    if (musica(raiz) >= p.tope || ahora() >= hasta) { corto = true; break }
    let entradas: Entrada[]
    try { entradas = leer(n.ruta) } catch (e) { if (n === raiz) throw e; continue }
    // una carpeta con .dll adentro es de un programa o de un juego: sus sonidos no son temas
    if (n.hondo > 0 && !n.musical && entradas.some((e) => /\.dll$/i.test(e.name) && e.isFile())) { programas = true; continue }
    let audio = 0
    for (const e of entradas) {
      if (e.isFile()) { if (isAudio(e.name)) audio++; continue }
      if (!e.isDirectory()) continue // un atajo a otra carpeta no se sigue
      const nombre = e.name.toLowerCase()
      if (nombre === 'pioneer' && n === raiz) rekordbox = p.disco
      if (NO_ENTRAR.has(nombre)) { if (n === raiz && nombre !== 'pioneer') programas = true; continue }
      if (isSystemDir(e.name) || nombre.startsWith('$') || nombre.endsWith('.app') || (p.sistema && n === raiz && DE_PERSONAS.has(nombre))) continue
      const ruta = path.join(n.ruta, e.name)
      if (n.hondo >= HONDO_MAXIMO || saltear.has(igual(ruta))) continue
      const musical = n.musical || MUSICAL.test(e.name)
      const hijo: Nodo = { nombre: e.name, ruta, hondo: n.hondo + 1, padre: n, musical, esMuestra: n.esMuestra || PRODUCTION.test(e.name), propios: 0, temas: 0, muestras: 0, conAudio: [] }
      if (musical) primero.push(hijo); else despues.push(hijo)
    }
    if (audio) sumar(n, audio)
    if (parcial && ahora() - ultimo >= CADA_PARCIAL_MS) { ultimo = ahora(); parcial(resultado(true)) }
  }
  return resultado(corto)
}

/** Suma los temas de una carpeta a ella y a todas las de arriba. */
function sumar(n: Nodo, audio: number) {
  n.propios = audio
  for (let x: Nodo | null = n; x; x = x.padre) {
    if (!x.temas && x.padre) x.padre.conAudio.push(x)
    x.temas += audio
    if (n.esMuestra) x.muestras += audio
  }
}

/** Lo que Rekordbox copia a un pendrive va en «Contents», en la raíz. Las otras carpetas de ese disco son de la persona. */
const exportada = (n: Nodo): boolean => (n.hondo > 1 ? exportada(n.padre!) : /^contents$/i.test(n.nombre))

/** De un disco, qué se propone: la carpeta (o hasta tres) donde está la música, o el disco entero si está repartida desde la raíz. */
function elegir(raiz: Nodo, entero: boolean, minimo: number): Nodo[] {
  const total = musica(raiz)
  if (total < minimo) return []
  const carpetas = raiz.conAudio.filter((n) => musica(n) > 0).sort((a, b) => musica(b) - musica(a))
  const repartida = carpetas.length >= 5 && musica(carpetas[0]) < total / 2 && !carpetas.some((n) => MUSICAL.test(n.nombre))
  if (entero && (raiz.propios >= total / 5 || repartida)) return [raiz]
  return carpetas.filter((n) => musica(n) >= Math.max(minimo, total / 20)).slice(0, 3).map(bajar)
}

/** «Backup» que adentro tiene solo «Música»: se propone Música. Frena en un nombre que ya lo dice y antes de llegar a un solo disco. */
function bajar(n: Nodo): Nodo {
  while (!MUSICAL.test(n.nombre) && !n.propios && n.conAudio.length === 1 && n.conAudio[0].conAudio.length) n = n.conAudio[0]
  return n
}
