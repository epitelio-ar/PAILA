// Arma un ZIP a mano, siempre igual, para las pruebas de los que tienen contraseña: con cifrado común se puede elegir si una
// contraseña cualquiera pasa el control de un byte (1 de cada 256 veces); con AES, los datos son inventados.
import crypto from 'node:crypto'
import zlib from 'node:zlib'

export interface EnZip {
  nombre: string
  datos: Buffer
  /** 8 = comprimido (de fábrica), 0 = tal cual. */
  metodo?: 0 | 8
  /** Cifrado común. `pasa`: contraseña que no es la suya y que el control de un byte igual da por buena. */
  cifrado?: { falsa: string; pasa: boolean }
  aes?: boolean
  /** El largo se anota después de los datos (los que se arman de corrido). En 64 bits, con `64`. */
  alFinal?: true | 64
}

const CRC = Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1; return n >>> 0 })
const paso = (c: number, b: number) => (CRC[(c ^ b) & 255] ^ (c >>> 8)) >>> 0
/** El cifrado común del formato ZIP: tres números que avanzan con cada byte sin cifrar. */
function llave(clave: string) {
  let a = 0x12345678, b = 0x23456789, c = 0x34567890
  const avanza = (x: number) => { a = paso(a, x); b = (Math.imul((b + (a & 255)) >>> 0, 134775813) + 1) >>> 0; c = paso(c, b >>> 24) }
  for (const x of Buffer.from(clave)) avanza(x)
  return { avanza, byte: () => { const t = (c | 2) & 0xffff; return (Math.imul(t, t ^ 1) >>> 8) & 255 } }
}
const cifrar = (clave: string, d: Buffer) => { const k = llave(clave); return Buffer.from(d.map((x) => { const y = x ^ k.byte(); k.avanza(x); return y })) }
/** ¿Esa contraseña pasa el control? Es lo único que mira un programa antes de creerla. */
const pasaElControl = (clave: string, cabeza: Buffer, control: number) => { const k = llave(clave); let u = -1; for (const x of cabeza) { u = x ^ k.byte(); k.avanza(u) } return u === control }

export function armarZip(archivos: EnZip[]): Buffer {
  const cuerpo: Buffer[] = [], indice: Buffer[] = []
  let en = 0
  for (const f of archivos) {
    const metodo = f.metodo ?? 8, crc = zlib.crc32(f.datos) >>> 0, nombre = Buffer.from(f.nombre)
    let datos: Buffer = metodo === 8 ? zlib.deflateRawSync(f.datos) : f.datos, extra: Buffer = Buffer.alloc(0)
    const control = f.alFinal ? 0 : crc >>> 24 // el byte que se controla: del CRC o, si el largo va después de los datos, de la hora (acá, las 0)
    if (f.cifrado) for (let i = 0; ; i++) {
      const doce = Buffer.concat([crypto.createHash('sha256').update(`${f.nombre} ${i}`).digest().subarray(0, 11), Buffer.from([control])])
      if (pasaElControl(f.cifrado.falsa, cifrar('la de verdad', doce), control) !== f.cifrado.pasa) continue
      datos = cifrar('la de verdad', Buffer.concat([doce, datos])); break
    }
    if (f.aes) { extra = Buffer.from([1, 0x99, 7, 0, 2, 0, 0x41, 0x45, 3, metodo, 0]); datos = Buffer.concat([crypto.createHash('sha256').update(f.nombre).digest(), datos]) }
    const h = Buffer.alloc(30)
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE((f.cifrado || f.aes ? 1 : 0) | (f.alFinal ? 8 : 0), 6); h.writeUInt16LE(f.aes ? 99 : metodo, 8); h.writeUInt16LE(0x5021, 12)
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(datos.length, 18); h.writeUInt32LE(f.datos.length, 22); h.writeUInt16LE(nombre.length, 26); h.writeUInt16LE(extra.length, 28)
    const c = Buffer.alloc(46)
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 30); c.writeUInt32LE(en, 42)
    let cola: Buffer = Buffer.alloc(0)
    if (f.alFinal) {
      h.fill(0, 14, 26)
      const ancho = f.alFinal === 64 ? 8 : 4
      cola = Buffer.alloc(8 + ancho * 2); cola.writeUInt32LE(0x08074b50, 0); cola.writeUInt32LE(crc, 4)
      if (ancho === 8) { cola.writeBigUInt64LE(BigInt(datos.length), 8); cola.writeBigUInt64LE(BigInt(f.datos.length), 16) } else { cola.writeUInt32LE(datos.length, 8); cola.writeUInt32LE(f.datos.length, 12) }
    }
    cuerpo.push(h, nombre, extra, datos, cola); indice.push(c, nombre, extra)
    en += 30 + nombre.length + extra.length + datos.length + cola.length
  }
  const cd = Buffer.concat(indice), fin = Buffer.alloc(22)
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(archivos.length, 8); fin.writeUInt16LE(archivos.length, 10); fin.writeUInt32LE(cd.length, 12); fin.writeUInt32LE(en, 16)
  return Buffer.concat([...cuerpo, cd, fin])
}
