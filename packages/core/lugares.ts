// Cómo estaba cada lugar de un WAV o un AIFF antes de escribirle un dato (core/bloques-tags.ts), para deshacer por partes: se saca al aplicar,
// queda en el respaldo de esa escritura (el encabezado de core/ops/delta.ts, sin tocar la base) y de ahí se lee al deshacer. Deshacer entero no
// lo usa: vuelve byte a byte. Y qué vale cuando los lugares no dicen lo mismo y uno lo escribió PAILA (`loDePaila`): la 1.2.0 cambiaba el ID3 y
// dejaba la lista INFO con lo de antes, y al releer el archivo la lista de temas volvía a lo viejo. Lo usan core/changes-write.ts, core/changes-file.ts, core/scan.ts,
// core/changes-suyo.ts y core/deshacer-plan.ts. Tests: tests/bloques-deshacer.test.ts.
import { CAMPOS_BLOQUE, type CampoBloque, type Lugares, type LugaresDeCampo } from './bloques-tags'
import type { Db } from './db'
import { anotarFalla } from './fallas'
import { readDelta } from './ops/delta'
import type { ProbeResult } from './probe'
import type { DeUnTema } from './respaldos-camino'
import { deBloques } from './taglib-abrir'
import { COLUMN, clean, deId3, type TagField } from './tagio'

const esDeBloque = (k: string): k is CampoBloque => (CAMPOS_BLOQUE as readonly string[]).includes(k)

/** Cómo están hoy esos datos en cada lugar. undefined: no es un WAV ni un AIFF, o todo está en el ID3. */
export function lugaresDe(file: string, campos: readonly string[]): Partial<Record<CampoBloque, LugaresDeCampo>> | undefined {
  const b = deBloques(file)
  if (!b?.conOtros && !b?.conVarios) return undefined
  const id3 = deId3(file)
  return Object.fromEntries(campos.filter(esDeBloque).map((c) => [c, b.foto(c, id3[c])]))
}

/** Lo que quedó anotado al aplicar esa tanda en ese tema; 'iguales' si no está (una PAILA anterior, o el respaldo se borró). */
export function lugaresDeTanda(d: DeUnTema | undefined, tanda: number): Lugares {
  for (const p of d?.pasos ?? []) if (p.tanda === tanda && p.esta) try {
    const { header: h } = readDelta(p.delta, p.pos)
    // que sea el de esa escritura: si la carpeta se borró a mano, en el mismo lugar puede haber quedado el de otra tanda
    return h.new.sha1 === p.nueva && h.old.sha1 === p.vieja ? h.lugares ?? 'iguales' : 'iguales'
  } catch { /* dañado: como si faltara */ }
  return 'iguales'
}

/** Lo que dice hoy cada lugar de ese dato, al lado de lo que decía antes ahí. null: con mirar el dato alcanza. */
export function cadaLugar(file: string, campo: string, lugares: Lugares): { hoy: string | null; antes?: string | null }[] | null {
  const b = esDeBloque(campo) ? deBloques(file) : null
  if (!b?.conOtros) return null
  const c = campo as CampoBloque, id3 = deId3(file)[c]
  if (lugares === 'iguales') return b.conId3 && id3 != null ? [{ hoy: id3 }] : null // la PAILA anterior miraba primero el ID3
  const de = lugares[c]
  if (!de) return null
  const antes = new Map(de.otros.map(([k, v]) => [k, b.valorEn(c, Buffer.from(v, 'base64'))]))
  return [...(b.conId3 ? [{ hoy: id3, ...(de.id3 !== undefined ? { antes: de.id3 } : {}) }] : []), ...b.valores(c).map(([k, hoy]) => ({ hoy, ...(antes.has(k) ? { antes: antes.get(k)! } : {}) }))]
}

const partes = (v: string | null) => (v ?? '').split(/\s*[;/]\s*/).map((x) => x.trim()).filter(Boolean).join('|')
const mismo = (c: CampoBloque, a: string | null, b: string | null) => (c === 'track' || c === 'year' ? (parseInt(a ?? '', 10) || 0) === (parseInt(b ?? '', 10) || 0) : (a ?? '').trim() === (b ?? '').trim() || (c === 'artist' && partes(a) === partes(b)))

/** Un dato que escribió PAILA en un solo lugar: el valor, su renglón del diario y lo que decían los otros. */
export interface DePaila { valor: string | null; renglon: number; otro: string | null }
/**
 * Los datos de un WAV o un AIFF donde los lugares no dicen lo mismo y vale lo que puso PAILA: lo dice el diario, está escrito en uno, y los
 * otros quedaron con lo de antes. Si alguno dice otra cosa más, lo cambió alguien después: no se decide por él. Cuando el diario no sabe qué
 * había (la 1.2.0 no veía la lista INFO y anotó «vacío»), alcanza con que la lista de temas siga mostrando lo de PAILA.
 */
export function loDePaila(db: Db, fileId: number, file: string): Partial<Record<CampoBloque, DePaila>> {
  const b = deBloques(file), out: Partial<Record<CampoBloque, DePaila>> = {}
  if (!b?.conId3 || !b.conOtros) return out
  const id3 = deId3(file), fila = db.prepare('SELECT title, artist, album, track, year, genre FROM files WHERE id = ?').get(fileId) as Record<string, string | null> | undefined
  const diario = db.prepare('SELECT id, before, after, undone_at AS undone FROM journal WHERE file_id = ? AND field = ? ORDER BY id DESC')
  for (const c of CAMPOS_BLOQUE) {
    const dicen = [id3[c], ...b.valores(c).map(([, v]) => v)]
    if (dicen.every((v) => mismo(c, v, dicen[0]))) continue
    const rs = diario.all(fileId, c) as { id: number; before: string | null; after: string | null; undone: string | null }[]
    if (!rs.length || rs[0].undone) continue
    const valor = rs[0].after, otros = dicen.filter((v) => !mismo(c, v, valor))
    const noSabe = rs.some((r) => r.before == null) && mismo(c, fila?.[c] ?? null, valor)
    if (otros.length < dicen.length && otros.every((v) => noSabe || rs.some((r) => mismo(c, r.before, v)))) out[c] = { valor, renglon: rs[0].id, otro: otros.find((v) => v != null) ?? null }
  }
  return out
}

/** Lo que leyó ffprobe de un WAV o un AIFF, con lo que vale de verdad: lo que puso PAILA, y las letras que ffprobe no entiende (las de Windows). */
export function corregirLeido<P extends Partial<ProbeResult>>(db: Db, fileId: number | null, file: string, m: P): P {
  try {
    const r: Record<string, unknown> = { ...m }
    if (Object.values(m).some((v) => typeof v === 'string' && v.includes('\ufffd'))) {
      const b = deBloques(file), id3 = b && deId3(file)
      for (const c of CAMPOS_BLOQUE) if (b && id3 && c in COLUMN && String(r[c] ?? '').includes('\ufffd')) r[c] = clean(b.leido(c, id3[c]))
    }
    for (const [c, v] of fileId == null ? [] : Object.entries(loDePaila(db, fileId, file))) if (c in COLUMN) r[c as TagField] = clean(v.valor)
    return r as P
  } catch (e) { anotarFalla('mirar los lugares de un WAV o un AIFF', e); return m }
}
