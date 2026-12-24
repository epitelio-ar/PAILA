// `npm run flujo` (o `npm run flujo -- <archivo.jsonl>`): el resumen del registro del flujo de la última lista que bajó NAPIA
// (packages/core/sockseek/registro-flujo.ts): dónde se fue el tiempo (buscar, la cola de la persona, bajar), los temas más lentos,
// por qué fallaron los intentos y lo que hizo NAPIA. Sin archivo, arriba va la cuenta de las carpetas enteras (apuntes-carpeta.ts):
// cuántas se intentaron, cuántas llegaron completas y por qué no las demás. Solo lee. `NAPIA_DATOS=<carpeta>` para mirar otra carpeta de datos.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { resumirFlujo } from '../packages/core/sockseek/flujo-resumen'
import { contarCarpetas, leerApuntes } from '../packages/core/sockseek/apuntes-carpeta'
import type { Paso } from '../packages/core/sockseek/registro-flujo'

const datos = process.env.NAPIA_DATOS ?? path.join(process.env.APPDATA ?? path.join(os.homedir(), '.config'), 'NAPIA')
const carpeta = path.join(datos, 'registro-bajadas')
const pedido = process.argv[2]
if (!pedido) console.log(contarCarpetas(leerApuntes(datos)).join('\n') + '\n')
const archivo = pedido ?? (fs.existsSync(carpeta) ? fs.readdirSync(carpeta).filter((f) => f.endsWith('.jsonl')).sort().map((f) => path.join(carpeta, f)).pop() : undefined)
if (!archivo || !fs.existsSync(archivo)) { console.log(`No hay registros en ${carpeta}.`); process.exit(0) }

const pasos = fs.readFileSync(archivo, 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l) as Paso] } catch { return [] } })
const r = resumirFlujo(pasos)
const s = (ms?: number) => (ms == null ? '—' : ms < 60_000 ? `${Math.round(ms / 1000)} s` : `${(ms / 60_000).toFixed(1)} min`)
console.log(path.basename(archivo))
console.log(`Duró ${s(r.duracion)}, ${r.temas.length} temas. Mediana: buscar ${s(r.mediana.buscar)} · esperar la cola ${s(r.mediana.cola)} · bajar ${s(r.mediana.bajar)}.`)
console.log('\nLos que más tardaron:')
for (const t of [...r.temas].sort((a, b) => (b.total ?? 0) - (a.total ?? 0)).slice(0, 10)) {
  console.log(`  ${s(t.total).padStart(8)}  ${t.tema}  (buscar ${s(t.buscar)}, cola ${s(t.cola)}, bajar ${s(t.bajar)}, ${t.intentos} copias, ${t.como ?? 'sin terminar'})`)
}
if (Object.keys(r.fallas).length) console.log('\nIntentos fallidos:', Object.entries(r.fallas).map(([k, v]) => `${k} ${v}`).join(' · '))
if (Object.keys(r.napia).length) console.log('Lo que hizo NAPIA:', Object.entries(r.napia).map(([k, v]) => `${k} ${v}`).join(' · '))
