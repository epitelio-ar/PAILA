// Para los tests: arma a mano las cajas de un MP4 (4 bytes de largo, 4 de nombre y el contenido), sin ffmpeg. Con eso se inventa
// un M4A común o uno partido en pedazos de unos pocos bytes (tests/mp4-partido.test.ts, tests/tasa-no-se-pudo.test.ts).

/** Una caja con ese nombre y ese contenido. `largo64`: con el largo en 8 bytes (como un `mdat` de más de 4 GB). */
export function caja(tipo: string, contenido: Buffer | Buffer[] = Buffer.alloc(0), largo64 = false): Buffer {
  const c = Array.isArray(contenido) ? Buffer.concat(contenido) : contenido
  const cab = Buffer.alloc(largo64 ? 16 : 8)
  cab.writeUInt32BE(largo64 ? 1 : 8 + c.length, 0)
  cab.write(tipo, 4, 'latin1')
  if (largo64) cab.writeBigUInt64BE(BigInt(16 + c.length), 8)
  return Buffer.concat([cab, c])
}

const ftyp = () => caja('ftyp', Buffer.from('M4A \0\0\0\0isomiso2'))
/** Un M4A común: su índice dice dónde está todo el sonido. */
export const comun = (sonido = 2000) => Buffer.concat([ftyp(), caja('moov', [caja('mvhd', Buffer.alloc(100)), caja('trak', Buffer.alloc(300))]), caja('mdat', Buffer.alloc(sonido, 7))])
/** Uno partido en pedazos: el índice avisa (`mvex`) que el sonido sigue en `moof` + `mdat`, de a uno. */
export const partido = (pedazos = 3) => Buffer.concat([ftyp(), caja('moov', [caja('mvhd', Buffer.alloc(100)), caja('trak', Buffer.alloc(300)), caja('mvex', caja('trex', Buffer.alloc(24)))]),
  ...Array.from({ length: pedazos }, () => Buffer.concat([caja('moof', Buffer.alloc(60)), caja('mdat', Buffer.alloc(700, 7))]))])
