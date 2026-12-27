// El control de antes de reemplazar, adentro del ID3 de un MP3, un WAV o un AIFF (27/12): cada cuadro que no se pidió cambiar tiene que estar igual:
// la tapa, las marcas de Serato (GEOB), los comentarios, los de otros programas. Lee los cuadros por su cuenta, sin la librería que los
// escribe: si ella pierde uno, esto lo ve. Lo usan core/changes-write.ts (MP3) y core/bloques-control.ts. Tests: tests/bloques-control.test.ts y
// tests/id3-desincronizado.test.ts.
import fs from 'node:fs'
import { textos } from '@paila/shared/idioma'

export const T = textos({
  distinto: {
    es: (b: string) => `Al guardar cambió algo del archivo que no se había pedido (${b}). No se tocó.`,
    en: (b: string) => `Saving changed something in the file that wasn't asked for (${b}). It was not touched.`,
  },
  noSeEntiende: {
    es: 'Los datos que trae este archivo por dentro (ID3) están dañados, y al guardar se podía perder alguno. No se tocó.',
    en: "The details inside this file (ID3) are damaged, and saving could lose some of them. It was not touched.",
  },
})

/** En qué cuadros va cada dato que se puede pedir. */
const CUADROS: Record<string, RegExp> = {
  title: /^(TIT2|TT2)$/, artist: /^(TPE1|TP1)$/, albumArtist: /^(TPE2|TP2)$/, album: /^(TALB|TAL)$/, track: /^(TRCK|TRK)$/, genre: /^(TCON|TCO)$/,
  year: /^(TDRC|TYER|TDAT|TIME|TYE|TDA|TIM)$/, comment: /^(COMM|COM)$/, cover: /^(APIC|PIC)$/, bpm: /^(TBPM|TBP)$/, key: /^(TKEY|TKE)$/,
}
/** Los que se arman con lo que ya decían los otros lugares cuando no había ID3. */
const DE_OTROS_LUGARES = ['title', 'artist', 'album', 'track', 'year', 'genre', 'comment']

export interface Cuadro { id: string; dice: string }

const juntos = (b: Buffer, i: number) => ((b[i] & 0x7f) << 21) | ((b[i + 1] & 0x7f) << 14) | ((b[i + 2] & 0x7f) << 7) | (b[i + 3] & 0x7f)
/** Saca los ceros que agrega la «desincronización» (después de cada 0xff). */
const sinCeros = (b: Buffer) => { const out = Buffer.alloc(b.length); let n = 0; for (let i = 0; i < b.length; i++) { out[n++] = b[i]; if (b[i] === 0xff && b[i + 1] === 0) i++ } return out.subarray(0, n) }
function enTexto(letras: number, b: Buffer): string {
  if (letras === 0) return b.toString('latin1')
  if (letras === 3) return b.toString('utf8')
  const alReves = letras === 2 || (b[0] === 0xfe && b[1] === 0xff), x = b.subarray(0, b.length & ~1)
  return (alReves ? Buffer.from(x).swap16() : x).toString('utf16le').replace(/[\ufeff\ufffe]/g, '')
}
const sinNulos = (s: string) => s.replace(/\0+$/, '')

/** Lo que dice un cuadro. Los de texto, como texto (la librería puede guardarlos en otro juego de letras); los demás, sus bytes. */
function queDice(id: string, d: Buffer): string {
  if (/^T/.test(id)) return sinNulos(enTexto(d[0], d.subarray(1)))
  if (/^(COMM|USLT|COM|ULT)$/.test(id)) return d.toString('latin1', 1, 4) + sinNulos(enTexto(d[0], d.subarray(4)))
  return d.toString('latin1')
}

/**
 * Los cuadros de un ID3, sin los vacíos (no llevan dato, y la librería no los escribe). Lo que no se entiende corta ahí (ella tampoco lo lee);
 * si además está desincronizado, falla: no hay cómo saber qué se perdería.
 */
