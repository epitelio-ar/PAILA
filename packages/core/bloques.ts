// WAV y AIFF por dentro: una fila de bloques (nombre, largo y datos). PAILA los maneja ella misma, sin la librería de tags (27/12): al guardar,
// la librería escribía el artista y el álbum de la lista INFO en claves que nadie lee, le sumaba bloques vacíos a cada WAV, no podía con uno de
// muchos bloques, y en un AIFF borraba 8 bytes de más, que rompían el bloque que seguía al ID3. Acá se cambian los bloques que se piden y
// todos los demás (sonido, cues, bext, los que no se conocen) quedan byte a byte. Lo usa core/bloques-tags.ts. Tests: tests/bloques.test.ts.
import fs from 'node:fs'
import { textos } from '@paila/shared/idioma'

const T = textos({
  grande: { es: 'pasaría los 4 GB que entran en un WAV o un AIFF', en: 'it would go over the 4 GB a WAV or AIFF can hold' },
})

/** `promete`: el largo que dice el del sonido, si no es el que hay. */
export interface Bloque { id: string; desde: number; largo: number; fin: number; promete?: number }
export interface Partes {
  /** AIFF guarda los números al revés que WAV. */
  aiff: boolean
  bloques: Bloque[]
  /**
   * ¿Llegan justo hasta el final? 'cola': después del último hay bytes que no son un bloque (quedan). 'no': el último promete más de lo que
   * hay, o el sonido dice que mide 0 y sigue (una grabación que no se cerró): lo que se agregue va adelante de ese, nunca al final.
   */
  cierra: 'si' | 'cola' | 'no'
  /** El largo que dice el encabezado, contando los 8 bytes de adelante. */
  dice: number
  size: number
}

/** Los formatos hechos de bloques. */
export const DE_BLOQUES = new Set(['wav', 'aif', 'aiff'])

/** Con uno de estos pegado al anterior no hay duda: le falta el relleno. */
const CONOCIDOS = /^(?:data|fmt |fact|LIST|cue |id3 |ID3 |bext|iXML|JUNK|PAD |smpl|inst|plst|acid|strc|_PMX|SSND|COMM|NAME|AUTH|ANNO|MARK|INST|APPL|FVER|COMT|\(c\) )$/

const CH = 4 << 20
/** El largo se anota en 4 bytes: hasta 4 GB. */
const MAXIMO = 0xffffffff
/** Largos que ponen los programas cuando no saben cuánto va a durar (graban en vivo o escriben a un caño). */
export const sinSaber = (n: number) => n === 0 || n >= 0xfffff000 || (n >= 0x7ffff000 && n <= 0x80000100)
const leer = (fd: number, desde: number, largo: number) => { const b = Buffer.alloc(largo), n = fs.readSync(fd, b, 0, largo, desde); return n === largo ? b : b.subarray(0, n) }
export const datosDe = (fd: number, b: Bloque) => leer(fd, b.desde + 8, b.largo)

/** Los bloques de un WAV o un AIFF. null: por dentro no es ninguno de los dos. */
export function partesDe(fd: number): Partes | null {
  const size = fs.fstatSync(fd).size, c = leer(fd, 0, 12), cabeza = c.toString('latin1'), aiff = /^FORM[\s\S]{4}AIF[FC]$/.test(cabeza)
  if (!aiff && !/^RIFF[\s\S]{4}WAVE$/.test(cabeza)) return null
  const bloques: Bloque[] = [], dice = 8 + (aiff ? c.readUInt32BE(4) : c.readUInt32LE(4)), con = (cierra: Partes['cierra']): Partes => ({ aiff, bloques, cierra, dice, size })
  const cab = (en: number) => {
    const h = leer(fd, en, 8)
    if (h.length < 8) return null
    const id = h.toString('latin1', 0, 4), largo = aiff ? h.readUInt32BE(4) : h.readUInt32LE(4)
    return { id, largo, fin: en + 8 + largo, letras: /^[\x20-\x7e]{4}$/.test(id) }
  }
  /** Un bloque sin nombre en el medio (los demás programas lo saltean) y no restos del final: siguiendo los largos se llega a uno con nombre. */
  const enElMedio = (en: number) => {
    for (let k = 0; k < 16; k++) { const x = cab(en); if (!x) return false; if (x.letras) return x.fin <= size || x.id === (aiff ? 'SSND' : 'data'); if (!x.largo || x.fin > size) return false; en = x.fin + (x.largo & 1) }
    return false
  }
  let p = 12
  while (p + 8 <= size) {
    const { id, largo, fin, letras } = cab(p)!
    if (!letras && !enElMedio(p)) return con('cola')
    if (fin > size) { bloques.push({ id, desde: p, largo: size - p - 8, fin: size, promete: largo }); return con('no') }
    if (!largo && id === (aiff ? 'SSND' : 'data') && fin < size) { bloques.push({ id, desde: p, largo: size - fin, fin: size, promete: 0 }); return con('no') }
    // uno impar lleva un byte de relleno, pero hay programas que no lo ponen: el que sigue empieza pegado (y si se lo salteara, se partiría)
    const pegado = cab(fin), corrido = cab(fin + 1)
    const relleno = !(largo & 1) || (pegado?.letras && (CONOCIDOS.test(pegado.id) || !(fin + 1 === size || (corrido?.letras && corrido.fin <= size)))) ? 0 : 1
    bloques.push({ id, desde: p, largo, fin: Math.min(fin + relleno, size) }) // el último, impar, también puede venir sin él
    p = fin + relleno
  }
  return con(p >= size ? 'si' : 'cola')
}

