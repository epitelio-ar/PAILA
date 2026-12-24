// La carpeta entera de un disco que empezó a llegar y dejó de avanzar (E203 paso 3, 23/12): NAPIA no la espera para siempre y se queda con
// los temas que ya habían llegado enteros. Antes, una vez que llegaba el primer byte nadie miraba el reloj (un disco estuvo 11 minutos
// sin traer nada). Lo usa disco-correr.ts:
// - `VigiaQuieta`: cuánto hace que no llega ni un byte. Cuenta por pasos y no por la hora: si la compu se duerme, no la corta al despertar.
// - `LoEntero`: dónde quedaron los archivos enteros. Cuando un disco no se completa (lo cortan, o a sockseek se le cayó un archivo y lo
//   dejó), sockseek saca lo que ya había bajado entero de la carpeta de trabajo y lo pasa a <trabajo>/failed/<lista> (su
//   --incomplete-album-action, de fábrica «move»): NAPIA no miraba ahí y decía que no había llegado nada (visto el 23/12 en la PC de
//   El autor: 16 temas enteros de cuatro discos). Solo toma los de este intento; lo demás de esa carpeta queda como estaba.
//   Y si los aparta mientras NAPIA ya los está revisando, los sigue hasta donde quedaron (`con`): un tema que cambió de lugar no tira abajo el disco.
// Tests: tests/napia-carpeta-quieta.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import { AUDIO_EXT } from '../files'
import { archivosDeCarpeta } from './disco-avance'
import type { TrackProgress } from '@paila/shared/napia'

/**
 * Cuánto se espera sin que llegue nada, una vez que empezó. Lo medido: en las dos carpetas completas del 23/12 nunca pasaron más de 5 s
 * entre un archivo y el siguiente, y sockseek ya deja solo el archivo que pasa 30 s sin moverse y prueba otra carpeta. Tres minutos dan
 * lugar a eso y a esperar turno con otra persona; es más que los 2 de ESPERA_CARPETA_MS porque cortar acá mezcla ediciones.
 */
export const CARPETA_QUIETA_MS = 180_000

export class VigiaQuieta {
  private quieta = 0
  private reloj: ReturnType<typeof setInterval> | null = null
  constructor(private readonly tope: number) {}
  /** Llegó algo: vuelve a contar desde cero. */
  llego() { this.quieta = 0 }
  /** Hace un rato que no llega nada (un tercio de la espera): la pantalla lo dice. */
  get haceRato() { return this.quieta >= this.tope / 3 }
  /** `empezo`: antes del primer byte no cuenta (eso lo mira la otra espera). `alRato`: para avisar; `alTope`: para cortar, una sola vez. */
  mirar(empezo: () => boolean, alRato: () => void, alTope: () => void) {
    const cada = Math.max(10, Math.min(5_000, this.tope / 12))
    this.reloj = setInterval(() => {
      if (!empezo()) return
      const antes = this.haceRato
      this.quieta += cada
      if (this.quieta >= this.tope) { this.soltar(); alTope() } else if (this.haceRato && !antes) alRato()
    }, cada)
  }
  soltar() { if (this.reloj) clearInterval(this.reloj); this.reloj = null }
}

/** Los archivos de audio de una carpeta y sus subcarpetas (lo que está a medio bajar, .incomplete, no es audio). */
export const audios = (dir: string): string[] => {
  try { return (fs.readdirSync(dir, { recursive: true }) as string[]).map((f) => path.join(dir, String(f))).filter((f) => AUDIO_EXT.has(path.extname(f).slice(1).toLowerCase()) && fs.statSync(f).isFile()) } catch { return [] }
}
const base = (f: string) => f.split(/[\\/]/).pop()!.toLowerCase()
const firma = (f: string) => { try { const s = fs.statSync(f); return `${f}|${s.size}|${s.mtimeMs}` } catch { return f } }

