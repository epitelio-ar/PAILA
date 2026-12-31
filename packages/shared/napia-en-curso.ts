// NAPIA, la lista de la bajada: lo que ya terminó mal (nadie lo tiene, no se pudo conectar, quedó en una cola ajena, solo había
// copias falsas o una versión peor) no se mezcla con lo que está bajando o por bajar (el autor, 14/12: «los truchos o demás quedan en
// curso y hacen bulto»). `separarEnCurso` los aparta y los agrupa por motivo para mostrarlos plegados abajo («N no se consiguieron ·
// ver por qué · reintentar»). Sin interfaz: la usa apps/napia/ui/src/Bajada.tsx. Tests: tests/napia-en-curso.test.ts.
import type { TrackProgress } from './napia'
import { cant, enCadaIdioma, num, textos } from './idioma'

const T = textos({
  soloFalsa: { es: 'Solo había copias falsas (FLAC trucho): se descartaron', en: 'Only fake copies were found (bogus FLAC): discarded' },
  // lo que llegó no era un tema trucho: era un programa, un comprimido o una página con nombre de tema (D235)
  soloNoMusica: { es: 'Lo que llegó no era música por dentro: se descartó', en: "What arrived wasn't music inside: discarded" },
  // tampoco era trucho: era otra versión que la pedida (un remix, en vivo, la acapella)
  soloOtra: { es: 'Solo apareció otra versión que la pedida: quedó en «descartados»', en: 'Only another version than the one requested turned up: left in “descartados”' },
  detalleNoMusica: { es: 'Solo se encontró en archivos que por dentro no son música.', en: "Only found in files that aren't music inside." },
  sinMejor: { es: 'No apareció una copia mejor que la tuya', en: "No copy better than yours turned up" },
  nadie: { es: 'Nadie lo tiene compartido (o con otro nombre)', en: 'Nobody shares it (or under another name)' },
  // la copia que puede ser otra mezcla que la tuya: se cuenta aparte, con las mismas palabras en NAPIA y en PAILA
  escuchar: { es: (k: number) => `${num(k)} para que escuches`, en: (k: number) => `${num(k)} for you to listen to` },
  escucharTip: {
    es: 'Suena mejor que tu copia, pero puede ser otra mezcla (una mono y la otra estéreo), y la misma no apareció. No reemplaza nada ni cuenta como bajado: queda en la Bandeja de PAILA, sin marcar, para que la escuches y decidas.',
    en: "It sounds better than your copy, but it may be another mix (one mono and the other stereo), and the same one didn't turn up. It doesn't replace anything or count as downloaded: it's in PAILA's Inbox, unticked, for you to listen to and decide.",
  },
  // la otra copia que llegó y estaba en uso (core/sockseek/mirar-de-nuevo.ts): `p`, por qué no se pudo
  otraSinMirar: {
    es: (p: string) => ` Llegó otra copia, que puede ser la que buscabas, y no se pudo revisar${p ? `: ${p}` : ''}. Pedí la lista de nuevo y la miro otra vez.`,
    en: (p: string) => ` Another copy arrived, which may be the one you wanted, and it couldn't be checked${p ? `: ${p}` : ''}. Ask for the list again and I'll look at it again.`,
  },
  otro: { es: 'No se pudo bajar', en: "Couldn't be downloaded" },
})

/** El detalle que queda en el historial de un tema que solo llegó en archivos que no eran música (lo anota core/sockseek/tanda.ts). */
export const detalleNoMusica = (): string => T.detalleNoMusica
/** ¿Ese detalle del historial (guardado en el idioma de ese momento) dice que lo que llegó no era música? */
export const eraNoMusica = (detalle: string | null | undefined): boolean => !!detalle && Object.values(enCadaIdioma(() => T.detalleNoMusica)).includes(detalle)

/**
 * Bajó (o «ya estaba», en la carpeta de trabajo) y todavía no se pudo pasar a tu carpeta: no llegó. Lo decide un solo lugar: hasta el
 * 25/12 cada pantalla lo miraba por su cuenta y un «ya estaba» sin pasar figuraba como llegado en unas y en otras no (E211).
 */
