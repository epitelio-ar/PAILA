// Lo que se busca en la pantalla Artistas con el buscador de arriba (Arriba.tsx). Aparte de lo buscado en Temas: al ir de una a la otra,
// cada una queda como estaba.
import { useSyncExternalStore } from 'react'

let texto = ''
const ahora = () => texto
const oyen = new Set<() => void>()
export function buscarArtistas(q: string) { texto = q; for (const f of oyen) f() }
export const useBuscaArtistas = () => useSyncExternalStore((f) => { oyen.add(f); return () => { oyen.delete(f) } }, ahora, ahora)
