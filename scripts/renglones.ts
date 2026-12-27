// Cuántos renglones tiene un archivo de verdad: sus líneas más las sentencias que comparten renglón con la anterior
// (`a(); b()`, dos `import` juntos, `{ x = 1; return x }`). Es lo que cuenta el tope de tests/estilo.test.ts: juntar sentencias
// en una línea ya no achica el archivo. Lee el código con @babel/parser, sin reescribir nada (no es un formateador).
// `node scripts/run-ts.mjs scripts/renglones.ts <archivo o carpeta>…` muestra la cuenta de cada uno.
import fs from 'node:fs'
import { parse } from '@babel/parser' // viene con @vitejs/plugin-react; solo se usa al revisar, nunca viaja en la app
import { esElCorrido } from './corrido.mjs'

export interface Renglones { lineas: number; juntadas: number; total: number }

interface Nodo { type: string; loc?: { start: { line: number } } | null }
const esNodo = (x: unknown): x is Nodo => !!x && typeof (x as Nodo).type === 'string'
/** Dónde un nodo guarda una lista de sentencias. */
const LISTAS: Record<string, string> = { Program: 'body', BlockStatement: 'body', TSModuleBlock: 'body', StaticBlock: 'body', SwitchCase: 'consequent' }

/** Las sentencias de `texto` que empiezan en el mismo renglón que su hermana anterior. */
export function sentenciasJuntadas(texto: string, archivo = 'x.tsx'): number {
  const ast = parse(texto, { sourceType: 'module', plugins: /\.tsx$/.test(archivo) ? ['typescript', 'jsx'] : ['typescript'], errorRecovery: true })
  let n = 0
  const mirar = (nodo: Nodo) => {
    const lista = LISTAS[nodo.type] ? (nodo as unknown as Record<string, Nodo[]>)[LISTAS[nodo.type]] : null
    if (lista) for (let i = 1; i < lista.length; i++) if (lista[i].loc && lista[i].loc?.start.line === lista[i - 1].loc?.start.line) n++
    for (const [k, v] of Object.entries(nodo)) {
      if (k === 'loc' || k === 'leadingComments' || k === 'trailingComments' || k === 'innerComments') continue
      if (Array.isArray(v)) { for (const x of v) if (esNodo(x)) mirar(x) } else if (esNodo(v)) mirar(v)
    }
  }
  mirar(ast.program as unknown as Nodo)
  return n
}

export function renglones(texto: string, archivo = 'x.tsx'): Renglones {
  const lineas = texto.split('\n').length, juntadas = sentenciasJuntadas(texto, archivo)
  return { lineas, juntadas, total: lineas + juntadas }
}

// corrido a mano (run-ts.mjs lo arma como renglones-<número>.mjs); el test lo importa y no pasa por acá
if (esElCorrido(import.meta.filename, 'renglones.ts')) {
  const codigo = (f: string) => /\.(ts|tsx)$/.test(f) && !f.includes('node_modules')
  const archivos = process.argv.slice(2).flatMap((p) => (fs.statSync(p).isDirectory()
    ? fs.readdirSync(p, { recursive: true }).map((f) => `${p}/${String(f).replace(/\\/g, '/')}`).filter(codigo) : [p]))
  for (const f of archivos) {
    const r = renglones(fs.readFileSync(f, 'utf8'), f)
    console.log(`${r.total}\t${r.lineas} líneas + ${r.juntadas} juntadas\t${f}`)
  }
}
