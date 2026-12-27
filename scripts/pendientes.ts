// `npm run pendientes`: lo que está abierto en docs/PENDIENTES.md, en una pantalla. La lista es viva: una fila por pendiente
// (decisiones del autor de docs/DECISIONES.md, lo viejo, el masterplan y el tablero), con su estado y la prueba de lo hecho.
// tests/pendientes.test.ts usa estas mismas funciones para que ninguna decisión contestada se quede sin su fila.
//
//   npm run pendientes                 lo abierto (falta y a medias), primero los errores chicos; corta a una pantalla
//   npm run pendientes -- --todo       lo abierto, sin cortar
//   npm run pendientes -- --chicos     solo los errores chicos y claros
//   npm run pendientes -- --bernardo   lo que espera al autor (de gusto o que tiene que probar él)
//   npm run pendientes -- --hecho      lo hecho, con su prueba
//   npm run pendientes -- D179         las filas de una decisión (o de cualquier identificador)
//   npm run pendientes -- --arreglar   rehace los números de la lista (los «(n)» de cada sección y la línea «Hoy: …»); en medio de
//                                      un choque al unir ramas, además junta las filas de los dos lados (scripts/pendientes-unir.ts)
import fs from 'node:fs'
import path from 'node:path'
import { esElCorrido } from './corrido.mjs'

export const ESTADOS = ['falta', 'a medias', 'hecho', 'regla', 'reemplazada'] as const
export type Estado = (typeof ESTADOS)[number]
/** Qué clase de pendiente es: un error chico y claro, trabajo, algo de gusto para el autor o algo que tiene que hacer él. */
export const TIPOS = ['error chico', 'trabajo', 'gusto', 'el autor'] as const
export type Tipo = (typeof TIPOS)[number]

export interface Pendiente { id: string; estado: string; tipo: string; origen: string; que: string; prueba: string; linea: number }
export interface Decision { id: string | null; linea: number; texto: string; seccion: string }

/** Las secciones de DECISIONES.md que no son decisiones contestadas: el índice, lo que espera respuesta y el detalle viejo de
 *  preguntas (sus respuestas están en "Decidido el 22/10"). */
const SIN_CONTESTAR = /Índice|^Pendientes$|sin contestar|pendientes, sin apuro|Detalle de lo que tenía valor por defecto/i
const ID_DECISION = /\[(D\d+)\]/

/** Las decisiones contestadas de DECISIONES.md: cada renglón de primer nivel de una sección contestada, con su [Dn] si lo tiene. */
export function decisiones(md: string): Decision[] {
  const out: Decision[] = []
  let h2 = '', h3 = ''
  md.split('\n').forEach((l, i) => {
    if (l.startsWith('## ')) { h2 = l.slice(3).trim(); h3 = ''; return }
    if (l.startsWith('### ')) { h3 = l.slice(4).trim(); return }
    const seccion = h3 || h2
    if (!l.startsWith('- ') || SIN_CONTESTAR.test(seccion)) return
    out.push({ id: ID_DECISION.exec(l)?.[1] ?? null, linea: i + 1, texto: l.slice(2).replace(ID_DECISION, '').trim(), seccion })
  })
  return out
}

/** Las filas de las tablas de PENDIENTES.md: `| id | estado | tipo | origen | qué | prueba |` (la primera celda es el identificador). */
export function leerPendientes(md: string): Pendiente[] {
  const out: Pendiente[] = []
  md.split('\n').forEach((l, i) => {
    const c = celdas(l)
    if (c) out.push({ id: c[0], estado: c[1], tipo: c[2], origen: c[3], que: c[4], prueba: c[5], linea: i + 1 })
  })
  return out
}

/** Las celdas de un renglón si es una fila de pendiente (la primera celda es el identificador); si no, null. Es lo que cuenta
 *  en todo: la lista, el control, los números de arriba y el unir de dos ramas. */
export function celdas(l: string): string[] | null {
  if (!l.startsWith('|')) return null
  const c = l.split(/(?<!\\)\|/).slice(1, -1).map((x) => x.trim().replace(/\\\|/g, '|'))
  return c.length >= 6 && /^[A-Z]+\d+[a-z]?$/.test(c[0]) ? c : null
}

/** «28 faltan · 14 a medias · 281 hechos · 26 reglas vigentes · 38 reemplazadas»: lo que dice la línea «Hoy» de la lista. */
export function cuentas(ps: Pendiente[]): string {
  const n = (e: Estado) => ps.filter((p) => p.estado === e).length
  return `${n('falta')} faltan · ${n('a medias')} a medias · ${n('hecho')} hechos · ${n('regla')} reglas vigentes · ${n('reemplazada')} reemplazadas`
}