/** De los bajados, los que ya estaban y nunca se habían avisado (de-antes.ts): «(3 ya habían llegado antes del corte)». El corte se nombra solo si se sabe. */
export const fraseDeAntes = (deAntes: number, bajados: number, porCorte: boolean) => TA.deAntes(deAntes, deAntes === bajados, porCorte)
const TA = textos({
  deAntes: {
    es: (k: number, todos: boolean, corte: boolean) => `(${todos ? (k === 1 ? 'ya había llegado' : 'ya habían llegado') : cant(k, 'ya había llegado', 'ya habían llegado')} antes${corte ? ' del corte' : ''})`,
    en: (k: number, todos: boolean, corte: boolean) => `(${todos ? '' : `${num(k)} `}had already arrived ${corte ? 'before it was cut off' : 'earlier'})`,
  },
})
export const faltaPasar = (t: Pick<TrackProgress, 'state' | 'sinPasar'>) => !!t.sinPasar && (t.state === 'bajado' || t.state === 'yaEstaba')

/** Llegó, pero solo en calidad falsa, o no apareció una copia mejor que la tuya. */
export const sinValor = (t: Pick<TrackProgress, 'calidad'>) => t.calidad?.estado === 'soloFalsa' || t.calidad?.estado === 'sinMejor'
/** «1 para que escuches», y qué quiere decir. */
export const fraseEscuchar = (k: number): string => T.escuchar(k)
export const escucharTip = (): string => T.escucharTip
/** Lo que se agrega si de ese tema quedó otra copia sin poder mirar ('' si no quedó ninguna). */
export const fraseOtraSinMirar = (c: TrackProgress['calidad']): string => (c?.otraSinMirar == null ? '' : T.otraSinMirar(c.otraSinMirar))
/** Quedó en la Bandeja para que lo escuches (puede ser otra mezcla que la tuya): terminó, pero no es un bajado ni una falta. */
export const paraEscuchar = (t: Pick<TrackProgress, 'calidad'>) => t.calidad?.estado === 'paraEscuchar'
/** Todavía no se sabe si sirve: se está revisando, llegó trucho y espera otra fuente. */
const revisando = (t: Pick<TrackProgress, 'calidad'>) => t.calidad?.estado === 'revisando' || t.calidad?.estado === 'trucho' || t.calidad?.estado === 'otraFuente'

/** Bajó y todavía no se sabe si sirve: se revisa, espera otra fuente, o bajó con la carpeta entera de un disco y falta revisarlo. */
export const sinSaber = (t: Pick<TrackProgress, 'state' | 'calidad' | 'faltaRevisar'>) => (t.state === 'bajado' || t.state === 'yaEstaba') && (!!t.faltaRevisar || revisando(t))

type ParaContar = Pick<TrackProgress, 'state' | 'calidad' | 'faltaRevisar' | 'sinPasar' | 'sacado'>
/** Está en tu carpeta y sirve: llegó ahora, o ya había llegado en otra pasada de la misma lista («ya estaba»). */
export const yaLlego = (t: ParaContar) => (t.state === 'bajado' || t.state === 'yaEstaba') && !t.sacado && !faltaPasar(t) && !sinSaber(t) && !sinValor(t) && !paraEscuchar(t)
/** Llegó en esta pasada: lo que cuentan el resumen y el Historial (tanda.ts), donde cada pasada anota solo lo suyo. */
export const llegoBien = (t: ParaContar) => t.state === 'bajado' && yaLlego(t)

/**
 * «Llegaron N de M», de la lista que baja: la única cuenta (D254). La usan la pastilla de arriba, el renglón de Buscar, el avance y la solapa
 * Llegaron de Bajando, y lo que ve PAILA (enlace-armar.ts). Lo que sacaste de la lista no cuenta. Hasta el 30/12 el menú y PAILA contaban
 * también lo que terminó mal («7 de 12» con 3 llegados), y el número no era el de ninguna otra pantalla.
 */
export const avanceDe = (tracks: ParaContar[]): { llegaron: number; total: number } => ({ llegaron: tracks.filter(yaLlego).length, total: tracks.filter((t) => !t.sacado).length })

/**
 * Cuántos temas de una lista terminada no se consiguieron: nadie lo tenía, no se pudo bajar, solo llegó trucho o no había uno mejor que
 * el tuyo. Es la única cuenta: la usan la barra, el renglón de la lista, el Historial y el aviso de PAILA. Hasta el 26/12 la barra, el
 * renglón y PAILA dejaban afuera lo que llegó y no sirvió, y decían 1 donde Bajando y el Historial decían 3.
 */
export const noConseguidosDe = (r: { noEncontrados?: number; noSePudieron?: number; soloFalsa?: number; sinMejor?: number }): number =>
  (r.noEncontrados ?? 0) + (r.noSePudieron ?? 0) + (r.soloFalsa ?? 0) + (r.sinMejor ?? 0)

