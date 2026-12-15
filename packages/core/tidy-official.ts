// Dos pasos del asistente "Arreglar nombres y tags" que vienen de la Fase C:
// - "Tu diccionario de artistas" (regla `diccionario`): las correcciones que hizo el usuario, aplicadas solas;
// - "Nombres oficiales" (regla `oficial`, paso `official`): lo que dicen las fuentes de internet (ya buscado y guardado).
//   Lo seguro se propone; lo dudoso va a "para mirar a mano" con el motivo. Las mayúsculas, como se publicó el tema
//   (core/mayusculas-publicadas.ts).
import { ArtistDict } from './artistdict'
import { artistParts, djMc, isSeparator } from './artists'
import { fold, loose } from './names'
import { mainArtist, officialFindings, type NameRow } from './official-findings'
import { replaceLead } from './official'
import { mayusculasPublicadas, soloMayusculas, type Publicado } from './mayusculas-publicadas'
import type { TidyCtx } from './tidy'
import type { Db } from './db'
import { textos } from '@paila/shared/idioma'

const T = textos({
  oficial: { es: (why: string) => `Nombre oficial: ${why}`, en: (why: string) => `Official name: ${why}` },
  internet: { es: (why: string) => `Internet: ${why}`, en: (why: string) => `Internet: ${why}` },
})

export function applyDictionary(c: TidyCtx) {
  const dict = new ArtistDict(c.db).map()
  if (!dict.size) return
  for (const r of c.rows) {
    if (c.isSet.has(r.id)) continue
    const a = c.val(r.id, 'artist')
    if (!a) continue
    const v = ArtistDict.apply(a, dict)
    if (v !== a) c.setField(r, 'artist', v, 'style', undefined, 'diccionario')
  }
}

/**
 * Lo oficial con las mayúsculas del tema (el autor, 24/10: "COACH es COACH, y Mi Vecinita está bien con mayúscula en cada
 * palabra"). Si solo cambian mayúsculas, no se propone nada (null). Si cambian tildes o se completa un título cortado, la parte
 * que ya estaba conserva sus mayúsculas ("Nunca Sere Policia" → "Nunca Seré Policía"; "Voy A Bailar A La Nave Del Olv" →
 * "Voy A Bailar A La Nave Del Olvido"). Lo que de verdad es distinto (otras palabras, feat., errores) va como viene.
 */
export function keepCase(now: string | null, to: string): string | null {
  if (!now?.trim()) return to
  if (now === to || now.toLowerCase() === to.toLowerCase()) return null
  const plain = (ch: string) => ch.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const a = [...now.normalize('NFC')], b = [...to.normalize('NFC')]
  if (b.length < a.length || a.some((ch, i) => plain(ch) !== plain(b[i]))) return to
  const out = b.map((ch, i) => (i >= a.length ? ch : a[i] !== a[i].toLowerCase() ? ch.toUpperCase() : a[i] !== a[i].toUpperCase() ? ch.toLowerCase() : ch)).join('')
  return out === now ? null : out
}

/**
 * Con el tag vacío, las mayúsculas salen del nombre del archivo si dice lo mismo: MusicBrainz escribe "Casi un g", pero el autor
 * lo subió como "Casi un G" ("YSY A Casi un G.mp3"). Si el nombre no lo dice, va como viene.
 */
export function caseFromFile(file: string, to: string): string {
  const plain = (s: string) => [...s.normalize('NFC')].map((ch) => ch.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()).join('')
  const name = file.replace(/\.[^.]+$/, '').normalize('NFC'), at = plain(name).indexOf(plain(to))
  if (at < 0) return to
  return keepCase([...name].slice(at, at + [...to.normalize('NFC')].length).join(''), to) ?? [...name].slice(at, at + [...to.normalize('NFC')].length).join('')
}

