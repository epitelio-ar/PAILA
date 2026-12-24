// Ayuda de los tests: archivos de los formatos que ffmpeg lee pero no sabe escribir (APE, DSF y DFF), armados a mano.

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
