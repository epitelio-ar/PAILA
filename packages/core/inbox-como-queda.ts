// Cómo quedaría un tema tuyo con la copia que llegó, para la ventana del disco de la Bandeja (core/inbox-elegidos.ts): mejor, igual o peor,
// y por qué, en pocas palabras. La nota es la misma que se ve en la fila (`notaNueva`): la corregida, no la del análisis suelto. De un
// archivo que PAILA descartó, o con algún problema, nunca dice «mejor». Sin comparar (otra versión, o se parece un poco) no afirma nada,
// salvo que por el formato se vea que es peor. Puro. Tests: tests/bandeja-elegidos.test.ts.
import { textos } from '@paila/shared/idioma'
import { queCambia } from '@paila/shared/canales'
import { notaNueva } from '@paila/shared/llegadas'
import type { ComoQueda, InboxCheck, InboxResult } from '@paila/shared/types'
import { isLossless } from './analysis/grade'
import { clearlyBetter, gapsOverClean, mejorNota, type Copy } from './better'
import { P } from './inboxflow.textos'

const T = textos({
  danado: { es: 'está dañado', en: 'it is damaged' },
  cortes: { es: 'tiene cortes', en: 'it has gaps' },
  falso: { es: 'no es lo que dice ser', en: "it isn't what it claims to be" },
  menos: { es: 'dura bastante menos', en: "it's quite a bit shorter" },
  mas: { es: 'dura bastante más', en: "it's quite a bit longer" },
  hecho: { es: 'hecho de un archivo como el tuyo', en: 'made from a file like yours' },
  satura: { es: 'más saturado que el tuyo', en: 'more clipped than yours' },
  formato: { es: 'por el formato', en: 'because of its format' },
})

/** El tema tuyo, como está hoy. */
export interface TuyoHoy extends Copy { ext: string; kbps: number | null; codec: string | null }

/** Cada problema de la verificación, del más importante al menos (se reconoce por su comienzo en castellano, que no cambia de idioma), y si de verdad deja el tema peor. */
const PROBLEMAS: [par: { es: string }, corto: Exclude<keyof typeof T, 'formato'>, peor: boolean][] = [
  [P.danado(), 'danado', true], [P.conHuecos(), 'cortes', true], [P.duraMenos(0, 0), 'menos', true], [P.masFuerte(0, 0), 'satura', true],
  [P.hechoDelTuyo(0), 'hecho', false], [P.noEsLoQueDice(''), 'falso', false], [P.duraMas(0, 0), 'mas', false],
]
const problema = (c: InboxCheck | null) => PROBLEMAS.find(([p]) => (c?.problemsEs ?? c?.problems)?.some((x) => x.startsWith(p.es.slice(0, 22))))

/** ¿Es el mismo audio pero puede ser otra versión? Bastante más largo, u otra mezcla: se avisa como las demás. */
export const puedeSerOtra = (c: InboxCheck | null) => !!c?.mezcla || problema(c)?.[1] === 'mas'

/** Los que suenan bien con menos kbps que un MP3: no se comparan número contra número. */
const RINDEN: Record<string, number> = { opus: 2, aac: 1.4, vorbis: 1.4 }
/** Sin comparar el sonido: ¿se ve por el formato que es claramente peor? Tu archivo sin pérdida (de verdad) por uno comprimido, o bastantes menos kbps que los reales del tuyo. */
export function peorPorFormato(nueva: { ext: string; kbps: number | null; codec: string | null }, tuya: TuyoHoy): boolean {
  if (isLossless(nueva.codec, nueva.ext) || !nueva.kbps) return false
  const falso = tuya.effKbps != null && tuya.effKbps < 1000
  if (isLossless(tuya.codec, tuya.ext) && !falso) return true
  const real = tuya.effKbps ?? tuya.kbps
  return real != null && nueva.kbps * (RINDEN[nueva.codec ?? ''] ?? 1) <= real * 0.7
}

export function comoQueda(r: InboxResult, tuya: TuyoHoy): { como: ComoQueda; motivo: string | null } {
  const c = r.check, nota = notaNueva(r)
  if (!c && !r.nueva) return peorPorFormato(r, tuya) ? { como: 'peor', motivo: T.formato } : { como: 'no-se-sabe', motivo: null }
  const [, cual, danina] = problema(c) ?? [], corto = cual ? T[cual] : null, motivo = corto ?? (c?.mezcla ? queCambia(c.mezcla) : null)
  if (danina) return { como: 'peor', motivo }
  if (!tuya.grade || !nota) return { como: 'no-se-sabe', motivo }
  const nueva: Copy = { grade: nota, effKbps: r.nueva?.effKbps ?? null, flags: r.nueva?.flags ?? [] }
  if (nueva.flags.includes('cortado') || gapsOverClean(nueva, tuya) || mejorNota(tuya.grade, nueva.grade)) return { como: 'peor', motivo }
  // la calidad real del que está hecho de uno como el tuyo es la que dice el archivo, no la que tiene: ahí no se compara
  if (!corto && clearlyBetter(tuya, nueva)) return { como: 'peor', motivo }
  if (c?.mezcla) return { como: 'no-se-sabe', motivo } // suena distinto: ni mejor ni peor
  // «todavía no se analizó» era del día en que se revisó: con la nota de hoy se compara igual
  const descartado = r.decision === 'no-sirve' || !!corto || (!!c?.problems.length && !c.notAnalyzed)
  return { como: !descartado && (r.decision === 'reemplazar' || clearlyBetter(nueva, tuya)) ? 'mejor' : 'igual', motivo }
}
