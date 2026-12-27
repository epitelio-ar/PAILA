// Ayuda de los tests de WAV y AIFF por dentro (tests/bloques*.test.ts): los arma bloque por bloque, sin ffmpeg, y dice qué tienen.
import fs from 'node:fs'

const CLAVES = { le: true }
export const ck = (id: string, d: Buffer | string, le = CLAVES.le) => {
  const x = typeof d === 'string' ? Buffer.from(d) : d, h = Buffer.alloc(8)
  h.write(id, 0, 'latin1')
  if (le) h.writeUInt32LE(x.length, 4); else h.writeUInt32BE(x.length, 4)
  return Buffer.concat([h, x, Buffer.alloc(x.length & 1)])
}
export const be = (id: string, d: Buffer | string) => ck(id, d, false)
export const forma = (tipo: 'WAVE' | 'AIFF', cs: Buffer[]) => ck(tipo === 'WAVE' ? 'RIFF' : 'FORM', Buffer.concat([Buffer.from(tipo), ...cs]), tipo === 'WAVE')
export const info = (o: Record<string, string | Buffer>) => ck('LIST', Buffer.concat([Buffer.from('INFO'), ...Object.entries(o).map(([k, v]) => ck(k, Buffer.concat([Buffer.from(v as string), Buffer.alloc(1)])))]))
/** Un ID3v2.4 con esos cuadros de texto, en UTF-8. */
export const id3 = (o: Record<string, string>) => {
  const fr = Buffer.concat(Object.entries(o).map(([k, v]) => { const d = Buffer.concat([Buffer.from([3]), Buffer.from(v)]), h = Buffer.alloc(10); h.write(k, 0, 'latin1'); h[7] = d.length; return Buffer.concat([h, d]) }))
  return Buffer.concat([Buffer.from('ID3\x04\0\0', 'latin1'), Buffer.from([0, 0, fr.length >> 7, fr.length & 0x7f]), fr])
}
/** Medio segundo de un tono: 16 bits, un canal, 44.100. */
const onda = (le: boolean) => { const b = Buffer.alloc(44100); for (let i = 0; i < 22050; i++) { const v = Math.round(9000 * Math.sin(i / 16)); if (le) b.writeInt16LE(v, i * 2); else b.writeInt16BE(v, i * 2) } return b }
const f = Buffer.alloc(16); f.writeUInt16LE(1, 0); f.writeUInt16LE(1, 2); f.writeUInt32LE(44100, 4); f.writeUInt32LE(88200, 8); f.writeUInt16LE(2, 12); f.writeUInt16LE(16, 14)
export const fmt = ck('fmt ', f), sonido = onda(true), data = ck('data', sonido)
const c = Buffer.alloc(18); c.writeUInt16BE(1, 0); c.writeUInt32BE(22050, 2); c.writeUInt16BE(16, 6); Buffer.from([0x40, 0x0e, 0xac, 0x44]).copy(c, 8)
export const comm = be('COMM', c), ssnd = be('SSND', Buffer.concat([Buffer.alloc(8), onda(false)]))
const cue = Buffer.alloc(28); cue.writeUInt32LE(1, 0); cue.writeUInt32LE(1, 4); cue.writeUInt32LE(5000, 8); cue.write('data', 12, 'latin1'); cue.writeUInt32LE(5000, 24)
/** Lo que no es de PAILA: los cues, sus nombres, el bext de una radio, y un bloque que nadie conoce, impar. */
export const AJENOS = [ck('cue ', cue), ck('LIST', Buffer.concat([Buffer.from('adtl'), ck('labl', '\x01\0\0\0Entrada\0')])), ck('bext', Buffer.concat([Buffer.from('Radio'), Buffer.alloc(597)])), ck('JUNK', 'dato de otro.'), ck('raro', 'abc')]

/** Los bloques de un archivo: nombre y datos. En una lista INFO, cada renglón suelto («INFO IART»). */
export function bloques(file: string): [string, Buffer][] {
  const b = fs.readFileSync(file), le = b.toString('latin1', 0, 4) === 'RIFF', n = (p: number) => (le ? b.readUInt32LE(p) : b.readUInt32BE(p)), out: [string, Buffer][] = []
  if (n(4) + 8 !== b.length) throw new Error(`el encabezado dice ${n(4) + 8} y mide ${b.length}`)
  for (let p = 12; p < b.length; p += 8 + n(p + 4) + (n(p + 4) & 1)) {
    const id = b.toString('latin1', p, p + 4), d = b.subarray(p + 8, p + 8 + n(p + 4))
    if (d.length !== n(p + 4)) throw new Error(`${id} no entra`)
    if (id !== 'LIST' || d.toString('latin1', 0, 4) !== 'INFO') { out.push([id, d]); continue }
    for (let q = 4; q < d.length; q += 8 + d.readUInt32LE(q + 4) + (d.readUInt32LE(q + 4) & 1)) out.push([`INFO ${d.toString('latin1', q, q + 4)}`, d.subarray(q + 8, q + 8 + d.readUInt32LE(q + 4))])
  }
  return out
}
/** Lo que dice un bloque o un renglón de INFO, como texto. */
export const dice = (file: string, id: string, letras: BufferEncoding = 'utf8') => bloques(file).filter(([k]) => k === id).map(([, d]) => d.toString(letras).replace(/\0+$/, ''))
