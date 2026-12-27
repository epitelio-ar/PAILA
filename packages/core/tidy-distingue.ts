// "Arreglar nombres y tags", el último control de la cadena: no se saca lo que distingue a un tema de otro que está con él
// (el autor, 26/12: en un disco con el mismo tema en mono y en estéreo, Ordenar proponía, ya tildado, «Tema (Remastered 1996)» →
// «Tema» al lado de «Tema (Mono)»; esa aclaración era lo único que decía cuál es cuál). No mira qué paso lo sacó ni qué palabra
// es: mira QUÉ SE PIERDE. Las palabras que el nombre de hoy tiene y el propuesto no (sin contar las que quedan en otro dato
// del mismo tema que el vecino no tiene igual: el feat que pasa al artista; un disco llamado «Disco Remastered 1996» que es
// de los dos no dice cuál es cuál). El cambio se frena solo si, hecho, queda al lado de un vecino con el mismo nombre de base
// que dice todo lo que él todavía diría, y a ese vecino no se le saca lo mismo: o no lo tenía (era lo que los distinguía) o
// lo va a conservar. Por eso un disco entero «(Remastered 2009)» se limpia aunque tenga «Intro» e «Intro (Reprise)»: a los
// dos se les saca lo mismo. Si se frena, ESE dato no se toca: el cambio entero queda "para mirar a mano" con el motivo (no se
// arma un nombre a medias pegando pedazos: el 26/12 eso escribía «Mañana ana (Remastered 1996)» con letras rotas; se pierde
// a propósito el arreglo solo de mayúsculas o letras rotas en esos pocos temas). Vecino: de la misma carpeta o del mismo
// disco y, para el título, del mismo artista; los «dejados como están» también. Lo que la persona ya aceptó a mano queda
// como lo dejó. Lo que habían dejado armado las reglas con un criterio anterior se saltea al leer y lo retira quien escribe
// (`retirarLoFrenado`).
// Barato: mira solo las carpetas y los discos de los temas a los que se les cambia el título o el nombre, y las palabras
// solo donde de verdad quedaría otro con el mismo nombre de base.
import type { Db } from './db'
import type { Origen } from './confianza'
import { dropRow } from './changes-meta'
import { fold, loose } from './names'
import { fixMojibake, sinRuido } from './tagactions'
import type { TidyChange, TidyCtx, TidyRow } from './tidy'
import { textos } from '@paila/shared/idioma'

const T = textos({
  distingue: {
    es: (otro: string) => `Está con otra versión del mismo tema, «${otro}»: lo que se le sacaría sirve para saber cuál es cuál`,
    en: (otro: string) => `It sits next to another version of the same track, “${otro}”: what would be removed helps tell which is which`,
  },
})

type Campo = 'title' | 'filename'
/** Los otros datos del tema: lo que queda dicho ahí no se pierde, si ese dato distingue al tema de su vecino. */
const OTROS = ['artist', 'albumArtist', 'album', 'track', 'year'] as const
/** Un cambio que se frenó: el recorte entero que no se propone (`value`). Sirve para retirar lo que ya estaba armado. */
export interface Frenado { id: number; field: Campo; value: string }

const carpeta = (rel: string) => (rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '')
/** Un nombre de archivo sin el n.º de tema, que no es una aclaración: adelante ("01 - Tema", "01-Tema", "1-01. Tema") o en el medio ("Banda - 01 - Tema"). */
const sinNumero = (n: string) => n.replace(/^\d{1,3}(?:[-.]\d{1,3})?\s*[-.)_\s]\s*(?=\S)/, '').replace(/\s[-–—]\s\d{1,3}(?=\s[-–—]\s)/, '')
const archivo = (rel: string) => sinNumero(rel.slice(rel.lastIndexOf('/') + 1).replace(/\.[^.]*$/, ''))
const partir = (s: string) => fold(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => w.replace(/^0+(?=\d)/, ''))
/** Lo que un nombre dice además de su nombre de base: cada paréntesis y cada cola, sin signos ni espacios. */
const aclaraciones = (n: string, campo: Campo) => [...n.matchAll(campo === 'title' ? /[([{][^)\]}]*[)\]}]|\s[-–—]\s[^-–—([{]+/g : /[([{][^)\]}]*[)\]}]/g)].map((m) => loose(m[0])).filter(Boolean)
/** El nombre de base: sin lo que va entre paréntesis o corchetes y, en un título, sin las colas " - …". */
const base = (n: string, campo: Campo) => loose((campo === 'title' ? n.split(/\s+[-–—]\s+/)[0] : n).replace(/[([{][^)\]}]*[)\]}]/g, ' '))

