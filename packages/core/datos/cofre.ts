// Guardar una clave (de un servicio de internet) cifrada con la cuenta del sistema: en Windows la cifra Windows, en Mac el
// Llavero. Usa las funciones nuevas de Electron (`encryptStringAsync`, `decryptStringAsync`, `isAsyncEncryptionAvailable`):
// las de antes (`encryptString`, `decryptString`, `isEncryptionAvailable`) avisan que se van en Electron 45 y Electron 46 las
// saca (pendiente C8b, 14/12/2026). Lo cifrado con las de antes se abre igual con las nuevas.
// Cómo queda guardado (igual que antes, para que lo ya guardado siga andando): `dpapi:<base64>` si se pudo cifrar, `plano:<texto>`
// si el sistema no deja cifrar (raro: Linux sin llavero). Si el sistema avisa que conviene volver a cifrar (cambió la llave) o
// la clave estaba sin cifrar y ahora se puede, `abrir` devuelve también cómo guardarla de nuevo.
// No importa Electron: recibe la caja del sistema (`safeStorage`), así se prueba sin abrir la app (tests/cofre.test.ts).

/** Lo que usa de `safeStorage` de Electron. */
export interface CajaDelSistema {
  isAsyncEncryptionAvailable(): Promise<boolean>
  encryptStringAsync(texto: string): Promise<Buffer>
  decryptStringAsync(cifrado: Buffer): Promise<{ result: string; shouldReEncrypt: boolean }>
}

const CIFRADO = 'dpapi:'
const PLANO = 'plano:'

/** ¿Se puede cifrar? Si la caja falla al preguntar, no. */
export async function sePuedeCifrar(caja: CajaDelSistema): Promise<boolean> {
  try { return await caja.isAsyncEncryptionAvailable() } catch { return false }
}

/** Cómo se guarda un texto: cifrado si se puede, si no tal cual (con su marca). */
export async function sellar(caja: CajaDelSistema, texto: string): Promise<string> {
  if (await sePuedeCifrar(caja)) {
    try { return CIFRADO + (await caja.encryptStringAsync(texto)).toString('base64') } catch { /* no se pudo: queda sin cifrar */ }
  }
  return PLANO + texto
}

/** Lo abierto: el texto (null si no hay, o no se pudo abrir) y, si conviene, cómo guardarlo de nuevo. */
export interface Abierto { valor: string | null; guardarDeNuevo?: string }

/** Abre lo guardado por `sellar` (o por la versión de antes, que guardaba igual). */
export async function abrir(caja: CajaDelSistema, guardado: string | null | undefined): Promise<Abierto> {
  if (!guardado) return { valor: null }
  if (guardado.startsWith(PLANO)) {
    const valor = guardado.slice(PLANO.length)
    // estaba sin cifrar porque antes no se podía: si ahora se puede, se cifra
    if (await sePuedeCifrar(caja)) { const s = await sellar(caja, valor); if (s.startsWith(CIFRADO)) return { valor, guardarDeNuevo: s } }
    return { valor }
  }
  if (!guardado.startsWith(CIFRADO)) return { valor: null }
  try {
    const r = await caja.decryptStringAsync(Buffer.from(guardado.slice(CIFRADO.length), 'base64'))
    if (!r.shouldReEncrypt) return { valor: r.result }
    const s = await sellar(caja, r.result)
    return { valor: r.result, guardarDeNuevo: s }
  } catch {
    return { valor: null } // otra cuenta de Windows, o se rompió: como si no hubiera clave (la pantalla la pide de nuevo)
  }
}
