// Lo que la persona dijo en Arreglar: «Ahora no» a una propuesta y «No me interesa» a una parte entera (shared/arreglar-propone.ts dice
// qué se hace con eso). Se guarda en esta PC y lo comparten el Inicio, Arreglar y cada puerta.
import { useSyncExternalStore } from 'react'
import { leerDicho, NADA_DICHO, type Dicho } from '@paila/shared/arreglar-propone'

const CLAVE = 'paila.arreglar.dicho'
const leer = (): Dicho => { try { return leerDicho(localStorage.getItem(CLAVE)) } catch { return NADA_DICHO } }
let actual: Dicho | null = null
const avisar = new Set<() => void>()

export const dicho = (): Dicho => (actual ??= leer())
export function decir(d: Dicho) {
  actual = d
  try { localStorage.setItem(CLAVE, JSON.stringify(d)) } catch { /* sin almacenamiento: vale hasta cerrar */ }
  for (const f of avisar) f()
}
export const useDicho = (): Dicho => useSyncExternalStore((f) => { avisar.add(f); return () => { avisar.delete(f) } }, dicho, dicho)
