// NAPIA, lo que dice el servidor de sockseek (servidor.ts): qué significa un renglón de su registro (hechoDe) y su estado de la
// conexión con Soulseek (adentroDe, para el vigía del router trabado sin abrir conexiones: bajada real del 14/12). Lo puro, sin
// procesos ni red. Tests: tests/napia-servidor.test.ts.
/** Un renglón del registro del servidor: «2026-12-13 18:59:14 [error] [soulseek] mensaje» (la fecha puede faltar). */
const RENGLON = /^(?:\d{4}-\d\d-\d\d \d\d:\d\d:\d\d )?\[(trace|debug|info|warn|error|critical)\] \[([a-z.]+)\] (.*)$/
/** Lo que se reconoce: de qué parte del servidor viene y cómo EMPIEZA el mensaje (los de sockseek: SoulseekClientManager.cs y EngineSupervisor.cs). */
const HECHOS: [Exclude<ReturnType<typeof hechoDe>, null>, string, RegExp][] = [
  ['echado', 'soulseek', /^Soulseek server kicked this client\b/],
  ['corte', 'soulseek', /^Connection lost\. Retrying in /],
  ['reconecto', 'soulseek', /^Reconnected successfully\./],
  ['entra', 'soulseek', /^Logging in as /],
  ['permanente', 'soulseek', /^Permanent Soulseek error\b/],
  ['motor', 'daemon', /^Engine instance failed\b/],
  ['limite', 'soulseek', /^Search rate limit\b/i],
  ['limite', 'jobs', /^Search rate limit\b/i],
]
/**
 * Qué dice una línea del registro del servidor (las mismas que cuenta scripts/conexion-larga.ts). Solo un renglón con la forma del
 * registro y el mensaje que EMPIEZA con la frase de sockseek: nunca por una frase en cualquier lado del renglón, que podría venir
 * de afuera (el nombre de un archivo o de un usuario de Soulseek; revisión del 13/12, M5).
 */
export function hechoDe(linea: string): 'echado' | 'corte' | 'reconecto' | 'entra' | 'motor' | 'permanente' | 'limite' | null {
  const m = RENGLON.exec(linea.trimEnd())
  if (!m) return null
  const [, , parte, mensaje] = m
  return HECHOS.find(([, p, re]) => p === parte && re.test(mensaje))?.[0] ?? null
}

/** Lo que contesta /api/server/status de la conexión con Soulseek (EngineSupervisor.GetStatus de sockseek; con o sin mayúscula). */
export type EstadoApi = { soulseekClient?: { isReady?: boolean; flags?: string[]; state?: string }; SoulseekClient?: { IsReady?: boolean; Flags?: string[]; State?: string } } | null

/**
 * ¿El servidor está adentro de Soulseek? Para el vigía del router trabado (router.ts, vigiaConexion) sin abrir una conexión nueva
 * a Soulseek cada 5 s (~720 por hora: bajada real del 14/12). true: adentro; false: se cortó o está volviendo a entrar después de
 * haber estado adentro; null: no se sabe (todavía no entró, porque entra con el primer trabajo, o está entrando por primera vez):
 * esa vuelta no cuenta. `yaEntro`: estuvo adentro alguna vez desde que se prendió.
 */
export function adentroDe(st: EstadoApi, yaEntro: boolean): boolean | null {
  const c = st?.soulseekClient, C = st?.SoulseekClient
  if (!c && !C) return null
  if ((c?.isReady ?? C?.IsReady) === true) return true
  const flags = c?.flags ?? C?.Flags ?? String(c?.state ?? C?.State ?? '').split(/,\s*/)
  if (flags.some((f) => f === 'Disconnected' || f === 'Disconnecting')) return false
  if (flags.some((f) => f === 'Connecting' || f === 'LoggingIn' || f === 'Connected')) return yaEntro ? false : null
  return null
}
