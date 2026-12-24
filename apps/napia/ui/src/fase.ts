// En qué está el intento de la carpeta entera (core/sockseek/disco-correr.ts, faseDeCorrida), en palabras: lo usan la fila de la
// tanda (Entrada.tsx), el renglón de la carpeta arriba de los temas (Temas.tsx) y, corto, el cartel al lado de «Parar» (Bajada.tsx). Bajando (E177, 22/12): por qué archivo va y
// cuánto del disco entero; si no se sabe cuántos archivos tiene la carpeta, solo el archivo que llega. Si hace rato que no llega nada, lo dice (E203). Mientras todos esperan en la cola del otro, lo dice. Puro: tests/napia-disco-pantalla.test.tsx.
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
  // sockseek ya pidió todos los archivos y ninguno empezó a llegar: no está frenado, esperan su turno con esa persona
  faseColaArchivos: {
    es: (a: number, c: string | null) => ` (la encontró: ${a === 1 ? 'el archivo está' : `los ${n(a)} archivos están`} en la cola de quien la comparte${c ? `, con ${c} antes` : ''}; todavía no ${a === 1 ? 'empezó a llegar' : 'llegó ninguno'})`,
    en: (a: number, c: string | null) => ` (found it: ${a === 1 ? 'the file is' : `the ${n(a)} files are`} in the queue of whoever shares it${c ? `, with ${c} ahead` : ''}; ${a === 1 ? "it hasn't started arriving yet" : 'none has arrived yet'})`,
  },
  // se cortó un archivo: sockseek deja esa carpeta y baja otra desde el principio, de otra persona o (no se afirma de quién) otra carpeta
  faseOtra: { es: 'se cortó y sigue con otra persona, desde el principio · ', en: 'it was cut off and continues with someone else, from the start · ' },
  faseOtraCarpeta: { es: 'se cortó y sigue con otra carpeta, desde el principio · ', en: 'it was cut off and continues with another folder, from the start · ' },
  faseBajando: { es: (a: number, p: string) => ` (bajando ${cant(a, 'archivo', 'archivos')}, ${p} %)`, en: (a: number, p: string) => ` (downloading ${a} ${a === 1 ? 'file' : 'files'}, ${p}%)` },
  // el disco entero: por qué archivo va, de cuántos, y cuánto del disco (no del archivo); `a`: cuántos llegan a la vez
  faseDisco: {
    es: (va: string, de: string, p: string, a: number) => ` (archivo ${va} de ${de} · ${p} % del disco · llegan de a ${a > 1 ? n(a) : 'uno'})`,
    en: (va: string, de: string, p: string, a: number) => ` (file ${va} of ${de} · ${p}% of the album · they arrive ${a > 1 ? `${n(a)} at a time` : 'one at a time'})`,
  },
  faseDiscoBajo: {
    es: (de: string) => ` (ya bajaron los ${de} archivos: falta revisarlos)`,
    en: (de: string) => ` (all ${de} files are downloaded: they still have to be checked)`,
  },
  faseArchivo: { es: (va: string, p: string) => ` (bajando el archivo ${va} · ${p} % de ese archivo)`, en: (va: string, p: string) => ` (downloading file ${va} · ${p}% of that file)` },
  // empezó y se frenó: qué va a pasar si sigue así
  faseQuieta: {
    es: (va: string, de: string | null) => ` (archivo ${va}${de ? ` de ${de}` : ''} · hace un rato que no llega nada: si sigue así, NAPIA la deja y busca lo que falta tema por tema)`,
    en: (va: string, de: string | null) => ` (file ${va}${de ? ` of ${de}` : ''} · nothing has arrived for a while: if it stays like this, NAPIA drops it and looks for what's missing track by track)`,
  },
  ahoraQuieta: { es: 'Esperando que la carpeta siga llegando…', en: 'Waiting for the folder to keep arriving…' },
  ahoraBuscando: { es: 'Buscando la carpeta entera…', en: 'Searching for the whole folder…' },
  ahoraTurno: { es: 'Esperando turno de Soulseek para buscar…', en: 'Waiting for a turn on Soulseek to search…' },
  ahoraCola: { es: 'En la cola de quien la comparte…', en: 'In the queue of whoever shares it…' },
  ahoraBajando: { es: 'Bajando la carpeta entera…', en: 'Downloading the whole folder…' },
  ahoraRevisando: { es: 'Revisando lo que bajó…', en: 'Checking what was downloaded…' },
  faseRevisando: { es: (va: string, de: string) => ` (ya bajó: revisando el tema ${va} de ${de})`, en: (va: string, de: string) => ` (downloaded: checking track ${va} of ${de})` },
})

/** Al lado de «Parar», lo que pasa de verdad mientras se prueba la carpeta entera (antes decía siempre «Revisando los archivos…»). */
export function ahoraFase(f: FaseCarpeta): string {
  if (f.tipo === 'buscando') return T.ahoraBuscando
  if (f.tipo === 'turno') return T.ahoraTurno
  if (f.tipo === 'enCola') return T.ahoraCola
  if (f.tipo === 'revisando' || (f.de != null && f.porcentaje >= 100)) return T.ahoraRevisando
  return f.quieta ? T.ahoraQuieta : T.ahoraBajando
}

export function fraseFase(f: FaseCarpeta | null | undefined): string {
  const frase = fraseDe(f)
  return f && (f.tipo === 'bajando' || f.tipo === 'enCola') && f.otra ? frase.replace(' (', ` (${f.otra === 'persona' ? T.faseOtra : T.faseOtraCarpeta}`) : frase
}

function fraseDe(f: FaseCarpeta | null | undefined): string {
  if (!f) return ''
  if (f.tipo === 'buscando') return T.faseBuscando(f.artista, f.otroNombre)
  if (f.tipo === 'turno') return T.faseTurno
  if (f.tipo === 'enCola') return f.archivos ? T.faseColaArchivos(f.archivos, f.cola ? n(f.cola) : null) : T.faseCola(f.cola ? n(f.cola) : null)
  if (f.tipo === 'revisando') return T.faseRevisando(n(f.va), n(f.de))
  // sin `va`: una fase guardada por una versión anterior
  if (f.va == null) return T.faseBajando(f.archivos, n(f.porcentaje))
  if (f.quieta && !(f.de != null && f.porcentaje >= 100)) return T.faseQuieta(n(f.va), f.de != null ? n(f.de) : null)
  if (f.de == null) return T.faseArchivo(n(f.va), n(f.porcentaje))
  return f.porcentaje >= 100 ? T.faseDiscoBajo(n(f.de)) : T.faseDisco(n(f.va), n(f.de), n(f.porcentaje), f.archivos)
}
