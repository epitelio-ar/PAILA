// NAPIA: el orden de la tanda y la memoria de lo que nadie tenía (el autor, 14/12: «ahora me tengo que fumar como 50 archivos que va a
// buscar mal hasta empezar a descargar»). sockseek busca los temas en el orden de la lista y las búsquedas son pocas por minuto (presupuesto.ts):
// con los difíciles primero, la bajada tardaba en arrancar. Ahora:
// 1. primero los de artista y título limpios, después los que no lo son, y al final lo que no se consiguió en los últimos 14 días
//    (el autor, 15/12: «arrancaba con los que ya había fallado uno tras otro» al mandar mejorar calidad desde PAILA): nadie lo
//    tenía, no se pudo bajar (cola, sin conexión con quien lo tiene) o solo llegó trucho o no mejor que el tuyo;
// 2. esa memoria es por tema (artista y título normalizados), en un archivo de los datos de NAPIA; un tema que después llega, se olvida;
// 3. buscar y bajar ya corren a la vez (una sola corrida de sockseek, continua.ts): los difíciles solo dejan de estorbar al principio.
// Todo recibe el reloj (`ahora`) y el archivo: sin red ni tiempo real. Tests: tests/napia-orden.test.ts.
import path from 'node:path'
import type { ArtistSpelling } from '../artists'
import { archivoCuidado, type Definicion } from '../datos/archivo-cuidado'
import { clasificar } from '../no-se-manda'

/** Cuánto se recuerda que nadie lo tenía (días). */
export const OLVIDAR_DIAS = 14
const DIA = 86_400_000

/** Dónde se guarda, en los datos de NAPIA. */
export const archivoNadie = (userData: string) => path.join(userData, 'nadie-lo-tiene.json')
export type MemoriaNadie = Record<string, number>

const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
export const claveTema = (artist: string, title: string) => `${norm(artist)}|${norm(title)}`

/** Lo de una lista: cuándo no se consiguió cada tema (null: llegó, se olvida). Con el archivo tomado, espera (datos/archivo-cuidado.ts). */
const NADIE: Definicion<MemoriaNadie, { ahora: number; temas: Record<string, number | null> }> = {
  que: 'memoria', vacio: () => ({}), valido: (v) => !!v && typeof v === 'object' && !Array.isArray(v),
  aplicar: (m, { ahora, temas }) => Object.fromEntries(Object.entries({ ...m, ...temas }).filter(([, t]) => typeof t === 'number' && ahora - t < OLVIDAR_DIAS * DIA)) as MemoriaNadie,
}

/** Lo recordado, sin lo que ya pasó de los 14 días. */
export const leerNadie = (file: string, ahora: number): MemoriaNadie => NADIE.aplicar(archivoCuidado(file, NADIE).leer(), { ahora, temas: {} })

/** Lo que llegó pero no sirvió (calidad falsa, no mejor que el tuyo, trucho esperando otra fuente que no llegó): no se consiguió. */
const NO_SIRVIO = new Set(['soloFalsa', 'sinMejor', 'trucho', 'paraEscuchar'])

/** ¿Terminó sin conseguirse? Nadie lo tenía, no se pudo bajar, o lo que llegó no servía. */
export const noSeConsiguio = (t: { state: string; calidad?: { estado?: string } | null }) =>
  t.state === 'noEncontrado' || t.state === 'fallo' || NO_SIRVIO.has(t.calidad?.estado ?? '')

/** Al terminar una lista: lo que no se consiguió se recuerda; lo que llegó bien (o ya estaba) se olvida. Devuelve la memoria nueva. */
export function recordarNadie(file: string, tracks: { artist: string; title: string; state: string; calidad?: { estado?: string } | null }[], ahora: number): MemoriaNadie {
  const temas: Record<string, number | null> = {}
  for (const t of tracks) {
    const k = claveTema(t.artist, t.title)
    if (noSeConsiguio(t)) temas[k] = ahora
    else if (t.state === 'bajado' || t.state === 'yaEstaba') temas[k] = null
  }
  archivoCuidado(file, NADIE).cambiar({ ahora, temas })
  return leerNadie(file, ahora)
}

/** 0: limpio · 1: dudoso (sin artista claro, título raro) · 2 y 3: lo mismo, pero no se consiguió hace poco (van al final). */
export function puesto(t: { artist: string; title: string }, memoria: MemoriaNadie, spell: ArtistSpelling | null = null): number {
  const c = clasificar(t, spell)
  const limpioYDirecto = 'manda' in c && c.manda.artist === t.artist.trim() && c.manda.title === t.title.trim()
  return (memoria[claveTema(t.artist, t.title)] != null ? 2 : 0) + (limpioYDirecto ? 0 : 1)
}

/** El orden de la tanda (estable: dentro de cada grupo, el de la lista). */
export function ordenarTanda<T extends { artist: string; title: string }>(rows: T[], memoria: MemoriaNadie, spell: ArtistSpelling | null = null): T[] {
  return rows.map((r, i) => ({ r, i, p: puesto(r, memoria, spell) })).sort((a, b) => a.p - b.p || a.i - b.i).map((x) => x.r)
}
