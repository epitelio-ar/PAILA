// ¿El archivo tiene todo el sonido que su encabezado promete? Uno bajado a medias se abre y se lee sin un solo error: un WAV que prometía 4:16
// y tenía 9 segundos salía con nota A y confianza alta (27/12). Solo lee encabezados (y en un FLAC, los últimos cuadros), nunca el tema entero.
//  · WAV y AIFF: el largo del bloque del sonido. Uno que dice 0 o el máximo se grabó en vivo y quedó sin cerrar: no es que falte algo.
//  · FLAC: las muestras del encabezado, contra el último cuadro que hay. 0 = el programa no lo sabía.
//  · MP3: los cuadros y los bytes de la cabecera Xing/Info, si la trae, y que además termine en el medio de un cuadro. Un editor que recorta
//    y deja la cabecera vieja termina en un cuadro entero: ese está sano, y ante la duda no se marca.
// Lo usa el análisis (analyze.ts): la nota lo trata como dañado, en PAILA, en la Bandeja y en NAPIA. Los que ya estaban analizados los mira
// core/cortados-viejos.ts. Tests: tests/cortado.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import { DE_BLOQUES, datosDe, partesDe, sinSaber } from '../bloques'
import { mp3Prometido, mp3SeCorta } from './mp3info'

/** Lo que promete el encabezado y lo que hay, en segundos. */
export interface Falta { promete: number; tiene: number }

function deBloques(fd: number): Falta | null {
  const p = partesDe(fd), es = (id: string) => p!.bloques.find((b) => b.id === id)
  if (!p) return null
  const s = es(p.aiff ? 'SSND' : 'data'), f = es(p.aiff ? 'COMM' : 'fmt ')
  if (!s?.promete || !f || sinSaber(s.promete)) return null
  const d = datosDe(fd, f)
  if (d.length < 16) return null
  // bytes por segundo: el WAV lo dice; en el AIFF sale de las muestras (COMM), que son las del archivo entero
  if (!p.aiff) { const x = d.readUInt32LE(8); return x ? { promete: s.promete / x, tiene: s.largo / x } : null }
  const hz = d.length >= 18 ? d.readUInt32BE(10) / 2 ** (31 - ((d.readUInt16BE(8) & 0x7fff) - 16383)) : 0, muestras = d.readUInt32BE(2)
  return hz > 0 && muestras ? { promete: muestras / hz, tiene: (muestras / hz) * (s.largo / s.promete) } : null
}

const CRC8 = Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 0x80 ? ((c << 1) ^ 0x07) & 0xff : c << 1; return c })
const BLOQUE = [0, 192, 576, 1152, 2304, 4608, 0, 0, 256, 512, 1024, 2048, 4096, 8192, 16384, 32768]
/** Dónde termina el cuadro de FLAC que empieza en `i`, en muestras. null: ahí no empieza ninguno (se sabe por su suma de control). */
function finDeCuadro(b: Buffer, i: number, fijo: number): number | null {
  if (b[i] !== 0xff || (b[i + 1] & 0xfe) !== 0xf8 || b[i + 3] & 1 || b[i + 3] >> 4 > 10) return null
  const cual = b[i + 2] >> 4, hz = b[i + 2] & 15
  if (!cual || hz === 15) return null
  let p = i + 4, n = b[p++], sigue = 0
  if (n >= 0xc0) { sigue = Math.clz32(~(n << 24)) - 1; if (sigue > 6) return null; n &= 0x3f >> sigue } else if (n >= 0x80) return null
  for (; sigue; sigue--) { if ((b[p] & 0xc0) !== 0x80) return null; n = n * 64 + (b[p++] & 0x3f) }
  const largo = cual === 6 ? b[p++] + 1 : cual === 7 ? ((b[p++] << 8) | b[p++]) + 1 : BLOQUE[cual]
  p += hz === 12 ? 1 : hz >= 13 ? 2 : 0
  if (p >= b.length) return null
  let c = 0
  for (let k = i; k < p; k++) c = CRC8[c ^ b[k]]
  return c !== b[p] ? null : (b[i + 1] & 1 ? n : n * fijo) + largo // con bloques de largo fijo, el cuadro trae su número; si no, su muestra
}
/** Cuánto del final alcanza para que haya un cuadro entero, aun de alta resolución. */
const COLA = 256 * 1024
function deFlac(fd: number): Falta | null {
  const size = fs.fstatSync(fd).size, b = Buffer.alloc(Math.min(COLA, size)), si = Buffer.alloc(64 * 1024)
  fs.readSync(fd, b, 0, b.length, size - b.length)
  const n = fs.readSync(fd, si, 0, si.length, 0), en = si.subarray(0, n).indexOf('fLaC')
  if (en < 0) return null // una etiqueta larga adelante: no se sabe
  const fijo = si.readUInt16BE(en + 8), hz = (si[en + 18] << 12) | (si[en + 19] << 4) | (si[en + 20] >> 4), muestras = (si[en + 21] & 0x0f) * 2 ** 32 + si.readUInt32BE(en + 22)
  if (!muestras) return null // el programa que lo armó no lo sabía
  let fin = 0
  for (let i = 0; i + 16 < b.length; i++) { const x = finDeCuadro(b, i, fijo); if (x != null && x <= muestras) fin = Math.max(fin, x) }
  return fin && hz ? { promete: muestras / hz, tiene: fin / hz } : null
}

function deMp3(file: string): Falta | null {
  const m = mp3Prometido(file)
  return m && m.bytes > 0 && m.segundos > 0 ? { promete: m.segundos, tiene: m.segundos * Math.min(1, m.hay / m.bytes) } : null
}

/**
 * Lo que le falta a un archivo cortado, o null: está entero, o no se sabe. En WAV, AIFF y FLAC la cuenta es exacta: desde un segundo. En un
 * MP3 la cabecera puede haber quedado de una versión anterior del archivo y la cuenta es aproximada: desde 3 segundos y 2 %.
 */
export function cortado(file: string): Falta | null {
  const ext = path.extname(file).slice(1).toLowerCase()
  if (ext !== 'flac' && ext !== 'mp3' && !DE_BLOQUES.has(ext)) return null
  try {
    const fd = fs.openSync(file, 'r')
    try {
      const f = ext === 'mp3' ? deMp3(file) : ext === 'flac' ? deFlac(fd) : deBloques(fd), falta = f ? f.promete - f.tiene : 0
      return f && falta >= (ext === 'mp3' ? Math.max(3, f.promete * 0.02) : 1) && (ext !== 'mp3' || mp3SeCorta(fd)) ? f : null
    } finally { fs.closeSync(fd) }
  } catch { return null } // no se deja leer: lo dice el análisis
}
