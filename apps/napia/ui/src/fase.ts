// En qué está el intento de la carpeta entera (core/sockseek/disco-correr.ts, faseDeCorrida), en palabras: lo usan la fila de la
// tanda (Entrada.tsx) y el renglón de la carpeta arriba de los temas (Temas.tsx).
import type { FaseCarpeta } from '@paila/shared/napia'
import { cant, textos } from '@paila/shared/idioma'
import { n } from './textos'

const T = textos({
  faseBuscando: { es: (a: string, otro: boolean) => otro ? ` (buscándola como «${a}»)` : ' (buscándola)', en: (a: string, otro: boolean) => otro ? ` (searching for it as “${a}”)` : ' (searching for it)' },
  faseTurno: { es: ' (esperando turno de Soulseek para buscar)', en: ' (waiting for a turn on Soulseek to search)' },
  faseCola: {
    es: (c: string | null) => c ? ` (la encontró: en la cola de quien la tiene, ${c} antes; todavía no empezó a mandarla)` : ' (la encontró: conectando con quien la tiene)',
    en: (c: string | null) => c ? ` (found it: in the queue of whoever has it, ${c} ahead; it hasn't started sending yet)` : ' (found it: connecting to whoever has it)',
  },
  faseBajando: { es: (a: number, p: string) => ` (bajando ${cant(a, 'archivo', 'archivos')}, ${p} %)`, en: (a: number, p: string) => ` (downloading ${a} ${a === 1 ? 'file' : 'files'}, ${p}%)` },
})

export function fraseFase(f: FaseCarpeta | null | undefined): string {
  if (!f) return ''
  if (f.tipo === 'buscando') return T.faseBuscando(f.artista, f.otroNombre)
  if (f.tipo === 'turno') return T.faseTurno
  if (f.tipo === 'enCola') return T.faseCola(f.cola ? n(f.cola) : null)
  return T.faseBajando(f.archivos, n(f.porcentaje))
}
