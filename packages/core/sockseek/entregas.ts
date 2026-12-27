// NAPIA: cómo se entrega cada tema de la carpeta entera de un disco (disco-correr.ts) y cómo se sabe, al retomarla, cuáles ya se entregaron,
// aunque se haya cortado en el peor momento (E205, 26/12): se anota adónde va antes de moverlo y se confirma después. Hasta ahí se movía y
// después se anotaba: si justo en el medio se cerraba NAPIA o el índice no se dejaba escribir, la próxima vez quedaba «01 - Uno (2).flac».
// Lo que se anota va en el índice de la lista (indice-anotar.ts). Tests: tests/napia-carpeta-corte.test.ts y napia-entregas.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import { mismoContenido, moverSeguro } from '../safefs'
import { DESCARTADOS, entregar, nombreLibre } from './carpetas'
import { aMediasDe, anotarEnLista, type TemaAnotado } from './indice-anotar'

/**
 * Pasa un tema a la carpeta de la lista y lo deja anotado. Primero se anota adónde va, como pendiente (para sockseek, un pendiente es uno
 * por bajar); después se mueve, y con su nombre aparece recién entero, también en otro disco; al final se confirma. Si no se puede
 * confirmar, vuelve a donde estaba y sale el error. Si se corta en el medio, lo resuelve `confirmarEntregas` (indice-anotar.ts). Devuelve dónde quedó.
 */
export function entregarEnLista(indice: string, tema: Omit<TemaAnotado, 'path' | 'porEntregar'>, archivo: string, carpeta: string, nombre?: string | null): string {
  fs.mkdirSync(carpeta, { recursive: true })
  const destino = nombreLibre(carpeta, nombre || path.basename(archivo))
  anotarEnLista(indice, { ...tema, path: destino, porEntregar: true })
  moverSeguro(archivo, destino, aMediasDe(destino))
  try { anotarEnLista(indice, { ...tema, path: destino }) } catch (e) {
    try { moverSeguro(destino, archivo) } catch { /* se mira abajo dónde quedó */ }
    if (!fs.existsSync(destino)) throw e // si no se dejó devolver, está entregado: queda pendiente y lo confirma lo que siga
  }
  return destino
}

/** Aparta una copia trucha a <lista>/descartados. Si ya está la misma, byte a byte (la carpeta se cortó y se retomó), no deja otra «(2)». */
export function apartarTrucho(archivo: string, carpeta: string): string {
  const dir = path.join(carpeta, DESCARTADOS)
  let hay: string[] = []
  try { hay = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(dir, e.name)) } catch { /* es el primero */ }
  const misma = (f: string) => { try { return mismoContenido(f, archivo) } catch { return false } } // no se deja leer: se guardan las dos
  return hay.find(misma) ?? entregar(archivo, dir)
}
