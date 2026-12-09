// Corrida supervisada de «¿Dónde quedó cada tema?» (core/rastro-bajadas.ts): corre el rastro sobre una COPIA de la base y el historial de
// NAPIA (los dos en solo lectura) y lo compara tema por tema con el rastro hecho a mano el 07/12 (rastro.txt, de rastro.py). Cada
// diferencia sale con el tema y lo que dijo cada uno, para explicarla o convertirla en un test. No toca ningún archivo.
//   node scripts/run-ts.mjs scripts/rastro-corrida.ts --base <copia de paila.db> [--manual <rastro.txt>] [--napia <carpeta de NAPIA>] [--hasta <ISO>] [--salida <txt>]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Db } from '../packages/core/db'
import { Rastreador } from '../packages/core/rastro-bajadas'
import { historialNapia, listasRastro } from '../packages/core/rastro-napia'
import { comoTermino } from '../packages/core/sockseek/tanda'
import type { RastroTema } from '../packages/shared/types'

const arg = (n: string, d?: string) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d }
const base = arg('base')
if (!base) throw new Error('Falta --base <copia de paila.db> (nunca la real)')
if (path.resolve(base).toLowerCase() === path.join(process.env.APPDATA ?? '', 'PAILA', 'paila.db').toLowerCase()) throw new Error('Esa es la base real: usá una copia')
const manual = arg('manual', 'D:/PAILA-trabajo/rastro-napia-2026-12-08/rastro.txt')!
const napia = arg('napia', path.join(process.env.APPDATA ?? os.homedir(), 'NAPIA'))!
const db = new DatabaseSync(base, { readOnly: true }) as unknown as Db

// las raíces, como las ve Library.roots() (el disco por su última letra)
const raices = (db.prepare('SELECT r.id, r.rel_path AS rel, v.last_mount AS mount FROM roots r JOIN volumes v ON v.id = r.volume_id WHERE r.removed_at IS NULL').all() as { id: number; rel: string; mount: string }[])
  .map((r) => ({ id: r.id, path: path.join(r.mount, r.rel), available: fs.existsSync(path.join(r.mount, r.rel)) }))
const bandejas = (db.prepare("SELECT value FROM settings WHERE key = 'inbox_dir'").all() as { value: string }[]).map((r) => r.value)
const h = historialNapia([napia])
// --hasta <ISO>: cómo estaba la base a esa hora (el rastro a mano se hizo antes de que se vaciara la papelera)
const rastreador = new Rastreador(db, { raices, bandejas, hasta: arg('hasta') ?? null })

// rastro.txt: "### <inicio> <lista> …" y " - artista - título | ESTADO | pasos"
interface Manual { estado: string; tuyas: number; vaciadas: number; mejorado: boolean; linea: string }
const listas = new Map<string, Manual[]>()
let actual: Manual[] | null = null
for (const l of fs.readFileSync(manual, 'utf8').split(/\r?\n/)) {
  const m = /^### (\S+)/.exec(l)
  if (m) { actual = []; listas.set(m[1], actual); continue }
  if (!actual || !l.startsWith(' - ')) continue
  const [, estado = '', pasos = ''] = l.split(' | ')
  const tuyos = pasos.split(' ; ').filter((p) => p.startsWith('TUYO A PAPELERA'))
  actual.push({ estado: estado.trim(), tuyas: tuyos.length, vaciadas: tuyos.filter((p) => p.includes('[VACIADA]')).length, mejorado: pasos.includes('luego reemplazado'), linea: l.slice(3) })
}

/** Lo que diría rastro.py de nuestro grupo. */
const comoManual = (t: RastroTema) => {
  if (t.grupo === 'reemplazo' || t.grupo === 'nuevo') return 'EN BIBLIOTECA'
  if (t.grupo === 'ganoTuya' || t.grupo === 'papelera') return `PAPELERA(${t.enPapelera?.motivo ?? ''}${t.enPapelera?.vaciada ? ', vaciada' : ''})`
  if (t.grupo === 'sinBase') return 'EN DISCO (sin base)'
  if (t.grupo === 'noEsta' && t.pasos.length) return 'NO ESTA'
  return 'sin rastro'
}

const out: string[] = []
const total = new Map<string, number>()
const suma = (k: string, n = 1) => total.set(k, (total.get(k) ?? 0) + n)
let difs = 0
for (const e of h) {
  const man = listas.get(e.inicio.slice(0, 16))
  const ct = comoTermino(e)
  if (!man && !(ct.como !== 'terminada' && ct.sinTerminar > 0)) continue
  const temas = rastreador.seguirTodos(e.llegaron.map((t) => ({ path: t.path ?? '', desde: e.inicio, artist: t.artist, title: t.title })))
  out.push(`\n### ${e.inicio.slice(0, 16)} ${e.lista} · ${ct.como}, ${ct.sinTerminar} sin terminar · llegaron ${temas.length}${man ? '' : ' (NUEVA: no está en el rastro a mano)'}`)
  const g = new Map<string, number>()
  temas.forEach((t, i) => {
    g.set(t.grupo, (g.get(t.grupo) ?? 0) + 1)
    const dj = t.tuyas.filter((x) => x.via === 'duplicados')
    if (!man) return
    suma(`grupo ${t.grupo}`); suma('temas'); suma('tuyas', dj.length); suma('tuyas recuperables', dj.filter((x) => x.recuperable).length); suma('tuyas vaciadas', dj.filter((x) => x.vaciada).length)
    if (t.mejorado) suma('mejorados después')
    const m = man[i]
    const nuestro = comoManual(t)
    const dif: string[] = []
    if (!m) dif.push('no está en el rastro a mano')
    else {
      if (m.estado !== nuestro) dif.push(`estado: a mano «${m.estado}», ahora «${nuestro}» (${t.grupo})`)
      if (m.tuyas !== dj.length) dif.push(`versiones tuyas: a mano ${m.tuyas}, ahora ${dj.length}`)
      if (m.vaciadas !== dj.filter((x) => x.vaciada).length) dif.push(`vaciadas: a mano ${m.vaciadas}, ahora ${dj.filter((x) => x.vaciada).length}`)
      if (m.mejorado !== !!t.mejorado) dif.push(`mejorado después: a mano ${m.mejorado}, ahora ${!!t.mejorado}`)
    }
    if (dif.length) { difs++; out.push(`  DIFERENCIA ${t.artist} - ${t.title}: ${dif.join('; ')}\n    a mano: ${m?.linea ?? '-'}\n    ahora: ${JSON.stringify({ grupo: t.grupo, hoy: t.hoy?.rel, afuera: t.afuera, tuyas: t.tuyas, enPapelera: t.enPapelera, mejorado: t.mejorado })}`) }
  })
  out.push(`  grupos: ${JSON.stringify(Object.fromEntries(g))}`)
}
out.push(`\nTOTAL (las listas del rastro a mano): ${JSON.stringify(Object.fromEntries(total))}`)
out.push(`Diferencias: ${difs}`)
out.push(`Listas con algo que llegó: ${listasRastro(h).length}`)
const salida = arg('salida')
if (salida) fs.writeFileSync(salida, out.join('\n') + '\n')
process.stdout.write(out.join('\n') + '\n')