export class LoEntero {
  private readonly apartados: string
  private readonly deAntes: Set<string>
  /** Se crea antes de correr sockseek: lo que ya había en <trabajo>/failed es de otro intento. */
  constructor(private readonly carpeta: string) {
    this.apartados = path.join(path.dirname(carpeta), 'failed', path.basename(carpeta))
    this.deAntes = new Set(audios(this.apartados).map(firma))
  }
  /** Cuánto pesaba cada archivo al verlo, y dónde se encontró el que cambió de lugar. */
  private readonly pesos = new Map<string, number>()
  private readonly lugar = new Map<string, string>()
  /** Los archivos que ya son de un tema: el que se busca en lo apartado no puede ser el de otro. */
  anotar(archivos: Iterable<string>) { for (const f of archivos) { this.lugar.set(f, f); try { this.pesos.set(f, fs.statSync(f).size) } catch { /* ya no está: se busca al usarlo */ } } }
  /**
   * Dónde está ahora ese archivo: en su lugar, o el del mismo nombre y el mismo peso que sockseek apartó. Con otro peso es otra copia (la
   * de otra persona, que nadie revisó): no se toma, y ese tema se busca suelto. Si el peso no se llegó a ver, vale el único que haya.
   */
  private donde(f: string): string | null {
    const a = this.lugar.get(f) ?? f
    if (fs.existsSync(a)) return a
    const deOtro = new Set(this.lugar.values()), hay = this.apartado().filter((x) => base(x) === base(f) && !deOtro.has(x))
    const peso = this.pesos.get(f), b = peso == null ? (hay.length === 1 ? hay[0] : undefined) : hay.find((x) => fs.statSync(x).size === peso)
    if (b) this.lugar.set(f, b)
    return b ?? null
  }
  /**
   * Hace algo con un archivo, esté donde esté: si sockseek lo mueve en el medio, lo busca y lo hace de nuevo. null: no está en ningún
   * lado (ese tema se busca suelto). Un error con el archivo en su lugar es otra cosa y sale. `seVa`: hacerlo ya lo saca de ahí.
   */
  async con<T>(f: string, hacer: (archivo: string) => T | Promise<T>, seVa = false): Promise<{ r: T } | null> {
    for (let i = 0; i < 6; i++) {
      if (i) await new Promise((r) => setTimeout(r, 200))
      const a = this.donde(f)
      if (!a) continue
      try {
        const r = await hacer(a)
        if (seVa) return { r }
        // arreglarle el nombre y los tags le cambia el peso: con ese se lo busca si después lo mueven
        if (fs.existsSync(a)) { this.pesos.set(f, fs.statSync(a).size); return { r } }
      } catch (e) { if (fs.existsSync(a)) throw e }
    }
    return null
  }
  /** Lo que sockseek apartó en este intento, entero. */
  apartado(): string[] { return audios(this.apartados).filter((f) => !this.deAntes.has(firma(f))) }
  /**
   * Después de cortar: lo entero de la carpeta (sin el archivo que quedó a la mitad, por si sockseek no usa .incomplete) y lo apartado.
   * Con la conexión única lo mueve el servidor, que puede terminar un momento después: se espera, como mucho unos segundos, a que estén
   * los que dijo que bajaron.
   */
  async alCortar(tracks: TrackProgress[], pausa = 250): Promise<string[]> {
    const archivos = archivosDeCarpeta(tracks), listos = new Set(archivos.filter((a) => a.estado === 'bajado').map((a) => base(a.nombre)))
    // solo el que ya había empezado: los que esperaban turno pueden llamarse igual que uno entero de la carpeta anterior
    const aMedias = new Set(archivos.filter((a) => (a.t.bytes ?? 0) > 0).map((a) => base(a.nombre)).filter((n) => !listos.has(n)))
    const cuantos = archivos.filter((a) => a.estado === 'bajado').length
    for (let i = 0, antes = ''; ; i++) {
      const hay = [...audios(this.carpeta).filter((f) => !aMedias.has(base(f))), ...this.apartado()], ahora = hay.join('|')
      if ((hay.length >= cuantos && ahora === antes) || i >= 20) return hay
      antes = ahora
      await new Promise((r) => setTimeout(r, pausa))
    }
  }
}

/** Saca lo que sobró de un intento. Un archivo tomado (el servidor recién cortado) no puede tirar abajo lo que ya llegó: queda para la próxima. */
export async function sacar(rutas: string[]) {
  for (const x of rutas) await fs.promises.rm(x, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 }).catch(() => {})
}
