// Qué se puede buscar en Soulseek (NAPIA, sockseek): lo de «Faltan o suenan mal» que tiene con qué buscarse. Tests: tests/buscable.test.ts.
import type { DatabaseSync } from 'node:sqlite'
import { ArtistSpelling, nameList } from './artists'
/** ¿Se puede buscar en Soulseek? Sin artista y con un título de pista genérico ("Track 01", "AudioTrack 08", "Pista 3") o vacío,
 *  no: nadie lo comparte con ese nombre. Primero hay que arreglarle el nombre (Arreglar nombres o Completar desde internet). */
/**
 * Lo que sin artista no es un tema para buscar: audios de WhatsApp, pistas separadas ("NO_VOCALS_130BPM_…"), tomas propias
 * numeradas ("#1 inicio desolacion"), nombres de grabador o de descarga ("054064116-night-rider", "Encuentro_032745"). Salían en
 * el historial de NAPIA como "nadie lo tiene" (datos reales del 08/12, docs/pruebas/datos-nombres-2026-12-08/).
 */
const NO_ES_UN_TEMA = /whatsapp|^(?:no_)?(?:vocals|instrumental|drums|bass|other)_|_\d{2,3}bpm_|^#\d|^\d{6,}|[_-]\d{5,}$|^(?:ptt|aud|rec|voice|nota de voz)[\s_-]*\d/i
/** Sin artista, una o dos palabras ("Salvaje", "Amor Infiel") traen cualquier tema con ese nombre: hacen falta tres o más. */
const PALABRAS_SIN_ARTISTA = 3

export function sePuedeBuscar(i: { artist: string | null; title: string | null }): boolean {
  const t = (i.title ?? '').trim()
  if ((i.artist ?? '').trim()) return !!t
  return !!t && !/^(audio\s*)?(track|pista|tema|title|t[ií]tulo)?\s*[-_#.]?\s*\d+$/i.test(t) && !NO_ES_UN_TEMA.test(t)
    && t.split(/[\s_]+/).filter((w) => /\p{L}/u.test(w)).length >= PALABRAS_SIN_ARTISTA
}

/**
 * El artista y el título al revés ("Anabel - Los Gardelitos", "Dime - La Nueva Luna"): si el título es un artista que tu
 * biblioteca conoce y el artista no, se buscan dados vuelta. Con el nombre mal, Soulseek no los encuentra nunca (historial
 * real de NAPIA, 08/12). Un título corto que se llama igual que un artista ("Sis") no se da vuelta: es la misma regla de
 * Arreglar nombres (core/tidy-filename.ts).
 */
export function alDerecho<T extends { artist: string | null; title: string | null }>(i: T, spell: ArtistSpelling): T {
  const a = (i.artist ?? '').trim(), t = (i.title ?? '').trim()
  if (!a || !t) return i
  const conocido = (s: string) => nameList(s.replace(/\s*\([^)]*\)?/g, '')).some((n) => spell.known(n))
  if (conocido(a) || /\b(?:feat|ft)\b\.?/i.test(a) || !conocido(t) || t.replace(/[^\p{L}]/gu, '').length <= 3) return i
  return { ...i, artist: t, title: a }
}

/** Los artistas de la biblioteca, para alDerecho: solo los tags (una carpeta "Rock" o "Pendrive" no es un artista). */
export function artistasDe(db: DatabaseSync): ArtistSpelling {
  const spell = new ArtistSpelling()
  for (const f of db.prepare('SELECT artist FROM files WHERE artist IS NOT NULL').all() as { artist: string }[]) spell.addTag(f.artist)
  return spell
}