/** Los dos archivos, ¿tienen lo mismo en [a, a + largo) y [b, b + largo)? De a pedazos (un set pesa gigas) y soltando el turno entre uno y otro. */
export async function mismosBytes(x: number, a: number, y: number, b: number, largo: number): Promise<boolean> {
  for (let k = 0; k < largo; k += CH) {
    const n = Math.min(CH, largo - k)
    if (!leer(x, a + k, n).equals(leer(y, b + k, n))) return false
    await new Promise((r) => setImmediate(r))
  }
  return true
}

/** Un bloque armado, con su relleno si es impar. */
export function armar(aiff: boolean, id: string, datos: Buffer): Buffer {
  const h = Buffer.alloc(8)
  h.write(id, 0, 'latin1')
  if (aiff) h.writeUInt32BE(datos.length, 4); else h.writeUInt32LE(datos.length, 4)
  return Buffer.concat([h, datos, Buffer.alloc(datos.length & 1)])
}

/** Un pedazo del archivo nuevo: bytes que ya están en él ([desde, hasta)) o nuevos. En el mismo orden en que estaban. */
export type Pieza = [number, number] | Buffer

/** Corre [desde, hasta) a otro lugar del mismo archivo, sin pisar lo que falta copiar. */
function correr(fd: number, desde: number, hasta: number, a: number) {
  const n = hasta - desde
  for (let k = 0; k < n; k += CH) {
    const largo = Math.min(CH, n - k), at = a > desde ? n - k - largo : k
    fs.writeSync(fd, leer(fd, desde + at, largo), 0, largo, a + at)
  }
}

/**
 * Deja el archivo hecho de esas piezas y anota su largo en el encabezado, sin contar los `cola` bytes del final que no son un bloque. `decia`:
 * el largo que decía uno sin cerrar (se corre lo que creció, y si no lo sabía queda como estaba). Trabaja en el lugar: quien llama le pasa una copia.
 */
export function reescribir(fd: number, aiff: boolean, piezas: readonly Pieza[], cola = 0, decia?: { dice: number; size: number }) {
  let a = 0
  const con = piezas.map((p) => { const r = { p, a }; a += Buffer.isBuffer(p) ? p.length : p[1] - p[0]; return r })
  const dice = !decia ? a - 8 - cola : sinSaber(decia.dice - 8) ? null : decia.dice - 8 + a - decia.size
  if (dice != null && dice > MAXIMO) throw new Error(T.grande)
  const viejas = con.filter((x): x is { p: [number, number]; a: number } => !Buffer.isBuffer(x.p))
  for (const x of viejas.filter((v) => v.a > v.p[0]).reverse()) correr(fd, x.p[0], x.p[1], x.a) // las que van para adelante, de la última a la primera
  for (const x of viejas.filter((v) => v.a < v.p[0])) correr(fd, x.p[0], x.p[1], x.a)
  for (const x of con) if (Buffer.isBuffer(x.p)) fs.writeSync(fd, x.p, 0, x.p.length, x.a)
  fs.ftruncateSync(fd, a)
  if (dice == null) return
  const largo = Buffer.alloc(4)
  if (aiff) largo.writeUInt32BE(dice); else largo.writeUInt32LE(dice)
  fs.writeSync(fd, largo, 0, 4, 4)
}