export function applyOfficial(c: TidyCtx) {
  const dict = new ArtistDict(c.db).map()
  const print = c.db.prepare('SELECT chromaprint FROM analysis WHERE file_id = ?')
  const rows: NameRow[] = c.rows.filter((r) => !c.isSet.has(r.id)).map((r) => {
    const artist = c.val(r.id, 'artist'), title = c.val(r.id, 'title')
    const chromaprint = !artist?.trim() || !title?.trim() ? ((print.get(r.id) as { chromaprint: string | null } | undefined)?.chromaprint ?? null) : null
    // hasPrint: la huella de un tema con nombre se lee solo si ninguna fuente lo confirmó (official-findings.ts, official-huella.ts)
    return { id: r.id, artist, title, duration: r.duration, chromaprint, hasPrint: true, file: r.rel.split('/').pop() }
  })
  const byId = new Map(c.rows.map((r) => [r.id, r]))
  const pub = mayusculasPublicadas(c.db, rows)
  const hechos = new Set<string>()
  for (const [id, found] of officialFindings(c.db, rows)) {
    const r = byId.get(id)!
    for (const f of found) {
      const now = c.val(id, f.field)
      const to = conPublicado(f.field, now, oficialPara(f, now, r.rel.slice(r.rel.lastIndexOf('/') + 1), dict), pub.get(id), dict)
      hechos.add(`${id}|${f.field}`)
      if (to == null) continue
      if (f.conf === 'alta') {
        // un nombre que cambia (no solo acentos) se propone con su motivo, para que se vea en "se proponen con un aviso"
        const renamed = f.field === 'artist' && now != null && loose(now) !== loose(to)
        c.setField(r, f.field, to, 'official', renamed ? T.oficial(f.why) : undefined, 'oficial')
      } else c.doubt(r, f.field, to, T.internet(f.why), 'oficial')
    }
  }
  // sin nada oficial que cambiar, igual las mayúsculas como se publicó
  for (const [id, p] of pub) {
    const r = byId.get(id)!
    for (const field of ['title', 'artist'] as const) {
      if (hechos.has(`${id}|${field}`)) continue
      const to = conPublicado(field, c.val(id, field), null, p, dict)
      if (to != null) c.setField(r, field, to, 'official', undefined, 'oficial')
    }
  }
}

const enTuDiccionario = (artist: string, dict: ReadonlyMap<string, string>) => artistParts(artist).some((p) => !isSeparator(p) && dict.has(fold(p.trim())))

/**
 * Lo que se propone para un dato (`to`, lo oficial o null) con las mayúsculas como se publicó: el título como en Deezer; el
 * artista principal, si Deezer y MusicBrainz coinciden y tu diccionario no lo decidió (DJ y MC siempre en mayúsculas). null si al
 * final no cambia nada.
 */
export function conPublicado(field: string, now: string | null, to: string | null, p: Publicado | undefined, dict: ReadonlyMap<string, string>): string | null {
  const base = to ?? now
  let out = to
  if (base && field === 'title' && p?.title && soloMayusculas(base, p.title)) out = p.title
  if (base && field === 'artist' && p?.artist && !enTuDiccionario(base, dict)) {
    // DJ y MC van siempre en mayúsculas, aunque el sello escriba "Mc Caco"
    const lead = mainArtist(base), pub = djMc(p.artist)
    if (soloMayusculas(lead, pub)) out = replaceLead(base, lead, pub)
  }
  return out == null || out === now ? null : out
}

/**
 * Lo que Arreglar nombres haría con un dato encontrado en internet, o null si nada: lo decidió tu diccionario (también "así está
 * bien"), o cambian solo las mayúsculas (`keepCase`). `archivo`: el nombre del archivo, para las mayúsculas de un dato vacío.
 */
export function oficialPara(f: { field: string; to: string }, now: string | null, archivo: string, dict: ReadonlyMap<string, string>): string | null {
  if (f.field === 'artist' && now && enTuDiccionario(now, dict)) return null
  const to = now?.trim() ? keepCase(now, f.to) : caseFromFile(archivo, f.to)
  return to == null || to === now ? null : to
}

/**
 * Cuántos temas tienen un nombre oficial (o las mayúsculas como se publicó) que Arreglar nombres va a mostrar de verdad. Antes se
 * contaba todo lo encontrado: "677 para revisar en Arreglar nombres", casi todo mayúsculas que no se proponen (el autor, 08/12).
 */
export function oficialesParaRevisar(db: Db, rows: NameRow[]): number {
  const dict = new ArtistDict(db).map()
  const porId = new Map(rows.map((r) => [r.id, r]))
  const pub = mayusculasPublicadas(db, rows)
  const ahora = (r: NameRow, field: string) => (field === 'artist' ? r.artist : field === 'title' ? r.title : null)
  const ids = new Set<number>()
  for (const [id, found] of officialFindings(db, rows)) {
    const r = porId.get(id)
    if (r && found.some((f) => conPublicado(f.field, ahora(r, f.field), oficialPara(f, ahora(r, f.field), r.file ?? '', dict), pub.get(id), dict) != null)) ids.add(id)
  }
  for (const [id, p] of pub) {
    const r = porId.get(id)!
    if ((['title', 'artist'] as const).some((f) => conPublicado(f, ahora(r, f), null, p, dict) != null)) ids.add(id)
  }
  return ids.size
}