export function cuidarLoQueDistingue(c: TidyCtx, puestos: Map<string, { origen: Origen; valor: string | null; pendiente: boolean }>): Frenado[] {
  const ahora = (r: TidyRow) => c.cur.get(r.id) ?? r
  // las palabras de cada texto, una sola vez (el artista y el disco se repiten en miles de temas)
  const partidas = new Map<string, string[]>()
  const palabras = (s: string | null | undefined): string[] => { if (!s) return []; let p = partidas.get(s); if (!p) partidas.set(s, (p = partir(s))); return p }
  // cómo se llama hoy y cómo va a quedar: el título (o, sin título, el nombre del archivo) y el nombre del archivo
  const nuevoNombre = new Map(c.changes.filter((x) => x.field === 'filename').map((x) => [x.id, sinNumero(x.to)]))
  const hoy = (r: TidyRow, campo: Campo) => (campo === 'title' && r.title?.trim()) || archivo(r.rel)
  const despues = (r: TidyRow, campo: Campo) => (campo === 'title' ? ahora(r).title?.trim() || hoy(r, campo) : nuevoNombre.get(r.id) ?? archivo(r.rel))
  // 1) los vecinos, solo de las carpetas y los discos de los temas a los que se les cambia el título o el nombre: por lugar,
  // artista (el título) y nombre de base de después
  const esCampo = (x: TidyChange): x is TidyChange & { field: Campo } => (x.field === 'title' || x.field === 'filename') && !!x.to
  const sabidos = new Map<number, string[]>()
  const lugares = (r: TidyRow) => { let l = sabidos.get(r.id); if (!l) sabidos.set(r.id, (l = [`c|${carpeta(r.rel)}`, ...(r.album?.trim() ? [`d|${fold(r.album)}|${fold(r.albumArtist?.trim() || r.artist?.trim() || '')}`] : [])])); return l }
  const clave = (r: TidyRow, campo: Campo, nombre: string) => `${campo}|${campo === 'title' ? fold(r.artist?.trim() || ahora(r).artist || '') : ''}|${base(nombre, campo)}`
  // por lugar, y adentro por esa clave (dos niveles, para no armar una clave larga por cada lugar de cada tema)
  const vecinos = new Map<string, Map<string, TidyRow[]>>()
  for (const x of c.changes) if (esCampo(x)) for (const l of lugares(c.byId.get(x.id)!)) if (!vecinos.has(l)) vecinos.set(l, new Map())
  if (!vecinos.size) return []
  for (const r of [...c.rows, ...c.aparte]) {
    const ms = lugares(r).map((l) => vecinos.get(l)).filter((m) => !!m)
    if (ms.length) for (const campo of ['title', 'filename'] as const) { const k = clave(r, campo, despues(r, campo)); for (const m of ms) { const v = m.get(k); if (v) v.push(r); else m.set(k, [r]) } }
  }
  // 2) cada cambio contra los vecinos que quedarían con su mismo nombre de base (casi nunca hay: ahí no se mira nada más)
  const frenados: Frenado[] = []
  const quedan: TidyChange[] = []
  for (const x of c.changes) {
    if (!esCampo(x)) { quedan.push(x); continue }
    const r = c.byId.get(x.id)!, campo = x.field, b = campo === 'filename' ? sinNumero(x.to) : x.to, k = clave(r, campo, b)
    const cerca: TidyRow[] = []
    for (const l of lugares(r)) for (const n of vecinos.get(l)!.get(k) ?? []) if (n.id !== r.id) cerca.push(n)
    // lo que se pierde: las palabras que el nombre de hoy (bien leído si tiene letras rotas, y sin el ruido de YouTube, que no dice
    // qué versión es) tiene y el propuesto no
    const quedaran = new Set(cerca.length ? palabras(b) : [])
    const pierde = cerca.length ? palabras(sinRuido(fixMojibake(hoy(r, campo)))).filter((w) => !quedaran.has(w)) : []
    const dice = pierde.length ? aclaraciones(b, campo) : [], suyas = new Set<string>()
    let otro = ''
    for (const n of pierde.length ? cerca : []) {
      // lo que el vecino dice hoy (si este no tiene título, se lee de los dos nombres de archivo) y lo que va a decir
      const tiene = new Set([...palabras(hoy(n, campo)), ...(r.title?.trim() ? [] : palabras(archivo(n.rel)))]), queda = new Set(palabras(despues(n, campo))), tendra = loose(despues(n, campo))
      // no se pierde lo que queda en otro dato del tema, si ese dato distingue: el vecino no lo dice ahí (el feat que pasa al
      // artista), o los dos lo dicen ahí y quedarían con el mismo nombre (el disco repetido en un título: eran lo mismo)
      const enOtro = (w: string) => OTROS.some((f) => palabras(ahora(r)[f]).includes(w) && (!palabras(ahora(n)[f]).includes(w) || loose(b) === tendra))
      // de lo demás, lo que el vecino hoy no dice (los distinguía) o va a seguir diciendo (a él no se le saca)
      const lo = pierde.filter((w) => (!tiene.has(w) || queda.has(w)) && !enOtro(w))
      // el vecino tiene que decir todo lo que este todavía diría: si no, se siguen distinguiendo ("Tema (Live)" y "Tema (Mono)")
      if (!lo.length || !dice.every((d) => tendra.includes(d))) continue
      for (const w of lo) suyas.add(w)
      otro ||= (campo === 'title' && n.title?.trim()) || n.rel.slice(n.rel.lastIndexOf('/') + 1).replace(/\.[^.]*$/, '')
    }
    if (!suyas.size) { quedan.push(x); continue }
    const ya = puestos.get(`${x.id}|${x.field}`)
    // lo que la persona ya decidió a mano para ese dato se respeta: las reglas no agregan nada ni vuelven a preguntar
    if (ya?.pendiente && ya.origen === 'mano') { if (x.field === 'title') c.cur.get(x.id)!.title = x.from; continue }
    if (ya?.pendiente && ya.valor === x.to) puestos.delete(`${x.id}|${x.field}`) // armado por las reglas con otro criterio: ya no vale
    // se frena: ese dato no se toca, y el cambio entero va a «para mirar a mano» con el motivo
    frenados.push({ id: x.id, field: campo, value: x.to })
    c.review.push({ id: x.id, rel: x.rel, field: x.field, from: x.from, to: x.to, why: T.distingue(otro), staged: false, frena: true })
    if (x.field === 'title') c.cur.get(x.id)!.title = x.from
  }
  // nunca a medias: con el título frenado, lo que iba a pasar del título al artista tampoco pasa (el feat quedaría en los dos
  // lados). Lo demás del artista se arregla igual que en los otros temas: si no, el disco quedaría con dos artistas
  const saleDelTitulo = (x: TidyChange) => { const antes = palabras(fixMojibake(x.from ?? '')), titulo = palabras(fixMojibake(c.byId.get(x.id)!.title ?? '')); return palabras(x.to).some((w) => !antes.includes(w) && titulo.includes(w)) }
  const titulos = new Set(frenados.filter((f) => f.field === 'title').map((f) => f.id))
  const sinMedias = quedan.filter((x) => !(x.field === 'artist' && titulos.has(x.id) && saleDelTitulo(x) && ((c.cur.get(x.id)!.artist = x.from), true)))
  c.changes.splice(0, c.changes.length, ...sinMedias)
  return frenados
}

/** Saca de «para aplicar» los recortes frenados que habían armado las reglas (no lo aceptado a mano). No toca ningún archivo. */
export function retirarLoFrenado(db: Db, frenados: Frenado[] | undefined): number {
  let n = 0
  for (const f of frenados ?? []) {
    const p = db.prepare(`SELECT 1 FROM pending_changes p LEFT JOIN pending_meta m ON m.file_id = p.file_id AND m.field = p.field
      WHERE p.file_id = ? AND p.field = ? AND p.after = ? AND COALESCE(m.source, '') <> 'mano'`).get(f.id, f.field, f.value)
    if (p) { dropRow(db, f.id, f.field); n++ }
  }
  return n
}
