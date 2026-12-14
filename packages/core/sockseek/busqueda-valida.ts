// NAPIA: «Nadie lo tiene» solo si la búsqueda llegó entera (14/12/2026). El autor vio «Nadie lo tiene compartido» en 5 temas y
// desconfió; repetidas las búsquedas, esos 5 no estaban de verdad (docs/pruebas/napia-nadie-lo-tiene-2026-12-14.md), pero un tema
// podía quedar así aunque la búsqueda no hubiera servido. Ahora:
// - sockseek 3.1.0-napia.10 dice SearchIncomplete si volvió vacía mientras se perdían respuestas (el freno descartaba pedidos de
//   conexión) o sin conexión, y NoMatchingResults («lo tienen, pero no así») si alguien contestó con el tema en otra calidad;
// - lo que se estaba buscando cuando se cortó la conexión, Soulseek pidió esperar o el router se trabó (progress.ts,
//   `busquedaDudosa`) y volvió vacío tampoco cuenta.
// Esos temas quedan «No se pudo buscar ahora» (fallo, motivo NO_SE_PUDO_BUSCAR): la lista los vuelve a buscar (continua.ts), no
// van a la búsqueda a fondo (otra-vuelta.ts) ni a la marca «No está en Soulseek» de PAILA (solo va lo `noEncontrado`).
// Acá está también cómo termina cualquier tema que no bajó, según lo que dice sockseek (FAILURES, `terminoSinBajar`; lo usa
// progress.ts). Tests: tests/napia-nadie-lo-tiene.test.ts.
import type { TrackProgress, TrackState } from '@paila/shared/napia'
import { textos } from '@paila/shared/idioma'

const T = textos({
  nadieLoTiene: { es: 'Nadie lo tiene compartido (o con otro nombre).', en: 'Nobody is sharing it (or it has another name).' },
  otraCalidad: { es: 'Lo tienen, pero no en la calidad pedida o con otra duración.', en: 'Someone has it, but not in the quality you asked for, or with a different length.' },
  nombreMalo: { es: 'El nombre no sirve para buscar: revisalo en la lista.', en: 'The name doesn\'t work for searching: check it in the list.' },
  nadieConecta: { es: 'Lo encontró, pero no se pudo conectar con ninguno de los que lo tienen.', en: 'Found it, but couldn\'t connect to anyone who has it.' },
  enCola: {
    es: (n: number) => n > 1 ? `Lo encontró en ${n} personas, pero ninguna empezó a mandarlo: tienen gente en cola antes. Probá más tarde.` : 'Lo encontró, pero quien lo tiene no empezó a mandarlo: tiene gente en cola antes. Probá más tarde.',
    en: (n: number) => n > 1 ? `Found it with ${n} people, but none of them started sending it: they have others queued first. Try again later.` : "Found it, but the person who has it didn't start sending it: they have others queued first. Try again later.",
  },
  seCorto: { es: 'Lo encontró, pero se cortó varias veces. Probá más tarde.', en: 'Found it, but the download dropped several times. Try again later.' },
  pideNoCompartir: {
    es: (f: string) => `Soulseek pide no compartir lo que dice «${f}», y algunos lo esconden.`,
    en: (f: string) => `Soulseek asks people not to share anything that says “${f}”, and some hide it.`,
  },
  noSePudo: { es: 'No se pudo bajar.', en: 'Couldn\'t download it.' },
  sockseekDice: { es: (r: string) => `No se pudo bajar (sockseek dice: ${r}).`, en: (r: string) => `Couldn't download it (sockseek says: ${r}).` },
  noSePudoBuscar: { es: 'No se pudo buscar ahora (se cortó la conexión o se perdieron respuestas): se reintenta.', en: "Couldn't search right now (the connection dropped or answers were lost): it will be retried." },
})

/** El motivo de un tema que no se pudo buscar de verdad: no es «nadie lo tiene», se vuelve a buscar. */
export const NO_SE_PUDO_BUSCAR = 'NoSePudoBuscar'
export const noSePudoBuscar = (t: TrackProgress) => t.state === 'fallo' && t.motivo === NO_SE_PUDO_BUSCAR