/** ¿Terminó mal, sin remedio por ahora? Lo que se está revisando o espera otra fuente sigue en curso. */
export function terminoMal(t: Pick<TrackProgress, 'state' | 'calidad'>): boolean {
  if (revisando(t)) return false
  return t.state === 'noEncontrado' || t.state === 'fallo' || sinValor(t)
}

/** Lo que dice sockseek cuando alguien lo tiene, pero en otra calidad o con otra duración (la 3.1 y la 4.0). */
const OTRA_CALIDAD = new Set(['NoSuitableFileFound', 'NoMatchingResults'])
/** El motivo de un tema elegido a mano que no llegó: esa persona ya no estaba (core/sockseek/continua.ts). */
export const ELEGIDA_SE_FUE = 'ElegidaSeFue'
/** Empezó o esperó turno y no terminó de llegar: esa misma se puede pedir de nuevo. */
export const ELEGIDA_SE_CORTO = 'ElegidaSeCorto'
/** No se llegó a pedir (el índice de la lista estaba tomado): tampoco es culpa de esa persona. */
export const ELEGIDA_NO_SE_PIDIO = 'ElegidaNoSePidio'
const NO_LLEGO_LA_ELEGIDA = new Set([ELEGIDA_SE_FUE, ELEGIDA_SE_CORTO, ELEGIDA_NO_SE_PIDIO])
/** Terminó en «lo tienen, pero no como lo pediste»: se puede mirar qué versiones hay y elegir una (E185). También lo que ya se eligió y no llegó, o era trucho. */
export const sePuedeElegir = (t: Pick<TrackProgress, 'state' | 'motivo' | 'calidad' | 'elegido'>) => (t.state === 'noEncontrado' && OTRA_CALIDAD.has(t.motivo ?? '') && !t.calidad) || (t.state === 'fallo' && NO_LLEGO_LA_ELEGIDA.has(t.motivo ?? '')) || (!!t.elegido && sinValor(t))
/** Lo elegido que no se vuelve a ofrecer: esa persona no lo tenía, o era trucho. Lo que se cortó, sí. */
export const yaNoSirve = (t: Pick<TrackProgress, 'state' | 'motivo' | 'calidad' | 'elegido'>) => !!t.elegido && ((t.state === 'fallo' && t.motivo === ELEGIDA_SE_FUE) || sinValor(t))

/** El motivo, en palabras (el mismo texto agrupa): el detalle del propio tema, o uno de los de siempre. */
export function motivoDe(t: Pick<TrackProgress, 'state' | 'detail' | 'calidad'>): string {
  if (t.calidad?.estado === 'soloFalsa') return t.calidad.motivo === 'noEsMusica' ? T.soloNoMusica : t.calidad.motivo === 'otraVersion' ? T.soloOtra : T.soloFalsa
  if (t.calidad?.estado === 'sinMejor') return T.sinMejor
  return t.detail?.trim() || (t.state === 'noEncontrado' ? T.nadie : T.otro)
}

export interface GrupoMal { motivo: string; temas: TrackProgress[] }

/** Lo que sigue en curso (en el orden de siempre) y lo que terminó mal, agrupado por motivo (el grupo más grande primero). */
export function separarEnCurso(tracks: TrackProgress[]): { siguen: TrackProgress[]; mal: GrupoMal[]; nMal: number } {
  const siguen: TrackProgress[] = [], por = new Map<string, TrackProgress[]>()
  for (const t of tracks) {
    if (!terminoMal(t)) { siguen.push(t); continue }
    const m = motivoDe(t)
    por.set(m, [...(por.get(m) ?? []), t])
  }
  const mal = [...por].map(([motivo, temas]) => ({ motivo, temas })).sort((a, b) => b.temas.length - a.temas.length)
  return { siguen, mal, nMal: mal.reduce((n, g) => n + g.temas.length, 0) }
}

/** El motivo de un tema que no se pudo buscar de verdad: no es «nadie lo tiene», se vuelve a buscar (core/sockseek/busqueda-valida.ts). */
export const NO_SE_PUDO_BUSCAR = 'NoSePudoBuscar'
export const noSePudoBuscar = (t: Pick<TrackProgress, 'state' | 'motivo'>) => t.state === 'fallo' && t.motivo === NO_SE_PUDO_BUSCAR
