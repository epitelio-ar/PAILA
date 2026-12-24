// Los renglones de «Qué se llevan de tu carpeta» (Compartidos.tsx), sin dibujar nada: el historial agrupado por día (el de la PC),
// el ranking y la lista entera carpeta por carpeta, filtrados por lo que se busca (todas las palabras, sin importar tildes ni
// mayúsculas). El texto para buscar se arma una sola vez por lista (`indiceTemas`, `indiceLista`, este recién al buscar): con 200.000
// archivos, cada tecla solo compara; los títulos de la lista se arman al dibujar cada carpeta. Son índices sobre lo que mandó el proceso principal. Tests: tests/napia-compartidos.test.ts.
import { nombresDeCarpeta, type HistorialCompartido, type ListaCompartida, type TemaCompartido } from '@paila/shared/napia-compartidos'

// idioma-ok (NFD no es un texto: la forma de Unicode que separa las tildes)
export const sinTildes = (s: string) => (/[^\x00-\x7f]/.test(s) ? s.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : s).toLowerCase()
const palabras = (busca: string) => sinTildes(busca).split(/\s+/).filter(Boolean)
const tiene = (t: string, ps: string[]) => ps.every((p) => t.includes(p))

/** El texto de cada tema para buscar (título y carpetas), ya sin tildes. */
export const indiceTemas = (temas: TemaCompartido[]) => temas.map((t) => sinTildes(`${t.titulo} ${t.donde}`))

/** Qué temas coinciden con lo buscado. null: no se busca nada. */
export function temasQueCoinciden(indice: string[], busca: string): Set<number> | null {
  const ps = palabras(busca)
  if (!ps.length) return null
  const ok = new Set<number>()
  for (let k = 0; k < indice.length; k++) if (tiene(indice[k], ps)) ok.add(k)
  return ok
}

/**
 * Un renglón del historial: la cabeza de un día (con cuántas bajadas y cuánto ese día) o una bajada (`i`, su lugar en las columnas).
 * Las bajadas seguidas del mismo archivo en el mismo día van en un renglón: `n` veces (la hora, la de la más nueva) y `bytes` entre todas.
 */
export type FilaHistorial = { dia: number; temas: number; bytes: number } | { i: number; n: number; bytes: number }

/** El historial en renglones, lo más nuevo arriba: cada día con su cabeza y debajo sus bajadas. */
export function filasHistorial(h: HistorialCompartido, busca = '', indice = indiceTemas(h.temas)): FilaHistorial[] {
  const ok = temasQueCoinciden(indice, busca)
  const filas: FilaHistorial[] = []
  let empieza = Infinity
  let cabeza: { dia: number; temas: number; bytes: number } | null = null
  for (let i = 0; i < h.fecha.length; i++) {
    if (ok && !ok.has(h.cual[i])) continue
    const f = h.fecha[i]
    // vienen de más nuevo a más viejo: un día nuevo empieza cuando la fecha queda antes del principio del día de la cabeza
    if (f < empieza || !cabeza) {
      const d = new Date(f)
      empieza = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
      cabeza = { dia: empieza, temas: 0, bytes: 0 }
      filas.push(cabeza)
    }
    cabeza.temas++
    cabeza.bytes += h.bytes[i]
    const antes = filas[filas.length - 1]
    if ('i' in antes && h.cual[antes.i] === h.cual[i]) { antes.n++; antes.bytes += h.bytes[i] } else filas.push({ i, n: 1, bytes: h.bytes[i] })
  }
  return filas
}

/** Los puestos del ranking que coinciden con lo buscado (su lugar en `h.ranking`). */
export function filasRanking(h: HistorialCompartido, busca = '', indice = indiceTemas(h.temas)): number[] {
  const ok = temasQueCoinciden(indice, busca)
  const out: number[] = []
  for (let j = 0; j < h.ranking.cual.length; j++) if (!ok || ok.has(h.ranking.cual[j])) out.push(j)
  return out
}

/** El texto de la lista para buscar, sin tildes (se arma la primera vez que se busca algo). */
export interface IndiceLista { carpetas: string[]; archivos: string[][] }
export const indiceLista = (l: ListaCompartida): IndiceLista => ({ carpetas: l.carpetas.map((c) => sinTildes(c.donde)), archivos: l.carpetas.map((c) => c.archivos.map(sinTildes)) })

/** Los títulos de una carpeta (sin número de pista salvo que choquen), armados recién cuando se dibuja esa carpeta. */
export function titulosDe(l: ListaCompartida) {
  const hechos = new Map<number, string[]>()
  return (c: number) => { let t = hechos.get(c); if (!t) { t = nombresDeCarpeta(l.carpetas[c].archivos); hechos.set(c, t) } return t }
}

/** Un renglón de la lista: la cabeza de una carpeta (`c`, con cuántos temas) o un archivo (`c` y `a`). */
export type FilaLista = { c: number; n: number } | { c: number; a: number }

/** La lista entera, carpeta por carpeta. Cada palabra buscada tiene que estar en el nombre de la carpeta o en el del archivo. */
export function filasLista(l: ListaCompartida, busca = '', indice: IndiceLista | null = null): FilaLista[] {
  const ps = palabras(busca)
  const ix = ps.length ? indice ?? indiceLista(l) : null
  const filas: FilaLista[] = []
  l.carpetas.forEach((c, k) => {
    // lo que no está en el nombre de la carpeta tiene que estar en el del archivo
    const resto = ix ? ps.filter((p) => !ix.carpetas[k].includes(p)) : []
    const archivos: number[] = []
    for (let a = 0; a < c.archivos.length; a++) if (!resto.length || resto.every((p) => ix!.archivos[k][a].includes(p))) archivos.push(a)
    if (!archivos.length) return
    filas.push({ c: k, n: archivos.length })
    for (const a of archivos) filas.push({ c: k, a })
  })
  return filas
}

/** La extensión en mayúsculas («FLAC»), para ver el formato al lado del nombre. */
export const formatoDe = (archivo: string) => /\.([a-z0-9]{2,5})$/i.exec(archivo)?.[1].toUpperCase() ?? ''

/** 'hoy', 'ayer' o null (otro día), según el día de la PC. */
export function cercania(dia: number, ahora: number): 'hoy' | 'ayer' | null {
  const d = new Date(ahora)
  const hoy = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  if (dia === hoy) return 'hoy'
  return dia === new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1).getTime() ? 'ayer' : null
}

/** Cuánto falta para la medianoche de la PC (para que «Hoy» no quede viejo). */
export const hastaMedianoche = (ahora: number) => { const d = new Date(ahora); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() - ahora }