/**
 * Si una búsqueda que terminó con `reason` (el failureReason de sockseek) no vale como respuesta, deja el tema «No se pudo buscar
 * ahora» y devuelve true. `dudosa`: se estaba buscando cuando se cortó la conexión o Soulseek pidió esperar.
 */
function sinBusquedaValida(t: TrackProgress, reason: string, dudosa: boolean): boolean {
  if (reason !== 'SearchIncomplete' && !(reason === 'NoSearchResults' && dudosa)) return false
  Object.assign(t, { state: 'fallo', percent: null, motivo: NO_SE_PUDO_BUSCAR, detail: T.noSePudoBuscar })
  return true
}

/** Por qué no se pudo, como lo dice sockseek (failureReason) → en el idioma de la pantalla y si cuenta como "no se encontró". */
const FAILURES: Record<string, [TrackState, () => string]> = {
  NoSearchResults: ['noEncontrado', () => T.nadieLoTiene],
  NoSuitableFileFound: ['noEncontrado', () => T.otraCalidad],
  NoMatchingResults: ['noEncontrado', () => T.otraCalidad], // lo mismo, como lo dice sockseek 4.0
  InvalidSearchString: ['noEncontrado', () => T.nombreMalo],
  AllDownloadsFailed: ['fallo', () => T.nadieConecta],
  OutOfDownloadRetries: ['fallo', () => T.seCorto],
}

/**
 * La frase de la lista del servidor (aviso excluded_phrases) que está en el nombre del tema, o null. Se compara como los programas
 * que la respetan: sin mayúsculas, la frase dentro del texto. El 10/12 eran 6 ("bryan adams", "village people"…) y no frenan
 * mucho (muchos usuarios igual muestran esos archivos): solo se avisa en el tema que no se consiguió, no se deja de buscarlo.
 * Lo que de verdad deja en cero ("gorillaz", "prince" con "purple rain") lo descarta el servidor sin decirlo: eso lo arregla el
 * comodín de sockseek (--wildcard-retry, args.ts).
 */
export function fraseEn(texto: string, frases: string[]): string | null {
  const t = texto.toLowerCase()
  return frases.find((f) => f.trim() && t.includes(f.toLowerCase().trim())) ?? null
}

/**
 * Lo que pasó con los intentos de un tema (progress.ts, de los download_failed): `cola`, de quiénes no llegó a empezar nada
 * (StaleDownloadException: el otro lo tenía en su cola y no empezó a mandarlo); `otros`, cuántos intentos fallaron de otra forma.
 * Con todo en cola, «no se pudo conectar» era mentira (Los Gardelitos, 14/12: una sola persona, 20 en cola, sin lugar libre).
 */
export interface FallosTema { cola: Set<string>; otros: number }
export const esCola = (error: string) => /stale/i.test(error)

/**
 * Cómo termina un tema que sockseek dio por fallido (`reason`: su failureReason): el estado, el motivo y lo que se lee en la
 * pantalla, con el aviso si su nombre tiene una frase que Soulseek pide no compartir (`frases`). `dudosa`: como arriba.
 */
export function terminoSinBajar(t: TrackProgress, reason: string, dudosa: boolean, frases: string[], fallos?: FallosTema) {
  if (sinBusquedaValida(t, reason, dudosa)) return
  const known = FAILURES[reason]
  t.state = known?.[0] ?? 'fallo'; t.percent = null; t.motivo = reason || null
  t.detail = known ? known[1]() : reason && reason !== 'None' ? T.sockseekDice(reason) : T.noSePudo
  if (reason === 'AllDownloadsFailed' && fallos?.cola.size && !fallos.otros) t.detail = T.enCola(fallos.cola.size)
  const frase = fraseEn(`${t.artist} ${t.title}`, frases)
  if (frase) t.detail = `${t.detail} ${T.pideNoCompartir(frase)}`
}
