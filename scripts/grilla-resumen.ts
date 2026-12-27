// Las tablas de la comparación de la grilla de PAILA con la de Rekordbox (lo que escribe scripts/grilla-rekordbox.ts): BPM,
// desfase, el 1 del compás y cuánto se corre, en total, por grupo de género y por música programada o tocada; los
// desacuerdos por tipo con quién cae mejor en el audio según el juez (scripts/grilla-juez.ts) y unos ejemplos. Markdown.
// Uso: node scripts/run-ts.mjs scripts/grilla-resumen.ts <medicion.jsonl> [más .jsonl] [--ejemplos 20]
import fs from 'node:fs'
import { esElCorrido } from './corrido.mjs'

export interface Fila {
  id: number; file: string; grupo: string; tipo: string; rbBpm: number; pBpm: number | null; rbTramos: number; pVariable: boolean | null
  clase: string; desfaseMs?: number | null; correMs?: number | null; unoCorrido?: number | null; cabecera?: string
  juez: { gana: string; ganaUno: string; pFuerza: number; rbFuerza: number; pUno: number; rbUno: number; pAlinear?: number; rbAlinear?: number }
}

/** El tipo de desacuerdo de un tema (o 'coincide'): lo primero que falla, en este orden. */
export function desacuerdo(f: Fila): string {
  if (f.clase === 'sin-grilla') return 'PAILA sin grilla'
  if (['doble', 'mitad'].includes(f.clase)) return 'BPM al doble o a la mitad'
  if (!['igual', 'cerca'].includes(f.clase)) return 'BPM distinto'
  if (f.desfaseMs == null || Math.abs(f.desfaseMs) > 20) return Math.abs((f.desfaseMs ?? 0) / (60000 / f.rbBpm)) > 0.35 ? 'medio golpe corrido' : 'desfase de más de 20 ms'
  if (f.correMs != null && f.correMs > 30) return 'se separan a lo largo del tema'
  if (f.unoCorrido != null && f.unoCorrido !== 0) return 'el 1 del compás corrido'
  return 'coincide'
}

const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)} %` : '-')

export function resumen(filas: Fila[], ejemplos = 20): string {
  const out: string[] = []
  const tabla = (titulo: string, clave: (f: Fila) => string) => {
    const grupos = new Map<string, Fila[]>()
    for (const f of filas) { const k = clave(f); grupos.set(k, [...(grupos.get(k) ?? []), f]) }
    out.push(`### ${titulo}`, '', '| | temas | BPM igual (±0,5) | doble/mitad | otro BPM | en fase ±20 ms | el 1 igual | no se separa | coincide todo |', '|---|---|---|---|---|---|---|---|---|')
    for (const [k, fs] of [...grupos].sort((a, b) => b[1].length - a[1].length)) {
      const bpm = fs.filter((f) => ['igual', 'cerca'].includes(f.clase))
      const fase = bpm.filter((f) => f.desfaseMs != null && Math.abs(f.desfaseMs) <= 20)
      const uno = fase.filter((f) => f.unoCorrido === 0), unoN = fase.filter((f) => f.unoCorrido != null)
      const corre = bpm.filter((f) => f.correMs != null), quieto = corre.filter((f) => f.correMs! <= 30)
      out.push(`| ${k} | ${fs.length} | ${pct(bpm.length, fs.length)} | ${pct(fs.filter((f) => ['doble', 'mitad'].includes(f.clase)).length, fs.length)} | ${pct(fs.length - bpm.length - fs.filter((f) => ['doble', 'mitad'].includes(f.clase)).length, fs.length)} | ${pct(fase.length, bpm.length)} | ${pct(uno.length, unoN.length)} | ${pct(quieto.length, corre.length)} | **${pct(fs.filter((f) => desacuerdo(f) === 'coincide').length, fs.length)}** |`)
    }
    out.push('')
  }
  tabla('En total', () => 'todos')
  tabla('Por grupo de género', (f) => f.grupo)
  tabla('Programada o tocada', (f) => f.tipo === '?' ? 'no se sabe por el género' : f.tipo)
  tabla('Por formato', (f) => (f.cabecera ? `mp3 ${f.cabecera.split(' ')[0]}` : f.file.split('.').pop()!.toLowerCase()))
  const tipos = new Map<string, Fila[]>()
  for (const f of filas) { const k = desacuerdo(f); tipos.set(k, [...(tipos.get(k) ?? []), f]) }
  out.push('### Desacuerdos y quién cae mejor en el audio (juez sin Beat This!)', '', '| tipo | temas | gana PAILA | gana Rekordbox | empate | el 1: PAILA / Rekordbox / empate |', '|---|---|---|---|---|---|')
  for (const [k, fs] of [...tipos].sort((a, b) => b[1].length - a[1].length)) {
    const c = (s: string) => fs.filter((f) => f.juez.gana === s).length, u = (s: string) => fs.filter((f) => f.juez.ganaUno === s).length
    out.push(`| ${k} | ${fs.length} (${pct(fs.length, filas.length)}) | ${c('paila')} | ${c('rekordbox')} | ${c('empate')} | ${u('paila')} / ${u('rekordbox')} / ${u('empate')} |`)
  }
  out.push('', `### Ejemplos (${ejemplos} desacuerdos, repartidos por tipo)`, '', '| tipo | tema | Rekordbox | PAILA | desfase ms | el 1 | se separa ms | juez golpes (P/R) | juez el 1 (P/R) |', '|---|---|---|---|---|---|---|---|---|')
  const malos = [...tipos].filter(([k]) => k !== 'coincide')
  const pick: Fila[] = []
  for (let i = 0; pick.length < ejemplos && i < 50; i++) for (const [, fs] of malos) if (fs[i * 3] && pick.length < ejemplos) pick.push(fs[i * 3])
  for (const f of pick) out.push(`| ${desacuerdo(f)} | ${f.file.split('/').slice(-2).join(' / ').slice(0, 70)} | ${f.rbBpm}${f.rbTramos > 1 ? ` (${f.rbTramos} tramos)` : ''} | ${f.pBpm ?? '-'}${f.pVariable ? ' (variable)' : ''} | ${f.desfaseMs ?? '-'} | ${f.unoCorrido ?? '-'} | ${f.correMs ?? '-'} | ${f.juez.pFuerza}/${f.juez.rbFuerza} → ${f.juez.gana} | ${f.juez.pUno}/${f.juez.rbUno} → ${f.juez.ganaUno} |`)
  return out.join('\n')
}

if (esElCorrido(import.meta.filename, 'grilla-resumen.ts')) {
  const files = process.argv.slice(2).filter((a) => a.endsWith('.jsonl'))
  const i = process.argv.indexOf('--ejemplos')
  const filas = files.flatMap((f) => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Fila))
  console.log(resumen(filas, i > 0 ? Number(process.argv[i + 1]) : 20))
}
