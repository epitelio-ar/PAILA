// El control de antes de reemplazar un WAV o un AIFF (27/12): recorre los bloques del archivo de antes y del nuevo y exige que todo lo que no
// es un dato cambiado esté byte a byte y en el mismo orden, y que la estructura cierre. La huella del sonido no ve los demás bloques: por eso
// un AIFF podía perder 8 bytes al lado del ID3 sin que nadie avisara. No usa nada de core/bloques-tags.ts, a propósito: si lo que escribe se
// equivoca, esto no se equivoca igual. Adentro del ID3 mira core/id3-control.ts. Lo usa core/changes-write.ts. Tests: tests/bloques.test.ts.
import fs from 'node:fs'
import { textos } from '@paila/shared/idioma'
import { cuadroCambiado, T as T3 } from './id3-control'
import { datosDe, mismosBytes, partesDe, type Bloque, type Partes } from './bloques'

const T = textos({
  noCierra: { es: 'El archivo nuevo no quedó bien armado por dentro. No se tocó.', en: "The new file wasn't put together right inside. It was not touched." },
})

/** Dónde puede ir cada dato: solo ahí se acepta un cambio cuando ese dato se escribe. */
const LUGARES: Record<string, string[]> = {
  title: ['INAM', 'NAME'], artist: ['IART', 'ISTR', 'AUTH'], album: ['IPRD', 'DIRC'], track: ['ITRK', 'IPRT'], year: ['ICRD'], genre: ['IGNR'], comment: ['ICMT', 'ANNO'],
}
const esId3 = (b: Bloque) => /^(?:id3 |ID3 |ID32)$/.test(b.id)

/** Lo que no tenía que cambiar, en orden: bloques enteros del archivo y, de una lista INFO, cada renglón de los que no se escribieron. */
type Fijo = { id: string; desde: number; largo: number; promete?: number }
function fijos(fd: number, p: Partes, tocados: ReadonlySet<string>): Fijo[] {
  const out: Fijo[] = []
  for (const b of p.bloques) {
    if (esId3(b) && b.largo > 10) continue // cuadro por cuadro, más abajo
    if (tocados.has(b.id)) continue
    if (b.id === 'IDVX' && !p.aiff && (tocados.has('INAM') || tocados.has('IART'))) continue
    const d = b.id === 'LIST' && !p.aiff ? datosDe(fd, b) : null
    if (d?.toString('latin1', 0, 4) !== 'INFO') { out.push({ id: b.id, desde: b.desde + 8, largo: b.largo, promete: b.promete }); continue }
    for (let k = 4; k < d.length;) {
      const id = d.toString('latin1', k, k + 4), largo = k + 8 <= d.length ? d.readUInt32LE(k + 4) : Infinity
      if (k + 8 + largo > d.length || !/^[\x20-\x7e]{4}$/.test(id)) { out.push({ id: 'INFO', desde: b.desde + 8 + k, largo: d.length - k }); break }
      if (!tocados.has(id)) out.push({ id: `INFO ${id}`, desde: b.desde + 16 + k, largo })
      k += 8 + largo + (largo & 1)
    }
  }
  const fin = p.bloques.at(-1)?.fin ?? 12
  if (fin < p.size) out.push({ id: 'final', desde: fin, largo: p.size - fin })
  return out
}

/** Falla si el archivo nuevo no cierra o si le cambió algo que no es uno de esos datos. Si no son un WAV o un AIFF, no dice nada. */
export async function controlarBloques(antes: string, nuevo: string, campos: readonly string[]): Promise<void> {
  const x = fs.openSync(antes, 'r')
  let y: number | null = null
  try {
    y = fs.openSync(nuevo, 'r')
    const a = partesDe(x), b = partesDe(y)
    if (!a && !b) return
    // uno sin cerrar sigue sin cerrar: el sonido promete lo mismo, y el encabezado dice lo que decía, corrido o no
    const bien = !a || !b || a.aiff !== b.aiff ? false : a.cierra === 'no' ? b.dice === a.dice || b.dice === a.dice + b.size - a.size
      : b.cierra !== 'no' && (b.cierra === 'cola') === (a.cierra === 'cola') && b.dice === b.bloques.at(-1)?.fin
    if (!a || !b || !bien) throw new Error(T.noCierra)
    const tocados = new Set(campos.flatMap((c) => LUGARES[c] ?? [])), fa = fijos(x, a, tocados), fb = fijos(y, b, tocados)
    for (const [i, f] of fa.entries()) if (f.id !== fb[i]?.id || f.largo !== fb[i].largo || f.promete !== fb[i].promete || !await mismosBytes(x, f.desde, y, fb[i].desde, f.largo)) throw new Error(T3.distinto(f.id.trim()))
    if (fb.length > fa.length) throw new Error(T3.distinto(fb[fa.length].id.trim()))
    const id3 = (fd: number, p: Partes) => p.bloques.filter((q) => esId3(q) && q.largo > 10).map((q) => datosDe(fd, q))
    const cual = cuadroCambiado(id3(x, a), id3(y, b), campos)
    if (cual) throw new Error(T3.distinto(`ID3 ${cual}`))
  } finally { fs.closeSync(x); if (y != null) fs.closeSync(y) }
}
