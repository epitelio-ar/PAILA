// NAPIA: lo que se anota en el índice de una lista (el _index.csv de sockseek, en los datos de NAPIA) y cómo se sabe, por él, qué temas ya
// se entregaron. sockseek saltea lo que ahí figura bajado, y la carpeta entera de un disco (disco-correr.ts) no se entrega dos veces.
// - Si otro programa lo tiene tomado se prueba de nuevo, y si sigue así sale el error: tomarlo por «no hay índice» dejaba todo con «(2)».
// - Si un corte de luz lo dejó con ceros, vale lo que se pueda leer. Si perdió la primera línea no se entiende nada: queda aparte
//   (`<lista>.csv.roto-…`) y se empieza de nuevo.
// - Un tema se anota pendiente antes de moverlo y se confirma después (entregas.ts); `confirmarEntregas` resuelve lo que quedó en el medio.
// carpetas.ts lo vuelve a exportar. Tests: tests/napia-entregas.test.ts, napia-carpeta-corte.test.ts y napia-carpetas.test.ts.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { csvRows } from '../listparse'
import { apartarArchivo, escribirArchivo } from '../datos/ajustes'
import { deUnInstante, insistir } from '../insistir'
import { isAudio } from '../files'
import { sacarTemporal } from '../safefs'
import { emparejar } from './disco'

// las "\" se pasan a "/" antes de resolver: en Mac, "\" no separa carpetas y la ruta quedaría como si fuera relativa
const norm = (p: string) => path.resolve(p.replace(/\\/g, '/')).replace(/\\/g, '/').toLowerCase()
const cell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
export const dentro = (f: string, dir: string) => path.resolve(f).toLowerCase().startsWith(path.resolve(dir).toLowerCase() + path.sep)

const COLUMNAS = ['filepath', 'artist', 'album', 'title', 'length', 'tracktype', 'state', 'failurereason']
/** `filas`: sin la cabeza. `danado`: tenía ceros o no se entendía. `aparte`: hay que dejar el de antes aparte al escribir. */
interface Indice { cabeza: string[]; filas: string[][]; col: (n: string) => number; danado: boolean; aparte: boolean }

