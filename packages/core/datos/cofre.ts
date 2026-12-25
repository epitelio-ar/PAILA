// Guardar una clave (de un servicio de internet, o la contraseña de Soulseek) cifrada con la cuenta del sistema: en Windows la
// cifra Windows, en Mac el Llavero. Usa las funciones nuevas de Electron (`encryptStringAsync`, `decryptStringAsync`,
// `isAsyncEncryptionAvailable`): las de antes (`encryptString`, `decryptString`, `isEncryptionAvailable`) avisan que se van en
// Electron 45 y Electron 46 las saca (pendiente C8b, 14/12/2026). Lo cifrado con las de antes se abre igual con las nuevas.
// Cómo queda guardado: `dpapi:<base64>`. **Nunca sin cifrar** (E153, 22/12/2026): si el sistema no deja cifrar, `sellar` devuelve
// null y quien la llama no escribe nada en el disco (la clave vale en memoria hasta cerrar el programa, y la pantalla lo dice).
// Hasta esa fecha se guardaba `plano:<texto>`: lo que quedó así se abre igual; si ahora se puede cifrar, `abrir` devuelve cómo
// guardarlo cifrado, y si no, pide sacarlo del disco (`sacar`). Si el sistema avisa que conviene volver a cifrar (cambió la
// llave), `abrir` devuelve también cómo guardarla de nuevo.
// Ojo: las funciones de Electron solo andan después de «ready» (antes, «no se puede cifrar» y abrir falla): se abre después.
// No importa Electron: recibe la caja del sistema (`safeStorage`), así se prueba sin abrir la app (tests/cofre.test.ts).

/** Lo que usa de `safeStorage` de Electron. */
export interface CajaDelSistema {
  isAsyncEncryptionAvailable(): Promise<boolean>
  encryptStringAsync(texto: string): Promise<Buffer>
  decryptStringAsync(cifrado: Buffer): Promise<{ result: string; shouldReEncrypt: boolean }>
}

const CIFRADO = 'dpapi:'
/** Como se guardaba, hasta el 22/12/2026, lo que no se podía cifrar. Ya no se escribe nunca: solo se lee para sacarlo. */
const PLANO = 'plano:'

/** ¿Se puede cifrar? Si la caja falla al preguntar, no. */
export async function sePuedeCifrar(caja: CajaDelSistema): Promise<boolean> {
  try { return await caja.isAsyncEncryptionAvailable() } catch { return false }
}

/**
 * ¿Se puede cifrar?, al arrancar. En Mac preguntarlo ya abre el Llavero, y con una versión nueva de PAILA la Mac muestra un cartel
 * pidiendo permiso (sin contestarlo, PAILA no terminaba de cerrar: 25/12/2026). Sin nada guardado no se pregunta y se da por bueno:
 * si al guardar una clave no se puede cifrar, `guardarSellado` lo dice. En Windows se pregunta siempre: no muestra nada.
 */
export async function cifraAlArrancar(caja: CajaDelSistema, guardado: (string | null | undefined)[], plataforma: string = process.platform): Promise<boolean> {
  return plataforma === 'darwin' && !guardado.some(Boolean) ? true : sePuedeCifrar(caja)
}

/**
 * Cómo se guarda un texto: cifrado. null: no se pudo cifrar (el sistema no deja, o falló): **no hay nada para guardar**, y quien
 * llama borra lo que hubiera guardado de antes y se queda con el texto solo en memoria.
 */
export async function sellar(caja: CajaDelSistema, texto: string): Promise<string | null> {
  if (!(await sePuedeCifrar(caja))) return null
  try { return CIFRADO + (await caja.encryptStringAsync(texto)).toString('base64') } catch { return null }
}

/**
 * Lo abierto: el texto (null si no hay, o no se pudo abrir) y qué hacer con lo guardado: `guardarDeNuevo` (cómo guardarlo
 * ahora) o `sacar` (estaba sin cifrar y no se puede cifrar: se saca del disco y `valor` vale en memoria por esta vez).
 * `pidioCifrar`: el sistema pidió volver a cifrarlo (cambió la llave), se haya podido o no.
 */
export interface Abierto { valor: string | null; guardarDeNuevo?: string; sacar?: true; pidioCifrar?: true }

/** Abre lo guardado por `sellar` (o por la versión de antes, que guardaba igual o, sin cifrado, `plano:`). */
export async function abrir(caja: CajaDelSistema, guardado: string | null | undefined): Promise<Abierto> {
  if (!guardado) return { valor: null }
  if (guardado.startsWith(PLANO)) {
    const valor = guardado.slice(PLANO.length)
    // estaba sin cifrar porque antes no se podía: si ahora se puede, se cifra; si no, no queda en el disco
    const s = await sellar(caja, valor)
    return s ? { valor, guardarDeNuevo: s } : { valor, sacar: true }
  }
  if (!guardado.startsWith(CIFRADO)) return { valor: null }
  try {
    const r = await caja.decryptStringAsync(Buffer.from(guardado.slice(CIFRADO.length), 'base64'))
    if (!r.shouldReEncrypt) return { valor: r.result }
    const s = await sellar(caja, r.result)
    return s ? { valor: r.result, guardarDeNuevo: s, pidioCifrar: true } : { valor: r.result, pidioCifrar: true } // no se pudo volver a cifrar: queda como estaba (cifrado)
  } catch {
    return { valor: null } // otra cuenta de Windows, o se rompió: como si no hubiera clave (la pantalla la pide de nuevo)
  }
}

/** Dónde queda guardado lo sellado: un ajuste de la base, un campo de napia.json. */
export interface LugarSellado {
  leer(): string | null | undefined
  guardar(sellado: string): void
  sacar(): void
}

/**
 * Abre lo guardado y deja el disco como tiene que quedar: lo vuelve a guardar si hace falta (cambió la llave, o estaba sin
 * cifrar y ahora se puede) y, si estaba sin cifrar y no se puede cifrar, lo saca. `soloMemoria`: el valor ya no está en el
 * disco, vale hasta cerrar el programa (la pantalla lo avisa).
 */
export async function abrirGuardado(caja: CajaDelSistema, g: LugarSellado): Promise<{ valor: string | null; soloMemoria: boolean }> {
  const r = await abrir(caja, g.leer())
  // si no se pudo escribir (el disco, la base), lo abierto vale igual: el valor no se pierde por eso
  try { if (r.guardarDeNuevo) g.guardar(r.guardarDeNuevo); else if (r.sacar) g.sacar() } catch { /* queda como estaba guardado */ }
  return { valor: r.valor, soloMemoria: !!r.sacar }
}

/**
 * Guarda un texto sellado. false: no se pudo cifrar, así que no se guardó, y tampoco queda lo que hubiera de antes (volvería
 * solo al abrir el programa de nuevo): el texto vale solo en memoria.
 */
export async function guardarSellado(caja: CajaDelSistema, g: LugarSellado, texto: string): Promise<boolean> {
  const s = await sellar(caja, texto)
  if (s) g.guardar(s); else g.sacar()
  return !!s
}
