// Deshacer no pisa lo que la persona cambió después (el autor, 26/12): antes de volver un dato atrás se mira si el archivo sigue
// teniendo lo que dejó PAILA. Si tiene otra cosa (lo cambió en otro programa, lo renombró a mano), ese dato queda como está y se dice.
// Antes se escribía el de antes encima, sin mirar. El cover.jpg de la carpeta tiene su regla de siempre: vuelve el de antes y el que
// puso la persona va a la papelera de PAILA (core/changes-tapa.ts). Lo usa core/changes-deshacer.ts. Solo lee.
import path from 'node:path'
import type { ChangeField } from './changes'
import type { CoverStore } from './coverstore'
import { readDjTag } from './djtag'
import { sameArtists } from './changes-write'
import type { Lugares } from './bloques-tags'
import { cadaLugar } from './lugares'
import { readSeratoTag } from './seratotag'
import { TAG_FIELDS, clean, exact, readComment, readCover, readReplayGain, readTags } from './tagio'
import { textos } from '@paila/shared/idioma'

/** Un renglón del diario, lo que hace falta para compararlo. */
export interface Renglon { id: number; field: ChangeField; before: string | null; after: string | null }
/** Cómo está hoy: 'paila' = como lo dejó esa tanda; 'antes' = ya está como antes (no hay nada que escribir); 'suyo' = otra cosa. */
export type Hoy = 'paila' | 'antes' | 'suyo'

export const S = textos({
  suyo: {
    es: (campos: string) => `Después cambiaste ${campos}: queda como lo dejaste vos`,
    en: (campos: string) => `You changed ${campos} afterwards: it stays the way you left it`,
  },
})

const numero = (v: string | null) => (v ? parseInt(v, 10) || 0 : 0)
const nfc = (v: string | null) => (v ?? '').normalize('NFC') // el disco de una Mac puede devolver el nombre con los acentos separados

/** ¿Es el mismo valor? Con lo mismo que controla PAILA al guardar (core/changes-write.ts). */
export function igual(field: ChangeField, a: string | null, b: string | null): boolean {
  if (field === 'track' || field === 'year') return numero(a) === numero(b)
  if (field === 'filename') return nfc(a) === nfc(b)
  if (field === 'extension') return nfc(a).toLowerCase() === nfc(b).toLowerCase()
  if (field === 'comment') return clean(a) === clean(b)
  return exact(a) === exact(b) || sameArtists(field, a, b)
}
const cual = (r: Renglon, hoy: string | null): Hoy => (igual(r.field, hoy, r.after) ? 'paila' : igual(r.field, hoy, r.before) ? 'antes' : 'suyo')

function sinBpmNiTono(v: string | null): string | null {
  try { const l = Object.entries(JSON.parse(v ?? '{}') as object).filter(([k]) => k !== 'bpm' && k !== 'key').sort(([x], [y]) => (x < y ? -1 : 1)); return l.length ? JSON.stringify(l) : null } catch { return v }
}
const CAMPOS: ChangeField[] = [...TAG_FIELDS, 'cover', 'replaygain', 'comment', 'serato', 'bpm', 'key']
/**
 * El archivo que se rearmó desde los respaldos, ¿es el de hoy con solo esos renglones vueltos atrás? Los respaldos se encadenan por huella, y
 * dos momentos distintos pueden tener la misma (PAILA escribió de nuevo lo que ya había puesto): el camino se salteaba así un cambio que la
 * persona hizo en el medio, y lo pisaba. null: no se deja leer (un MP3 raro que PAILA arregló al escribirlo).
 */
export function soloVuelve(armado: string, hoy: string, rows: readonly Renglon[], covers: CoverStore): boolean | null {
  const leer = (f: string): Partial<Record<ChangeField, string | null>> => ({ ...readTags(f, { exact: true }), cover: covers.compact(readCover(f)), replaygain: readReplayGain(f), comment: readComment(f), serato: readSeratoTag(f), ...readDjTag(f) })
  let a: ReturnType<typeof leer>, b: ReturnType<typeof leer>
  try { a = leer(armado); b = leer(hoy) } catch { return null }
  const vuelve = new Map(rows.map((r) => [r.field, r.field === 'cover' ? covers.compact(r.before) : r.before]))
  // las marcas de Serato llevan adentro el BPM y el tono, que ya se miran aparte; y si vuelven las marcas, el BPM y el tono son los de ellas
  const valor = (k: ChangeField, v: string | null) => (k === 'serato' ? sinBpmNiTono(v) : v)
  return CAMPOS.every((k) => (vuelve.has('serato') && (k === 'bpm' || k === 'key') && !vuelve.has(k)) || igual(k, valor(k, a[k] ?? null), valor(k, vuelve.has(k) ? vuelve.get(k)! : b[k] ?? null)))
}

/** Un dato de un WAV o un AIFF, mirando cada lugar: con uno que diga otra cosa alcanza para que sea de la persona. */
function cualEnCada(file: string, r: Renglon, lugares: Lugares): Hoy | null {
  const l = cadaLugar(file, r.field, lugares)?.map((x) => cual('antes' in x ? { ...r, before: x.antes! } : r, x.hoy))
  return !l?.length ? null : l.includes('suyo') ? 'suyo' : l.every((x) => x === 'antes') ? 'antes' : 'paila'
}

/** Cómo está hoy cada renglón de un tema (`file`: dónde está hoy; `lugares`: core/lugares.ts). */
export function comoEsta(file: string, rows: readonly Renglon[], covers: CoverStore, lugares: Lugares = 'iguales'): Map<number, Hoy> {
  const hay = new Set(rows.map((r) => r.field)), ext = path.extname(file)
  const hoy: Partial<Record<ChangeField, string | null>> = {
    filename: path.basename(file, ext), extension: ext.slice(1),
    ...(rows.some((r) => r.field !== 'filename' && r.field !== 'extension') ? readTags(file, { exact: true }) : {}),
    ...(hay.has('cover') ? { cover: covers.compact(readCover(file)) } : {}),
    ...(hay.has('replaygain') ? { replaygain: readReplayGain(file) } : {}),
    ...(hay.has('comment') ? { comment: readComment(file) } : {}),
    ...(hay.has('serato') ? { serato: readSeratoTag(file) } : {}),
    ...(hay.has('bpm') || hay.has('key') ? readDjTag(file) : {}),
  }
  const visto = (r: Renglon): Renglon => (r.field === 'cover' ? { ...r, before: covers.compact(r.before), after: covers.compact(r.after) } : r)
  return new Map(rows.map((r) => [r.id, cualEnCada(file, r, lugares) ?? cual(visto(r), hoy[r.field] ?? null)]))
}
