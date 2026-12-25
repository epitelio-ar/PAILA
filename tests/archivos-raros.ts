// Ayuda de los tests: archivos de los formatos que ffmpeg lee pero no sabe escribir (APE, DSF y DFF), armados a mano. Y los de teléfono y
// voz (AMR, GSM, Speex), que el ffmpeg de Windows escribe y el de Mac solo lee: ahí también van a mano (`hecho`).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

/** Un APE (Monkey's Audio 3.99) estéreo de 44,1 kHz callado: el formato tiene una marca de «este cuadro es silencio», sin nada comprimido. */
export function apeCallado(segundos: number): Buffer {
  const porCuadro = 73728, total = segundos * 44100, cuadros = Math.ceil(total / porCuadro)
  const d = Buffer.alloc(52), h = Buffer.alloc(24), tabla = Buffer.alloc(cuadros * 4)
  const cuadro = Buffer.alloc(16) // CRC con la marca de arriba prendida, y las marcas: 3 = los dos canales callados
  const inicio = d.length + h.length + tabla.length
  d.write('MAC ', 0, 'latin1'); d.writeUInt16LE(3990, 4); d.writeUInt32LE(d.length, 8); d.writeUInt32LE(h.length, 12); d.writeUInt32LE(tabla.length, 16)
  d.writeUInt32LE(cuadros * cuadro.length, 24)
  h.writeUInt16LE(1000, 0); h.writeUInt32LE(porCuadro, 4); h.writeUInt32LE(total - (cuadros - 1) * porCuadro, 8); h.writeUInt32LE(cuadros, 12)
  h.writeUInt16LE(16, 16); h.writeUInt16LE(2, 18); h.writeUInt32LE(44100, 20)
  for (let i = 0; i < cuadros; i++) tabla.writeUInt32LE(inicio + i * cuadro.length, i * 4)
  // ffmpeg lee de a palabras de 32 bits dadas vuelta
  cuadro.writeUInt32LE(0x80000000, 0); cuadro.writeUInt32LE(3, 4)
  return Buffer.concat([d, h, tabla, ...Array<Buffer>(cuadros).fill(cuadro)])
}

const DSD = 2822400
/** Un DSF estéreo (DSD64): 0x69 repetido es silencio. */
export function dsf(segundos: number): Buffer {
  const bloque = 4096, porCanal = Math.ceil((segundos * DSD) / 8 / bloque) * bloque, datos = Buffer.alloc(porCanal * 2, 0x69)
  const a = Buffer.alloc(28), f = Buffer.alloc(52), d = Buffer.alloc(12)
  a.write('DSD ', 0, 'latin1'); a.writeBigUInt64LE(28n, 4); a.writeBigUInt64LE(BigInt(28 + 52 + 12 + datos.length), 12)
  f.write('fmt ', 0, 'latin1'); f.writeBigUInt64LE(52n, 4); f.writeUInt32LE(1, 12); f.writeUInt32LE(0, 16); f.writeUInt32LE(2, 20); f.writeUInt32LE(2, 24)
  f.writeUInt32LE(DSD, 28); f.writeUInt32LE(1, 32); f.writeBigUInt64LE(BigInt(porCanal * 8), 36); f.writeUInt32LE(bloque, 44)
  d.write('data', 0, 'latin1'); d.writeBigUInt64LE(BigInt(12 + datos.length), 4)
  return Buffer.concat([a, f, d, datos])
}

/** Un DFF (DSDIFF) estéreo, sin comprimir. */
export function dff(segundos: number): Buffer {
  const parte = (id: string, x: Buffer) => { const h = Buffer.alloc(12); h.write(id, 0, 'latin1'); h.writeBigUInt64BE(BigInt(x.length), 4); return Buffer.concat([h, x, Buffer.alloc(x.length & 1)]) }
  const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b }
  const prop = Buffer.concat([Buffer.from('SND '), parte('FS  ', u32(DSD)), parte('CHNL', Buffer.concat([Buffer.from([0, 2]), Buffer.from('SLFTSRGT')])),
    parte('CMPR', Buffer.concat([Buffer.from('DSD '), Buffer.from([14]), Buffer.from('not compressed'), Buffer.from([0])]))])
  const cuerpo = Buffer.concat([Buffer.from('DSD '), parte('FVER', Buffer.from([1, 5, 0, 0])), parte('PROP', prop), parte('DSD ', Buffer.alloc(Math.ceil((segundos * DSD) / 8 / 4) * 8, 0x69))])
  return parte('FRM8', cuerpo)
}

