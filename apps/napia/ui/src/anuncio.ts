// Los datos de cada resultado de Soulseek, en palabras (DECISIONES 09/12): lo que anunciaba el usuario del archivo que está
// bajando con la nota que se espera (`subAnuncio`), y lo que NAPIA aprendió de los usuarios (`fraseFuentes`, con su ⓘ). Lo
// muestra Fuentes.tsx; la lógica está en packages/core/sockseek/anuncio.ts y fama.ts. Los nombres de los usuarios no se muestran.
import type { CuentaFama, Duda, TrackProgress } from '@paila/shared/napia'
import { cant, textos } from '@paila/shared/idioma'
import { n } from './textos'

const T = textos({
  kbps: { es: (k: string) => `${k} kbps`, en: (k: string) => `${k} kbps` },
  espera: { es: (nota: string) => `se espera nota ${nota}`, en: (nota: string) => `grade ${nota} expected` },
  duda: {
    es: (d: Duda) => ({ cortado: 'pesa mucho menos de lo que dice: puede estar cortado', liviano: 'pesa muy poco para ser sin pérdida: puede estar cortado', deVideo: 'por su frecuencia, suele ser el audio de un video' })[d],
    en: (d: Duda) => ({ cortado: 'much lighter than it claims: it may be cut short', liviano: 'very light for a lossless file: it may be cut short', deVideo: 'by its sample rate, it is usually the audio of a video' })[d],
  },
  enCola: {
    es: (c: number) => `en la cola de quien lo tiene (${c === 1 ? '1 antes' : `${n(c)} antes`}): todavía no empezó a mandarlo`,
    en: (c: number) => `in the queue of whoever has it (${c === 1 ? '1 ahead' : `${n(c)} ahead`}): it hasn't started sending yet`,
  },
  conectando: { es: 'conectando con quien lo tiene', en: 'connecting to whoever has it' },
  unica: { es: 'no había otra copia', en: 'there was no other copy' },
  conoce: {
    es: (c: number, p: number, d: number, v: number) => {
      const partes = [p && `${p === 1 ? 'a 1 lo busca primero' : `a ${n(p)} los busca primero`} (entregaron bien)`, d && `${d === 1 ? 'a 1 lo deja' : `a ${n(d)} los deja`} para el final (truchos o muy lentos)`, v && `${v === 1 ? 'a 1 no le baja' : `a ${n(v)} no les baja`} más (solo truchos)`].filter(Boolean)
      return `NAPIA ya le bajó a ${cant(c, 'usuario', 'usuarios')} de Soulseek${partes.length ? `: ${partes.join(', ').replace(/, ([^,]*)$/, ' y $1')}` : ''}.`
    },
    en: (c: number, p: number, d: number, v: number) => {
      const parts = [p && `${n(p)} go first (they delivered well)`, d && `${n(d)} are left for last (bogus or very slow)`, v && `${n(v)} ${v === 1 ? 'is' : 'are'} no longer used (only bogus files)`].filter(Boolean)
      return `NAPIA has downloaded from ${cant(c, 'Soulseek user', 'Soulseek users')}${parts.length ? `: ${parts.join(', ').replace(/, ([^,]*)$/, ' and $1')}` : ''}.`
    },
  },
  tip: {
    es: 'Antes de bajar, NAPIA mira lo que cada usuario anuncia de su archivo (formato, peso, duración, kbps): un «320» que pesa como un 192 cuenta como 192, y lo que no cierra (un archivo que pesa mucho menos de lo que dice, un sin pérdida que por su frecuencia suele salir de un video, algo que dura muy distinto del tema pedido) queda para el final o no se baja. Después de bajar, compara lo anunciado con la calidad real que mide PAILA y se acuerda de cada usuario: al que mandó un trucho o iba muy lento lo deja para el final, al que solo mandó truchos no le baja más, y al que entregó bien y rápido lo busca primero. Un MP3 inflado pesa igual que uno de verdad: eso no se puede ver antes de bajar, pero sí acordarse de quién lo mandó. Esta lista queda en esta compu y no se manda a ningún lado.',
    en: "Before downloading, NAPIA looks at what each user announces about their file (format, size, length, kbps): a “320” that weighs like a 192 counts as 192, and whatever doesn't add up (a file much lighter than it claims, a lossless file whose sample rate usually comes from a video, something much longer or shorter than the track asked for) is left for last or not downloaded. After downloading, it compares what was announced with the real quality PAILA measures and remembers each user: one who sent a bogus file or was very slow is left for last, one who only sent bogus files is no longer used, and one who delivered well and fast goes first. An inflated MP3 weighs the same as a real one: that can't be seen before downloading, but who sent it can be remembered. This list stays on this computer and is not sent anywhere.",
  },
})

/** Lo que anunciaba el usuario del archivo que está bajando: "MP3 · 320 kbps · se espera nota B". '' si no anunció nada que sirva. */
export function subAnuncio(t: TrackProgress): string {
  const a = t.anuncio
  if (t.state !== 'bajando' || !a?.ext) return ''
  // sin un byte todavía: en qué está (el autor, 14/12: «se clava la búsqueda» era esperar la cola del único que lo tenía)
  const antes = t.bytes || t.percent ? '' : a.libre === false && a.cola ? T.enCola(a.cola) : T.conectando
  const sube = (x: string) => x.charAt(0).toUpperCase() + x.slice(1)
  if (a.duda) return [`${a.ext.toUpperCase()} · ${T.duda(a.duda)} (${T.unica})`, antes].filter(Boolean).join(' · ')
  if (!t.notaAnticipada) return antes ? sube(antes) : ''
  return [a.ext.toUpperCase(), a.kbps ? T.kbps(n(a.kbps)) : '', T.espera(t.notaAnticipada), antes].filter(Boolean).join(' · ')
}

/** Lo que NAPIA aprendió de los usuarios, en una frase ('' hasta que le bajó a alguno), y su explicación. */
export const fraseFuentes = (f: CuentaFama | null | undefined) => (f?.conocidos ? T.conoce(f.conocidos, f.preferidos, f.dudosos, f.vetados) : '')
export const tipFuentes = () => T.tip
