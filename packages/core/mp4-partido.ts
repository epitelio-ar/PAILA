// ¿Un MP4/M4A viene partido en pedazos («fragmentado»: los de YouTube, DASH y otros servicios)? Se mira en el archivo mismo, por
// su estructura, sin preguntarle a nadie: un MP4 es una fila de cajas (4 bytes de largo y 4 de nombre), y el partido se reconoce
// con certeza porque su índice general (`moov`) trae la caja `mvex` («este archivo sigue en pedazos»), o porque antes de cualquier
// índice ya aparece un pedazo (`moof`) o un índice de pedazos (`sidx`). Solo se leen los encabezados de las cajas de arriba (unos
// pocos saltos, aunque el archivo pese gigas); nada del sonido.
// Para qué: en un archivo partido, ffprobe 6.1 calcula los kbps de la pista con el primer pedazo solo dividido por lo que dura el
// tema entero. Ese dato no es una medida de nada, dé lo que dé: ahí los kbps se cuentan siempre (core/tasa.ts, core/probe.ts).
// Test: tests/mp4-partido.test.ts.
import fs from 'node:fs'

/** Hasta cuántas cajas se miran en cada nivel: un archivo sano tiene un puñado antes de su índice. */
const TOPE = 4096

interface Caja { tipo: string; desde: number; hasta: number }

/** Las cajas que hay entre `desde` y `hasta`, de a una (solo sus encabezados). Corta en la primera que no cierra. */
async function* cajas(fh: fs.promises.FileHandle, desde: number, hasta: number): AsyncGenerator<Caja> {
  const cab = Buffer.alloc(16)
  let pos = desde
  for (let i = 0; i < TOPE && pos + 8 <= hasta; i++) {
    const { bytesRead } = await fh.read(cab, 0, 16, pos)
    if (bytesRead < 8) return
    let largo = cab.readUInt32BE(0), cabeza = 8
    // 1: el largo de verdad viene después, en 8 bytes; 0: llega hasta el final
    if (largo === 1) { if (bytesRead < 16) return; largo = Number(cab.readBigUInt64BE(8)); cabeza = 16 } else if (largo === 0) largo = hasta - pos
    if (largo < cabeza) return
    yield { tipo: cab.toString('latin1', 4, 8), desde: pos + cabeza, hasta: Math.min(hasta, pos + largo) }
    pos += largo
  }
}

/** ¿El archivo es un MP4 partido en pedazos? Si no es un MP4, o no se reconoce, no. Si no se puede abrir, falla con el error de Windows. */
export async function esMp4Partido(file: string): Promise<boolean> {
  const fh = await fs.promises.open(file, 'r')
  try {
    const { size } = await fh.stat()
    for await (const c of cajas(fh, 0, size)) {
      if (c.tipo === 'moof' || c.tipo === 'sidx') return true
      if (c.tipo !== 'moov') continue
      for await (const hija of cajas(fh, c.desde, c.hasta)) if (hija.tipo === 'mvex') return true
      return false
    }
    return false
  } finally { await fh.close() }
}