/** La lista con sus números al día: el «(n)» de cada «## …» que lo tiene (las filas de esa sección) y la línea «**Hoy: …**».
 *  Lo demás queda igual, letra por letra. Así un choque de números al unir dos ramas se arregla solo. */
export function recalcular(md: string): string {
  const ls = md.split('\n'), cuenta = new Map<number, number>()
  let seccion = -1
  ls.forEach((l, i) => {
    if (l.startsWith('## ')) { seccion = /\(\d+\)\s*$/.test(l) ? i : -1; if (seccion >= 0) cuenta.set(seccion, 0); return }
    if (seccion >= 0 && celdas(l)) cuenta.set(seccion, (cuenta.get(seccion) ?? 0) + 1)
  })
  for (const [i, n] of cuenta) ls[i] = ls[i].replace(/\(\d+\)(\s*)$/, `(${n})$1`)
  return ls.join('\n').replace(/(\*\*Hoy: )[^*\n]*?(\.\*\*)/, `$1${cuentas(leerPendientes(md))}$2`)
}

/** La decisión de una fila: `D139d` es una parte de la decisión D139. */
export const decisionDe = (id: string) => /^(D\d+)[a-z]?$/.exec(id)?.[1] ?? null
export const abierto = (p: Pendiente) => p.estado === 'falta' || p.estado === 'a medias'
/** Lo que una fila da como prueba: commits (7 a 12 letras y números en hexadecimal) y archivos del repositorio. */
export function pruebas(p: Pendiente): { commits: string[]; archivos: string[] } {
  const trozos = [...p.prueba.matchAll(/`([^`]+)`/g)].map((m) => m[1])
  return { commits: trozos.filter((t) => /^[0-9a-f]{7,12}$/.test(t)), archivos: trozos.filter((t) => /^[\w.@-]+(\/[\w.@ áéíóúñ-]+)+\.?\w*$|^[A-Z][\w.-]+\.md$/.test(t)) }
}

/** Todo lo que está mal escrito o falta en las dos listas (vacío = todo bien). `existe` dice si un archivo citado está. */
export function controlar(decisionesMd: string, pendientesMd: string, existe: (archivo: string) => boolean = () => true): string[] {
  const mal: string[] = []
  const ds = decisiones(decisionesMd), ps = leerPendientes(pendientesMd)
  const libre = Math.max(0, ...ds.map((d) => Number(d.id?.slice(1) ?? 0))) + 1
  for (const d of ds) if (!d.id) mal.push(`DECISIONES.md:${d.linea} una decisión contestada sin identificador: ponele [D${libre}] al final del renglón y su fila en PENDIENTES.md («${d.texto.slice(0, 60)}…»)`)
  const vistos = new Map<string, number>()
  for (const d of ds) if (d.id) { if (vistos.has(d.id)) mal.push(`DECISIONES.md:${d.linea} el identificador ${d.id} ya está en la línea ${vistos.get(d.id)}`); vistos.set(d.id, d.linea) }
  const conFila = new Set(ps.map((p) => decisionDe(p.id)).filter(Boolean))
  for (const d of ds) if (d.id && !conFila.has(d.id)) mal.push(`${d.id} (DECISIONES.md:${d.linea}, ${d.seccion}) no tiene su fila en PENDIENTES.md: «${d.texto.slice(0, 60)}…»`)
  const filas = new Map<string, number>()
  for (const p of ps) {
    const donde = `PENDIENTES.md:${p.linea} ${p.id}`
    if (filas.has(p.id)) mal.push(`${donde} está repetido (línea ${filas.get(p.id)})`)
    filas.set(p.id, p.linea)
    const d = decisionDe(p.id)
    if (d && !vistos.has(d)) mal.push(`${donde} nombra una decisión que no está en DECISIONES.md`)
    if (!(ESTADOS as readonly string[]).includes(p.estado)) mal.push(`${donde} tiene un estado que no existe («${p.estado}»): ${ESTADOS.join(', ')}`)
    if (abierto(p) && !(TIPOS as readonly string[]).includes(p.tipo)) mal.push(`${donde} está abierto y no dice de qué tipo es («${p.tipo}»): ${TIPOS.join(', ')}`)
    if (p.que.length < 12) mal.push(`${donde} no dice qué es`)
    const pr = pruebas(p)
    if (p.estado === 'hecho' && !pr.commits.length && !pr.archivos.length) mal.push(`${donde} dice «hecho» sin prueba: un commit o un test entre comillas invertidas`)
    for (const a of pr.archivos) if (!existe(a)) mal.push(`${donde} cita un archivo que no está: ${a}`)
  }
  return mal
}

const corto = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
const sinMarcas = (s: string) => s.replace(/\*\*|`/g, '')