/** `n` cuadros iguales, con lo que va adelante. */
const cuadros = (cabeza: Buffer, cuadro: Buffer, n: number) => Buffer.concat([cabeza, ...Array<Buffer>(Math.ceil(n)).fill(cuadro)])
/** Un cuadro de AMR (20 ms): el primer byte dice cuál es y lo demás va en cero. */
const amrDe = (firma: string, primero: number, largo: number, segundos: number) => { const c = Buffer.alloc(largo); c[0] = primero; return cuadros(Buffer.from(firma), c, segundos * 50) }
/** AMR de 8 kHz a 12,2 kbps. */
export const amr = (segundos: number) => amrDe('#!AMR\n', 0x3c, 32, segundos)
/** AMR de 16 kHz a 12,65 kbps. */
const amrAncho = (segundos: number) => amrDe('#!AMR-WB\n', 0x14, 33, segundos)

/** Un WAV con GSM de Microsoft adentro (65 bytes cada 320 muestras de 8 kHz). */
function gsm(segundos: number): Buffer {
  const n = Math.ceil((segundos * 8000) / 320), datos = Buffer.alloc(n * 65), h = Buffer.alloc(60)
  h.write('RIFF', 0, 'latin1'); h.writeUInt32LE(52 + datos.length + (datos.length & 1), 4); h.write('WAVEfmt ', 8, 'latin1'); h.writeUInt32LE(20, 16)
  h.writeUInt16LE(0x31, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(8000, 24); h.writeUInt32LE(1625, 28); h.writeUInt16LE(65, 32); h.writeUInt16LE(0, 34); h.writeUInt16LE(2, 36); h.writeUInt16LE(320, 38)
  h.write('fact', 40, 'latin1'); h.writeUInt32LE(4, 44); h.writeUInt32LE(n * 320, 48); h.write('data', 52, 'latin1'); h.writeUInt32LE(datos.length, 56)
  return Buffer.concat([h, datos, Buffer.alloc(datos.length & 1)])
}

/** Una página de Ogg con un solo paquete (de menos de 255 bytes) y su suma. */
function pagina(paquete: Buffer, numero: number, muestras: number, marca: number): Buffer {
  const h = Buffer.alloc(28)
  h.write('OggS', 0, 'latin1'); h[5] = marca; h.writeBigUInt64LE(BigInt(muestras), 6); h.writeUInt32LE(1, 14); h.writeUInt32LE(numero, 18); h[26] = 1; h[27] = paquete.length
  const p = Buffer.concat([h, paquete])
  let suma = 0
  for (const b of p) { suma = (suma ^ (b << 24)) >>> 0; for (let i = 0; i < 8; i++) suma = ((suma & 0x80000000 ? (suma << 1) ^ 0x04c11db7 : suma << 1)) >>> 0 }
  p.writeUInt32LE(suma, 22)
  return p
}
/** Un Speex callado de 16 kHz (cada paquete dice «nada» en las dos bandas y termina). */
function speex(segundos: number): Buffer {
  const n = Math.ceil(segundos * 50), h = Buffer.alloc(80), notas = Buffer.alloc(8)
  h.write('Speex   1.2', 0, 'latin1')
  ;[1, 80, 16000, 1, 4, 1, -1, 320, 0, 1].forEach((x, i) => h.writeInt32LE(x, 28 + i * 4))
  return Buffer.concat([pagina(h, 0, 0, 2), pagina(notas, 1, 0, 0), ...Array.from({ length: n }, (_, i) => pagina(Buffer.from([0x04, 0x3f]), i + 2, (i + 1) * 320, i === n - 1 ? 4 : 0))])
}

const A_MANO: Record<string, [string, (segundos: number) => Buffer]> = { libopencore_amrnb: ['amr', amr], libvo_amrwbenc: ['amr', amrAncho], libgsm_ms: ['wav', gsm], libspeex: ['ogg', speex] }
const escribe = new Map<string, string>()
/** ¿Este ffmpeg sabe escribir ese sonido? */
export function sabeEscribir(ffmpeg: string, codificador: string): boolean {
  if (!escribe.has(ffmpeg)) escribe.set(ffmpeg, execFileSync(ffmpeg, ['-v', 'error', '-encoders'], { encoding: 'utf8' }))
  return new RegExp(`^ \\S+ ${codificador} `, 'm').test(escribe.get(ffmpeg)!)
}
/** Un archivo en `dir` con ese sonido armado a mano, para los que este ffmpeg no sabe escribir; null si sabe (o si no se armó ninguno: que falle). */
export function hecho(ffmpeg: string, codificador: string, segundos: number, dir: string): string | null {
  const como = A_MANO[codificador]
  if (!como || sabeEscribir(ffmpeg, codificador)) return null
  const f = path.join(dir, `a-mano-${codificador}-${segundos}.${como[0]}`)
  fs.writeFileSync(f, como[1](segundos))
  return f
}
