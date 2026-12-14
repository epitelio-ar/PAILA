// Organizar: una carpeta por artista y por disco aunque los tags lo escriban distinto (votando la forma, con el nombre oficial si
// se conoce) y las colaboraciones chicas en la carpeta del primer artista. Lo usan Organizar (core/organizer.ts) y Llevar
// (core/llevar-carpetas.ts). Importa de organizer.ts solo funciones que se usan al llamar: el ciclo no molesta.
import { VARIOS, folderArtistOf, mainArtist, usable, variosName, type TagRow } from './organizer'
import { collabTargets, duoKey, rankSpellings } from './organizer-names'
import { loose } from './names'

/**
 * Una sola carpeta por artista (y por disco) aunque los tags lo escriban distinto: en Windows "El Bordo" y "el bordo" son la
 * misma carpeta, y "La Mona Jiménez" y "La Mona Jimenez" serían dos. Se usa la forma más común (mejor si no es todo minúscula
 * o todo mayúscula). Cambia en `rows` solo lo que usa la carpeta (`albumArtist`, `album`, `folderArtist`): los tags no se tocan.
 */
export function unificarCarpetas(rows: TagRow[], whole: (name: string) => boolean, official: (name: string) => string | null) {
  const spellings = new Map<string, Map<string, number>>()
  const vote = (k: string, v: string | null) => { if (!v?.trim()) return; const m = spellings.get(k) ?? new Map<string, number>(); m.set(v.trim(), (m.get(v.trim()) ?? 0) + 1); spellings.set(k, m) }
  // el mismo artista que usa la carpeta: un "artista del álbum" que es una página ("WwW.ZonaCumbieros.NeT") no cuenta, y si no
  // "DE LA CALLE" quedaba sin votar con los "De La Calle" (en Windows, la misma carpeta escrita de dos formas)
  const artistKey = (r: TagRow) => `a|${duoKey(folderArtistOf(r))}`
  // en un compilado vota también el artista del tema: si el compilado no está junto, el tema va a la carpeta de su artista
  // ("Ángel & Khriz" del compilado de GTA y "Angel y Khriz" suelto, en una sola carpeta)
  const isVa = (r: TagRow) => !!r.albumArtist && VARIOS.test(r.albumArtist.trim())
  const trackKey = (r: TagRow) => { const a = usable(r).artist; return a ? `a|${duoKey(variosName(mainArtist(a, whole)))}` : null }
  for (const r of rows) {
    vote(artistKey(r), folderArtistOf(r)); vote(`${artistKey(r)}|${loose(r.album ?? '')}`, r.album)
    const k = isVa(r) ? trackKey(r) : null
    if (k) vote(k, variosName(mainArtist(usable(r).artist!, whole)))
  }
  // la carpeta del artista con su nombre oficial (MusicBrainz: "ABBA", "a-ha"); si no está en internet, la forma que más usás
  const officialOf = (k: string) => { for (const v of spellings.get(k)?.keys() ?? []) { const o = official(v); if (o) return o } return null }
  const pick = (k: string, artist = false) => rankSpellings(spellings.get(k), artist ? officialOf(k) : null)
  for (const r of rows) {
    const a = pick(artistKey(r), true), al = r.album ? pick(`${artistKey(r)}|${loose(r.album)}`) : null
    if (a && !isVa(r)) r.albumArtist = a // solo para la carpeta: el nombre del archivo usa el artista del tema
    if (al) r.album = al
    const k = isVa(r) ? trackKey(r) : null, ta = k ? pick(k, true) : null
    if (ta) r.folderArtist = ta
  }
  // una colaboración de uno o dos temas va a la carpeta del primer artista si ese tiene una con más temas (el autor, 24/10), y
  // también la de un tema suelto de un compilado ("Mi Gente" de J. Balvin & Willy William en "Chengue", de "Various": punto 1)
  const perArtist = new Map<string, number>(), nameOf = new Map<string, string>()
  for (const r of rows) if (!isVa(r)) { const f = folderArtistOf(r), k = duoKey(f); perArtist.set(k, (perArtist.get(k) ?? 0) + 1); nameOf.set(k, f) }
  const vaFolder = (r: TagRow) => variosName(mainArtist(r.folderArtist ?? usable(r).artist ?? '', whole)) // como en targetFor
  for (const r of rows) if (isVa(r) && vaFolder(r) && !nameOf.has(duoKey(vaFolder(r)))) nameOf.set(duoKey(vaFolder(r)), vaFolder(r))
  const collab = collabTargets(nameOf.values(), (k) => perArtist.get(k) ?? 0, duoKey, (k) => nameOf.get(k) ?? null)
  for (const r of rows) { const to = collab.get(duoKey(isVa(r) ? vaFolder(r) : folderArtistOf(r))); if (to && isVa(r)) r.folderArtist = to; else if (to) r.albumArtist = to }
}