export function cuadros(b: Buffer): Cuadro[] {
  if (b.toString('latin1', 0, 3) !== 'ID3') return []
  const junto = leer(b, true)
  if (!(b[5] & 0x80)) return junto.out
  const suelto = b[3] < 4 ? leer(b, false) : junto // hay programas que en la 2.3 desincronizan cuadro por cuadro, contando los ceros en el largo
  if (!junto.cierra && !suelto.cierra) throw new Error(T.noSeEntiende)
  return junto.cierra >= suelto.cierra ? junto.out : suelto.out
}
/** `cierra`: 2, justo hasta los ceros del final; 1, el último dice medir más de lo que queda (vale lo que hay); 0, no se entiende. */
function leer(b: Buffer, junto: boolean): { out: Cuadro[]; cierra: 0 | 1 | 2 } {
  const v = b[3], todo = !!(b[5] & 0x80), chico = v === 2, cabeza = chico ? 6 : 10, out: Cuadro[] = []
  let d = Buffer.concat([b.subarray(10, 10 + juntos(b, 6)), Buffer.alloc(Math.max(0, Math.min(1 << 20, 10 + juntos(b, 6) - b.length)))]), p = 0 // si dice medir más que su bloque, ceros
  if (todo && v < 4 && junto) d = sinCeros(d)
  if (b[5] & 0x40 && d.length > 4) p = v === 3 ? d.readUInt32BE(0) + 4 : v === 4 ? juntos(d, 0) : d.length
  let relleno = d.length; while (relleno > 0 && d[relleno - 1] === 0) relleno--
  const id = (i: number) => d.toString('latin1', i, i + (chico ? 3 : 4)), vale = (i: number) => i >= d.length || d[i] === 0 || /^[A-Z0-9 ]{3,4}$/.test(id(i))
  while (p + cabeza <= d.length && d[p] !== 0 && vale(p)) {
    let largo = chico ? (d[p + 3] << 16) | (d[p + 4] << 8) | d[p + 5] : v === 4 ? juntos(d, p + 4) : d.readUInt32BE(p + 4)
    if (v === 4 && !vale(p + 10 + largo) && vale(p + 10 + d.readUInt32BE(p + 4))) largo = d.readUInt32BE(p + 4) // iTunes lo escribía como en la 2.3
    const falta = p + cabeza + largo > d.length; if (falta) largo = d.length - p - cabeza
    let x = d.subarray(p + cabeza, p + cabeza + largo)
    const marcas = chico ? 0 : d[p + 9]
    if (v === 4 && marcas & 0x01) x = x.subarray(4)
    if (v === 4 ? marcas & 0x02 || todo : todo && !junto) x = sinCeros(x)
    if (x.length) out.push({ id: id(p), dice: queDice(id(p), x) })
    if (falta) return { out, cierra: 1 }
    p += cabeza + largo
  }
  return { out, cierra: p >= relleno ? 2 : 0 }
}

const esDe = (campos: readonly string[]) => (c: Cuadro) => campos.some((k) => CUADROS[k]?.test(c.id)
  || (k === 'replaygain' && (c.id === 'RVA2' || (/^TXX/.test(c.id) && /^replaygain_/i.test(c.dice))))
  || (k === 'serato' && (/^(TBPM|TKEY)$/.test(c.id) || (/^GEOB?$/.test(c.id) && c.dice.slice(0, 80).includes('Serato')))))
/** Un identificador sin dueño: no sirve para nada y la librería no lo puede volver a escribir (core/tagio.ts lo saca). */
const roto = (c: Cuadro) => /^UFID?$/.test(c.id) && (!c.dice || c.dice[0] === '\0')

/** El nombre de un cuadro que cambió, falta o sobra sin que se hubiera pedido; null: está todo igual. */
export function cuadroCambiado(antes: readonly Buffer[], nuevo: readonly Buffer[], campos: readonly string[]): string | null {
  const pedido = esDe(campos), delLugar = esDe(DE_OTROS_LUGARES), llave = (c: Cuadro) => `${c.id}\0${c.dice}`
  const hay = new Map<string, number>()
  for (const c of antes.flatMap(cuadros)) if (!pedido(c) && !roto(c)) hay.set(llave(c), (hay.get(llave(c)) ?? 0) + 1)
  for (const c of nuevo.flatMap(cuadros)) {
    if (pedido(c) || roto(c)) continue
    const n = hay.get(llave(c)) ?? 0
    if (n) { if (n === 1) hay.delete(llave(c)); else hay.set(llave(c), n - 1) } else if (antes.length || !delLugar(c)) return c.id
  }
  return hay.size ? [...hay.keys()][0].split('\0')[0] : null
}

/** El ID3 con el que empieza un archivo; null si no trae. */
export function id3De(file: string): Buffer | null {
  const fd = fs.openSync(file, 'r')
  try {
    const h = Buffer.alloc(10)
    if (fs.readSync(fd, h, 0, 10, 0) < 10 || h.toString('latin1', 0, 3) !== 'ID3') return null
    const b = Buffer.alloc(Math.min(10 + juntos(h, 6), fs.fstatSync(fd).size)); fs.readSync(fd, b, 0, b.length, 0)
    return b
  } finally { fs.closeSync(fd) }
}
/** Un MP3: falla si al ID3 nuevo le cambió algo que no se había pedido. `a`: el de antes (`id3De`); si no traía, no hay nada que perder. */
export function controlarId3(a: Buffer | null, nuevo: string, campos: readonly string[]): void {
  const cual = a && cuadroCambiado([a], [id3De(nuevo) ?? Buffer.alloc(0)], campos)
  if (cual) throw new Error(T.distinto(`ID3 ${cual}`))
}
