// NAPIA: la cuenta de Soulseek en el texto de un sockseek.conf (E153, 22/12/2026). Lo usa el guardián de la cuenta (cuenta.ts).
// Hay dos lecturas, a propósito:
// - la de NAPIA (`leerCuenta`), estricta: solo lo que NAPIA sabe mover y volver a escribir igual (las líneas `user`/`username` y
//   `pass`/`password` de arriba del primer [perfil], con finales de línea LF o CRLF). `sacarClave` saca justo esas líneas;
// - la de sockseek (`comoSockseek`), como la lee el programa de verdad (ConfigManager.ParseConfigFile, 3.1.0): también corta las
//   líneas por un `\r` suelto, lo de un `[default]` más abajo es lo mismo que lo de arriba, y la cuenta puede venir como
//   `login = usuario;contraseña` (o `l = …`) o ser una al azar del propio sockseek (`random-login`).
// Cuando las dos no dan lo mismo (`enConf().rara`), NAPIA sabe que HAY una cuenta en el archivo pero no la toca: no la pasa al
// cofre, no le saca nada, no inventa otra y no manda nada por el ambiente. La usa sockseek, como siempre.

const PERFIL = /^\s*\[.+\]\s*$/

/**
 * La cuenta que dice el texto de un sockseek.conf, como la lee NAPIA: solo las líneas de arriba del primer [perfil]; vale la
 * última de cada una (`user`/`username`, `pass`/`password`), sin espacios en las puntas ni el par de comillas de afuera.
 */
export function leerCuenta(text: string): { usuario: string | null; clave: string | null } {
  let usuario = '', clave = ''
  for (const cruda of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (PERFIL.test(cruda)) break
    const m = cruda.trim().match(/^([\w-]+)\s*=\s*(.*)$/)
    if (!m) continue
    const valor = m[2].trim().replace(/^"(.*)"$/, '$1')
    if (/^(user|username)$/i.test(m[1])) usuario = valor
    else if (/^(pass|password)$/i.test(m[1])) clave = valor
  }
  return { usuario: usuario || null, clave: clave || null }
}

/**
 * El mismo texto sin las líneas de la contraseña de arriba del primer [perfil]. Lo demás queda igual, letra por letra: el BOM,
 * los finales de línea (CRLF o LF), los comentarios, el usuario y lo que diga cada perfil. La línea se saca entera: sockseek no
 * arranca con un `password =` vacío.
 */
export function sacarClave(text: string): string {
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : ''
  let arriba = true
  return bom + (text.slice(bom.length).match(/[^\n]*\n|[^\n]+$/g) ?? []).filter((linea) => {
    if (arriba && PERFIL.test(linea)) arriba = false
    return !(arriba && /^\s*(pass|password)\s*=/i.test(linea))
  }).join('')
}

/** La cuenta del mismo texto como la lee sockseek (el perfil `default`: lo de arriba y lo de cada `[default]`). */
export function comoSockseek(text: string): { usuario: string | null; clave: string | null; azar: boolean } {
  let perfil = 'default', usuario = '', clave = '', azar = false
  for (const cruda of text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/)) {
    const linea = cruda.trim()
    if (!linea || linea.startsWith('#')) continue
    if (linea.startsWith('[') && linea.endsWith(']')) { perfil = linea.slice(1, -1); continue }
    const igual = linea.indexOf('=')
    if (perfil !== 'default' || igual <= 0) continue
    const nombre = linea.slice(0, igual).trim().toLowerCase()
    let valor = linea.slice(igual + 1).trim()
    if (valor.length >= 2 && valor.startsWith('"') && valor.endsWith('"')) valor = valor.slice(1, -1)
    if (nombre === 'user' || nombre === 'username') usuario = valor
    else if (nombre === 'pass' || nombre === 'password') clave = valor
    else if (nombre === 'l' || nombre === 'login') { const corte = valor.indexOf(';'); usuario = corte < 0 ? valor : valor.slice(0, corte); clave = corte < 0 ? '' : valor.slice(corte + 1) }
    else if (nombre === 'rl' || nombre === 'random-login') azar = !/^(false|0|no)$/i.test(valor)
  }
  return { usuario: usuario || null, clave: clave || null, azar }
}

/** Lo que NAPIA sabe de la cuenta escrita en una config de sockseek. */
export interface CuentaEnConf {
  /** La cuenta que NAPIA puede leer y mover (la lectura estricta); null: falta esa parte. */
  usuario: string | null
  clave: string | null
  /** Hay usuario / hay contraseña para sockseek, los lea NAPIA igual o no. */
  hayUsuario: boolean
  hayClave: boolean
  /** Hay una contraseña escrita en el archivo (no es la cuenta al azar del propio sockseek, que no escribe ninguna). */
  claveEscrita: boolean
  /** sockseek lee ahí una cuenta que NAPIA no lee igual: no se mueve, no se le saca nada y no se inventa otra. */
  rara: boolean
}

export function enConf(text: string | null): CuentaEnConf {
  const mia = leerCuenta(text ?? ''), suya = comoSockseek(text ?? '')
  return {
    usuario: mia.usuario, clave: mia.clave,
    hayUsuario: !!(mia.usuario || suya.usuario || suya.azar), hayClave: !!(mia.clave || suya.clave || suya.azar), claveEscrita: !!(mia.clave || suya.clave),
    rara: suya.azar || suya.usuario !== mia.usuario || suya.clave !== mia.clave,
  }
}

// En Mac la contraseña va sin cifrar en el archivo de la cuenta, en los datos de NAPIA (el autor, 25/12/2026: sin carteles del Llavero).
// Lleva una marca, así nunca se confunde con una sellada (`dpapi:…`, datos/cofre.ts) ni se la quiere abrir como si lo fuera.
const EN_CLARO = 'texto:'
export const enClaro = (clave: string): string => EN_CLARO + clave
/** null: no está en claro (la selló otro sistema, o se rompió). */
export const deClaro = (guardada: string): string | null => (guardada.startsWith(EN_CLARO) ? guardada.slice(EN_CLARO.length) || null : null)
