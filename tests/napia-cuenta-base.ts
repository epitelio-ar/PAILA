// Lo que comparten los tests de la cuenta de Soulseek (E153; core/sockseek/cuenta.ts): una caja de mentira (como la de
// tests/cofre.test.ts) y un «disco» en memoria con la config de sockseek, el archivo de la cuenta y lo apartado. `otraVez()` es
// cerrar NAPIA y abrirla de nuevo con el mismo disco. Todo lo que puede fallar se prende y se apaga desde `disco`.
import type { CajaDelSistema } from '@paila/core/datos/cofre'
import { CuentaNapia, VAR_CLAVE, VAR_USUARIO, type CuentaGuardada } from '@paila/core/sockseek/cuenta'
import { readConfig } from '@paila/core/sockseek/config'

/**
 * Una caja de mentira: «cifra» dando vuelta el texto, con el nombre de su llave adelante. `llave`: otra llave (otro Windows) no
 * abre lo de esta; `noCifra`: dice que puede y falla; `falla`: no abre nada; `cambia`: lo que abre no es lo que cifró;
 * `vieja`: también abre lo de esa llave de antes, pidiendo volver a cifrar (como Electron cuando cambia la llave).
 */
export function caja(o: { puede?: boolean; falla?: boolean; noCifra?: boolean; cambia?: boolean; llave?: string; vieja?: string } = {}): CajaDelSistema {
  const marca = `${o.llave ?? 'K1'}:`, vieja = o.vieja ? `${o.vieja}:` : null
  return {
    isAsyncEncryptionAvailable: async () => o.puede ?? true,
    encryptStringAsync: async (t) => { if (o.noCifra) throw new Error('no cifra'); return Buffer.from(marca + [...t].reverse().join(''), 'utf8') },
    decryptStringAsync: async (b) => {
      const s = b.toString('utf8')
      const con = s.startsWith(marca) ? marca : vieja && s.startsWith(vieja) ? vieja : null
      if (o.falla || !con) throw new Error('otra llave')
      return { result: [...s.slice(con.length)].reverse().join('') + (o.cambia ? '?' : ''), shouldReEncrypt: con === vieja }
    },
  }
}

/** Una caja que no se puede ni tocar: donde la cuenta va por el archivo (o en una NAPIA de prueba), el cofre no se usa. */
export const cajaProhibida: CajaDelSistema = {
  isAsyncEncryptionAvailable: async () => { throw new Error('no se toca el cofre') },
  encryptStringAsync: async () => { throw new Error('no se toca el cofre') },
  decryptStringAsync: async () => { throw new Error('no se toca el cofre') },
}

export const CONF = '\uFEFF# mi config\r\noutput-dir = D:/Bajado\r\nusername = pepita\r\npassword = Secreta1\r\n[flac]\r\npref-format = flac\r\n'
export const SIN_CLAVE = '\uFEFF# mi config\r\noutput-dir = D:/Bajado\r\nusername = pepita\r\n[flac]\r\npref-format = flac\r\n'
export const PEPITA = { usuario: 'pepita', clave: 'Secreta1' }
const azar = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 37 + 11) % 256)

export interface Mundo {
  conf?: string | null
  /** Lo que hay en el archivo de la cuenta (sin esto: no existe). */
  guardada?: CuentaGuardada
  auto?: boolean; plataforma?: string; portable?: boolean; version?: string | null; inventar?: boolean; prestada?: boolean; caja?: CajaDelSistema; tope?: number
}

export function mundo(o: Mundo = {}) {
  const disco = {
    conf: o.conf ?? null, guardada: (o.guardada ?? null) as CuentaGuardada | null, auto: !!o.auto, caja: o.caja ?? caja(), version: o.version === undefined ? '3.1.0-napia.13' : o.version,
    /** Cuántas veces se escribió la config y el archivo de la cuenta, lo apartado (la copia de lo que había) y cuántas veces se miró dónde corre. */
    escrituras: 0, guardadas: 0, apartados: [] as (CuentaGuardada | 'ilegible')[], miradas: 0,
    /** Lo que falla: leer el archivo de la cuenta, escribirlo (tira), escribirlo sin que quede, leer la config, escribirla. */
    ilegible: false, noGuarda: false, noQueda: false, confIlegible: false, confSoloLectura: false,
  }
  const otraVez = () => new CuentaNapia({
    caja: { isAsyncEncryptionAvailable: () => disco.caja.isAsyncEncryptionAvailable(), encryptStringAsync: (t) => disco.caja.encryptStringAsync(t), decryptStringAsync: (b) => disco.caja.decryptStringAsync(b) },
    lugar: {
      leer: () => { if (disco.ilegible) throw new Error('no se pudo leer'); return disco.guardada ? { ...disco.guardada } : null },
      guardar: (g) => {
        if (disco.noGuarda) throw new Error('disco lleno')
        disco.guardadas++
        if (!disco.noQueda) { disco.guardada = { ...g }; disco.ilegible = false }
      },
      apartar: () => { if (disco.ilegible) disco.apartados.push('ilegible'); else if (disco.guardada) disco.apartados.push({ ...disco.guardada }) },
    },
    conf: {
      leer: () => { if (disco.confIlegible) throw new Error('sin permiso'); return disco.conf },
      escribir: (t) => { if (disco.confSoloLectura) throw new Error('solo lectura'); disco.conf = t; disco.escrituras++ },
    },
    auto: { leer: () => disco.auto, poner: (v) => { disco.auto = v } },
    donde: () => { disco.miradas++; return { plataforma: o.plataforma ?? 'win32', portable: !!o.portable, version: disco.version, inventar: o.inventar ?? true, prestada: !!o.prestada } },
    azar, tope: o.tope,
  })
  /** Lo que ve la pantalla, como lo arma info(): lo de la config más lo de la cuenta. */
  const estado = (c: CuentaNapia) => c.estado(readConfig(disco.conf ?? ''))
  /** NAPIA abierta y al día. */
  const abrir = async () => { const c = otraVez(); await c.alDia(); return c }
  return { disco, otraVez, estado, abrir }
}

/** La cuenta que NAPIA le pasa a sockseek por el ambiente (null: no pasa nada, manda la config). */
export const cuentaDe = (c: CuentaNapia) => { const a = c.paraMotor()?.ambiente; return a ? { usuario: a[VAR_USUARIO], clave: a[VAR_CLAVE] } : null }

/** Lo que ve la pantalla cuando no pasa nada raro, más lo que se diga. */
export const E = (x: Record<string, boolean | string> = {}) => ({
  hasUser: true, hasPass: true, cuentaAuto: false, cuentaEnArchivo: false, cuentaDePrueba: false, preguntarCuenta: false, cuentaOtraGuardada: false,
  cuentaSinGuardar: false, cuentaNoAbre: false, cuentaNoCifra: false, cuentaViejaEnArchivo: false, ...x,
})