const armar = (cabeza: string[], filas: string[][], danado = false, aparte = false): Indice => {
  const nombres = cabeza.map((h) => h.trim().toLowerCase())
  return { cabeza, filas, col: (n) => nombres.indexOf(n), danado, aparte }
}
/** null: no hay índice. Si está y no se deja leer, sale el error. */
function leer(indice: string): Indice | null {
  let texto: string
  try { texto = insistir(() => fs.readFileSync(indice, 'utf8')) } catch (e) { if (['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? '')) return null; throw e }
  const ceros = texto.includes('\0'), [cabeza = [], ...filas] = csvRows(texto.replaceAll('\0', ''))
  const i = armar(cabeza, filas, ceros)
  if (['filepath', 'title', 'state'].some((n) => i.col(n) < 0)) return armar(COLUMNAS, [], true, cabeza.length > 0)
  // con ceros, el renglón donde se cortó puede haber quedado por la mitad
  if (ceros) i.filas = filas.filter((r) => r[i.col('title')]?.trim() && /^\d$/.test(r[i.col('state')]?.trim() ?? ''))
  return i
}
function escribir(indice: string, i: Indice) {
  if (i.aparte) apartarArchivo(indice)
  insistir(() => escribirArchivo(indice, [i.cabeza, ...i.filas].map((r) => r.map(cell).join(',')).join('\n') + '\n'))
}

/** Cambia en el índice de sockseek las rutas de lo que NAPIA movió (viejo → nuevo). Devuelve cuántas cambió. */
export function corregirIndice(indice: string, movidos: Map<string, string>): number {
  let i: Indice | null
  try { i = leer(indice) } catch { return 0 }
  if (!i || !movidos.size) return 0
  const fp = i.col('filepath'), porRuta = new Map([...movidos].map(([a, b]) => [norm(a), b]))
  let n = 0
  for (const r of i.filas) {
    const nuevo = r[fp]?.trim() ? porRuta.get(norm(r[fp])) : undefined
    if (nuevo) { r[fp] = nuevo.replace(/\\/g, '/'); n++ }
  }
  if (n) escribir(indice, i)
  return n
}

/**
 * Lo que llegó buscado solo por el título (entrada.ts, `soloTitulo`) o derecho a un archivo ya mirado (mirado.ts) queda en el índice de sockseek
 * sin artista: pedido de nuevo no lo reconocía, y la copia buena se bajaba dos veces (E206, 26/12). Acá se anota como se pidió, siempre por la
 * ruta (`path`): el título solo no dice de quién es (la lista pudo cambiar, y «Intro» de otro artista salía «ya estaba» sin estar). Sin saber
 * la ruta, el renglón no se toca y el tema se baja de nuevo. Devuelve cuántos; si el índice no se deja leer o escribir, ninguno.
 */
export function ponerComoSePidio(indice: string, temas: (Pick<TemaAnotado, 'artist' | 'title' | 'album' | 'duration'> & { path?: string | null })[]): number {
  let i: Indice | null
  try { i = leer(indice) } catch { return 0 }
  if (!i || i.col('artist') < 0) return 0
  const [fp, ar, al, ti, le, st] = ['filepath', 'artist', 'album', 'title', 'length', 'state'].map(i.col), plano = (s?: string) => (s ?? '').trim().toLowerCase()
  const porRuta = new Map(temas.flatMap((t) => (t.path ? [[norm(t.path), t] as const] : [])))
  let n = 0
  for (const r of [...i.filas]) {
    if (plano(r[ar]) || !r[fp]?.trim() || (r[st] !== '1' && r[st] !== '3')) continue
    const t = porRuta.get(norm(r[fp]))
    if (!t?.artist) continue
    const otros = i.filas.filter((x) => x !== r && plano(x[ar]) === plano(t.artist) && plano(x[ti]) === plano(t.title))
    if (otros.some((x) => (x[st] === '1' || x[st] === '3') && x[fp] && fs.existsSync(x[fp]))) continue // ya está anotado, con su archivo
    i.filas = i.filas.filter((x) => !otros.includes(x))
    r[ar] = t.artist; r[ti] = t.title
    if (al >= 0) r[al] = t.album ?? ''
    if (le >= 0) r[le] = t.duration != null ? String(Math.round(t.duration)) : '-1'
    n++
  }
  try { if (n) escribir(indice, i) } catch { return 0 } // tomado o sin permiso: la lista sigue, y a lo sumo algo se baja de nuevo
  return n
}

/**
 * De esos temas, los que el Historial dice en qué archivo quedaron, con esa ruta y si el archivo sigue ahí (uno puede tener varias). La ruta es
 * del último que llegó ahí: `llegaron` va del más nuevo al más viejo, como el Historial.
 */
export function conSuArchivo<T extends { artist: string; title: string }>(temas: T[], llegaron: { artist: string; title: string; path: string | null }[]): (T & { path: string })[] {
  const clave = (t: { artist: string; title: string }) => `${t.artist.trim()}\u0000${t.title.trim()}`.toLowerCase(), suyo = new Map<string, { de: string; path: string }>()
  for (const l of llegaron) if (l.path && !suyo.has(norm(l.path))) suyo.set(norm(l.path), { de: clave(l), path: l.path })
  const rutas = new Map<string, string[]>()
  for (const { de, path: f } of suyo.values()) if (fs.existsSync(f)) rutas.set(de, [...(rutas.get(de) ?? []), f])
  return temas.flatMap((t) => (rutas.get(clave(t)) ?? []).map((f) => ({ ...t, path: f })))
}

/** Saca del índice lo que dice estar en esas rutas y ya no está (lo que se apartó: apartadas.ts): si no, sockseek lo da por «ya estaba». Devuelve cuántos. */
export function olvidarRutas(indice: string, rutas: string[]): number {
  const fuera = new Set(rutas.filter((f) => !fs.existsSync(f)).map(norm)), i = fuera.size ? leer(indice) : null
  if (!i) return 0
  const fp = i.col('filepath'), quedan = i.filas.filter((r) => !r[fp]?.trim() || !fuera.has(norm(r[fp]))), n = i.filas.length - quedan.length
  if (n) { i.filas = quedan; escribir(indice, i) }
  return n
}

/** Dónde está cada tema que el índice da por bajado, si el archivo sigue ahí (por «artista|título» en minúsculas). */
export function enElIndice(indice: string): Map<string, string> {
  const i = leer(indice), out = new Map<string, string>()
  if (!i) return out
  const [fp, ar, ti, st] = ['filepath', 'artist', 'title', 'state'].map(i.col)
  for (const r of i.filas) { const f = r[fp]?.trim(); if (f && (r[st] === '1' || r[st] === '3') && fs.existsSync(f)) out.set(`${(r[ar] ?? '').trim()}|${(r[ti] ?? '').trim()}`.toLowerCase(), f) }
  return out
}

/** Un tema para anotar. `porEntregar`: todavía no está ahí, va a estar: queda pendiente, y no tapa a otro igual que ya se entregó. */
export interface TemaAnotado { artist: string; title: string; album?: string | null; duration?: number | null; path: string; porEntregar?: boolean }

function sumar(i: Indice, temas: TemaAnotado[]) {
  const [fp, ar, al, ti, le, st, fr] = ['filepath', 'artist', 'album', 'title', 'length', 'state', 'failurereason'].map(i.col)
  const k = (artist: string, title: string) => `${artist}\u0000${title}`.toLowerCase()
  for (const t of temas) {
    let r = i.filas.find((x) => k(x[ar] ?? '', x[ti] ?? '') === k(t.artist, t.title))
    if (!r) {
      r = i.cabeza.map(() => '0')
      if (ar >= 0) r[ar] = t.artist
      if (al >= 0) r[al] = t.album ?? ''
      r[ti] = t.title
      if (le >= 0) r[le] = t.duration != null ? String(Math.round(t.duration)) : '-1'
      i.filas.push(r)
    }
    // el lugar es de este: si otro había quedado por entregar ahí mismo, no llegó; y si había llegado, ya no está (el lugar se eligió libre)
    for (const x of i.filas) if (x !== r && (t.porEntregar || x[st] === '0') && x[fp] && norm(x[fp]) === norm(t.path)) x[fp] = ''
    if (t.porEntregar && (r[st] === '1' || r[st] === '3') && r[fp] && fs.existsSync(r[fp])) continue
    r[fp] = t.path.replace(/\\/g, '/'); r[st] = t.porEntregar ? '0' : '1'
    if (fr >= 0) r[fr] = '0'
  }
}

/**
 * Anota como bajados en el índice de sockseek temas que llegaron por otra corrida (la de otra fuente, cuando la de la lista se
 * cortó por una fuente lenta: control.ts): así la próxima vez se saltean. sockseek reconoce cada renglón por artista, álbum,
 * título y duración (la del CSV, en segundos; -1 si no se sabe). Si ya hay uno, lo cambia; si no, lo suma. Devuelve cuántos (0: no hay índice).
 */
export function anotarBajados(indice: string, temas: TemaAnotado[]): number {
  const i = temas.length ? leer(indice) : null
  if (!i) return 0
  sumar(i, temas); escribir(indice, i)
  return temas.length
}

/** Lo mismo con un tema solo, y si la lista todavía no tiene índice (no corrió nunca) lo empieza. Queda anotado, o sale el error. */
export function anotarEnLista(indice: string, tema: TemaAnotado) {
  const i = leer(indice) ?? armar(COLUMNAS, [])
  sumar(i, [tema]); escribir(indice, i)
}

/** Cómo se llama la copia mientras se arma en otro disco: corto y siempre el mismo para ese archivo, así se lo encuentra al retomar. */
export const aMediasDe = (destino: string) => {
  const f = destino.replace(/\\/g, '/'), corte = f.lastIndexOf('/') + 1
  return path.join(f.slice(0, corte), `.${crypto.createHash('sha1').update(f.slice(corte)).digest('hex').slice(0, 12)}.llegando`)
}

/**
 * Antes de seguir una lista (la carpeta entera de un disco, o tema por tema): lo que quedó por entregar y está en su lugar, llegó; lo que
 * no, se olvida y se baja de nuevo. Si ahí está el archivo de otro tema que sí llegó, no es el suyo. Si no está ni la carpeta (un disco
 * desenchufado), no se sabe: queda como estaba. También saca la copia que quedó por la mitad.
 */
export function confirmarEntregas(indice: string) {
  const i = leer(indice)
  if (!i) return
  const fp = i.col('filepath'), st = i.col('state'), fr = i.col('failurereason')
  // los pendientes que anota sockseek son de su carpeta de trabajo (carpetas.ts, rutasTrabajo): esos no
  const trabajo = path.join(path.dirname(path.dirname(indice)), 'trabajo')
  const deOtro = new Set(i.filas.filter((r) => (r[st] === '1' || r[st] === '3') && r[fp]?.trim()).map((r) => norm(r[fp])))
  let cambio = i.danado
  for (const r of i.filas) {
    const f = r[fp]?.trim()
    if (r[st] !== '0' || !f || f === '0' || dentro(f, trabajo)) continue
    if (fs.existsSync(aMediasDe(f))) sacarTemporal(aMediasDe(f), 'retomar una lista de NAPIA')
    if (fs.existsSync(f) && !deOtro.has(norm(f))) { r[st] = '1'; if (fr >= 0) r[fr] = '0' } else if (fs.existsSync(path.dirname(f))) r[fp] = ''
    else continue
    cambio = true
  }
  if (cambio) escribir(indice, i)
}

/** Lo mismo, esperando un rato (2 s) si el índice está tomado. Si sigue tomado sale el error: sin saber qué llegó no se baja nada. */
export async function confirmarConCalma(indice: string) {
  for (let i = 0; ; i++) {
    try { confirmarEntregas(indice); return } catch (e) { if (i === 4 || !deUnInstante(e)) throw e }
    await new Promise((r) => setTimeout(r, 500))
  }
}

/**
 * Cuáles de esos temas (por su número) ya se entregaron en la lista: están anotados como bajados en su índice y el archivo sigue ahí. Es
 * lo que evita que una carpeta entera cortada y retomada deje todo de nuevo con «(2)» (E205, 23/12). El índice tiene un solo renglón por
 * artista y título: si la lista pide dos iguales (la mezcla mono y la estéreo), vale por cuántos hay en la carpeta que
 * sean ese tema (`emparejar`, como al entregarlos), sin los que ya son de otro renglón.
 */
export function yaEntregados(indice: string, temas: { n: number; artist: string; title: string }[], disco?: string): Set<number> {
  const clave = (artist: string, title: string) => `${artist.trim()}|${title.trim()}`.toLowerCase(), rutas = enElIndice(indice), out = new Set<number>()
  for (const [k, ruta] of rutas) {
    const iguales = temas.filter((t) => clave(t.artist, t.title) === k)
    let hay = 1
    if (iguales.length > 1) {
      const deOtros = new Set([...rutas].filter(([o]) => o !== k).map(([, f]) => norm(f).normalize('NFC'))), dir = path.dirname(ruta)
      try {
        // cada uno en su carpeta de mentira: «Taxman.flac» y «Taxman (2).flac» son dos, y sin el «(2)» de `nombreLibre` se llaman igual
        const suyos = fs.readdirSync(dir).filter((f) => isAudio(f) && !deOtros.has(norm(path.join(dir, f)).normalize('NFC'))).map((f, j) => `${j}/${f.replace(/ \(\d+\)(?=\.[^.]+$)/, '')}`)
        hay = Math.max(1, emparejar(iguales, suyos, iguales[0].artist, disco).size)
      } catch { /* uno */ }
    }
    for (const t of iguales.slice(0, hay)) out.add(t.n)
  }
  return out
}