/** Las líneas que se muestran: `alto` renglones como mucho (0 = sin cortar). */
export function pantalla(ps: Pendiente[], o: { ancho?: number; alto?: number; titulo?: string } = {}): string[] {
  const ancho = o.ancho ?? 120, alto = o.alto ?? 0
  const orden = (p: Pendiente) => (p.tipo === 'error chico' ? 0 : p.tipo === 'trabajo' ? (p.estado === 'a medias' ? 1 : 2) : p.tipo === 'gusto' ? 3 : 4)
  const lista = [...ps].sort((a, b) => orden(a) - orden(b))
  const out: string[] = []
  let grupo = ''
  for (const p of lista) {
    const g = abierto(p) ? (p.tipo === 'trabajo' ? `Trabajo ${p.estado === 'a medias' ? 'a medias' : 'que falta'}` : p.tipo === 'error chico' ? 'Errores chicos y claros' : p.tipo === 'gusto' ? 'De gusto: espera al autor' : 'Del autor: lo prueba o lo hace él') : p.estado
    if (g !== grupo) { out.push('', `── ${g} (${lista.filter((x) => (abierto(x) ? (x.tipo === 'trabajo' ? `Trabajo ${x.estado === 'a medias' ? 'a medias' : 'que falta'}` : x.tipo === 'error chico' ? 'Errores chicos y claros' : x.tipo === 'gusto' ? 'De gusto: espera al autor' : 'Del autor: lo prueba o lo hace él') : x.estado) === g).length}) ──`); grupo = g }
    out.push(corto(`${p.id.padEnd(6)} ${p.origen.split(' · ')[0].padEnd(5).slice(0, 5)}  ${sinMarcas(p.que)}`, ancho))
  }
  if (!alto || out.length <= alto) return out
  return [...out.slice(0, alto - 1), `… y ${out.length - alto + 1} renglones más: npm run pendientes -- --todo`]
}

async function main() {
  const raiz = process.cwd(), args = process.argv.slice(2)
  // git lo llama así al unir dos ramas que tocaron la lista (el «merge driver»: .gitattributes y scripts/pendientes-unir.ts)
  if (args.includes('--unir-git')) { const [o, a, b] = args.slice(args.indexOf('--unir-git') + 1); process.exitCode = (await import('./pendientes-unir')).driverGit(o, a, b); return }
  const f = path.join(raiz, 'docs', 'PENDIENTES.md'), fd = path.join(raiz, 'docs', 'DECISIONES.md')
  if (!fs.existsSync(f)) { console.log('No hay docs/PENDIENTES.md en esta carpeta (la lista es del repositorio de desarrollo).'); return }
  if (args.includes('--arreglar')) { (await import('./pendientes-unir')).arreglar(raiz); return }
  const ps = leerPendientes(fs.readFileSync(f, 'utf8'))
  const id = args.find((a) => /^[A-Z]+\d+[a-z]?$/.test(a))
  if (id) { for (const p of ps.filter((x) => x.id === id || decisionDe(x.id) === id)) console.log(`${p.id} · ${p.estado} · ${p.tipo} · ${p.origen}\n  ${sinMarcas(p.que)}\n  prueba: ${sinMarcas(p.prueba) || '—'}`); return }
  const elegidos = args.includes('--hecho') ? ps.filter((p) => p.estado === 'hecho')
    : args.includes('--chicos') ? ps.filter((p) => abierto(p) && p.tipo === 'error chico')
      : args.includes('--bernardo') ? ps.filter((p) => abierto(p) && (p.tipo === 'gusto' || p.tipo === 'el autor'))
        : ps.filter(abierto)
  const alto = args.includes('--todo') || args.includes('--hecho') ? 0 : Math.max(20, (process.stdout.rows || 45) - 6)
  console.log(`Pendientes de PAILA: ${cuentas(ps)}`)
  for (const l of pantalla(elegidos, { ancho: process.stdout.columns || 120, alto })) console.log(l)
  if (fs.existsSync(fd)) {
    const mal = controlar(fs.readFileSync(fd, 'utf8'), fs.readFileSync(f, 'utf8'), (a) => fs.existsSync(path.join(raiz, a)))
    if (mal.length) { console.log(`\nLa lista tiene ${mal.length === 1 ? 'una cosa' : `${mal.length} cosas`} para corregir (las mismas que marca tests/pendientes.test.ts):`); for (const m of mal.slice(0, 8)) console.log(`  ${m}`) }
  }
}

if (esElCorrido(import.meta.filename, 'pendientes.ts')) await main()
