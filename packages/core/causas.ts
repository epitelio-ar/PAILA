// Por qué falló algo con un archivo, en una sola palabra (`causaDe`) y en una frase simple en los dos idiomas (`fraseDe`). Una sola lista
// para todos: qué se arregla solo y qué no sale de acá (reintento.ts), y nadie muestra un error crudo de Windows. Lo usan la recuperación (recovery.ts) y la Bandeja (inbox.ts, inboxwatch.ts). Tests: tests/causas.test.ts.
import fs from 'node:fs'
import { textos } from '@paila/shared/idioma'
import { errorLegible } from './analysis/errores.textos'
import { pruebaMover } from './safefs'
import { SinAvance } from './sinavance'

export type Causa =
  | 'tomado' | 'sin-lugar' | 'sin-respuesta' | 'base' | 'cargada' // pasan solas
  | 'sin-permiso' | 'solo-lectura' | 'nombre' | 'no-esta' | 'danado' // necesitan a la persona
  | 'clave' | 'roto' | 'formato' // de un ZIP
  | 'otra'

/** Lo que se puede arreglar sin tocar el archivo: el programa lo suelta, se hace lugar, el disco vuelve a contestar. */
const PASAJERAS: ReadonlySet<Causa> = new Set<Causa>(['tomado', 'sin-lugar', 'sin-respuesta', 'base', 'cargada'])
export const esPasajera = (c: Causa) => PASAJERAS.has(c)

const F = textos({
  tomado: { es: 'lo tiene abierto otro programa', en: 'another program has it open' },
  'sin-lugar': { es: 'no hay lugar en el disco', en: "there's no room left on the disk" },
  'sin-respuesta': { es: 'no se pudo leer a tiempo: el archivo o el disco dejó de responder', en: "couldn't be read in time: the file or the drive stopped responding" },
  base: { es: 'los datos de PAILA estaban ocupados', en: "PAILA's data was busy" },
  cargada: { es: 'la PC se quedó sin memoria o con demasiados archivos abiertos', en: 'the computer ran out of memory or had too many files open' },
  'sin-permiso': { es: 'PAILA no tiene permiso para cambiar ese archivo o esa carpeta', en: "PAILA doesn't have permission to change that file or folder" },
  'solo-lectura': { es: 'el disco está protegido y solo deja leer', en: 'the disk is protected and only allows reading' },
  nombre: { es: 'el nombre es muy largo o tiene un signo que no se puede usar', en: "the name is too long or has a character that can't be used" },
  'no-esta': { es: 'el archivo ya no está en su lugar', en: 'the file is no longer where it was' },
  danado: { es: 'el disco no lo pudo leer o escribir: puede estar fallando', en: "the disk couldn't read or write it: it may be failing" },
  clave: { es: 'tiene contraseña', en: 'it has a password' },
  roto: { es: 'está roto o no terminó de bajar', en: "it's broken or didn't finish downloading" },
  formato: { es: 'está comprimido de una forma que PAILA no abre', en: "it's compressed in a way PAILA doesn't open" },
  otra: { es: 'pasó algo que PAILA no conoce', en: 'something PAILA doesn\'t recognize happened' },
})
const conCodigo = textos({ x: { es: (c: string) => `Windows dio un error que PAILA no conoce (${c})`, en: (c: string) => `Windows gave an error PAILA doesn't recognize (${c})` } })

/** Un error que ya sabe su causa (lo que contó el tar de un ZIP). */
export class ConCausa extends Error {
  constructor(readonly causa: Causa) { super(F[causa]); this.name = 'ConCausa' }
}

const CODIGO: Readonly<Record<string, Causa>> = {
  EBUSY: 'tomado', ENOSPC: 'sin-lugar', EDQUOT: 'sin-lugar', ETIMEDOUT: 'sin-respuesta', EMFILE: 'cargada', ENFILE: 'cargada', ENOMEM: 'cargada',
  EROFS: 'solo-lectura', ENAMETOOLONG: 'nombre', EIO: 'danado',
}
/** Los de SQLite (`errcode`): ocupada, trabada, sin memoria, sin lugar. */
const SQLITE: Readonly<Record<number, Causa>> = { 5: 'base', 6: 'base', 7: 'cargada', 13: 'sin-lugar' }

type DelSistema = NodeJS.ErrnoException & { dest?: string; errcode?: number }

/** Un nombre que Windows no acepta: dice «no existe» (ENOENT), igual que si faltara el archivo. */
const nombreMalo = (p?: string) => process.platform === 'win32' && !!p && p.replace(/^(?:\\\\\?\\)?(?:[a-z]:)?/i, '').split(/[\\/]/).some((n) => n.length > 255 || /[<>:"|?*\x00-\x1f]/.test(n))

/**
 * Windows dice lo mismo (EPERM) cuando no hay permiso y cuando otro programa tiene abierto el archivo que se iba a pisar, o algo de adentro de
 * la carpeta. Se le pregunta a cada uno; en una carpeta no se distingue, y vale lo que se arregla solo.
 */
function permisoOTomado(e: DelSistema): Causa {
  for (const p of [e.path, e.dest]) {
    const st = p ? fs.statSync(p, { throwIfNoEntry: false }) : null
    if (st && (e.syscall === 'rename' && st.isDirectory() || st.isFile() && pruebaMover(p!) === 'tomado')) return 'tomado'
  }
  return 'sin-permiso'
}

function una(e: DelSistema): Causa | null {
  if (e instanceof ConCausa) return e.causa
  if (e instanceof SinAvance) return 'sin-respuesta'
  if (typeof e.errcode === 'number' && SQLITE[e.errcode & 0xff]) return SQLITE[e.errcode & 0xff]
  if (/database (?:table )?is locked/i.test(e.message ?? '')) return 'base'
  if (e.code === 'EPERM' || e.code === 'EACCES') { try { return permisoOTomado(e) } catch { return 'sin-permiso' } }
  if (e.code === 'ENOENT' || e.code === 'EINVAL') return nombreMalo(e.dest) || nombreMalo(e.path) ? 'nombre' : e.code === 'ENOENT' ? 'no-esta' : null
  return CODIGO[e.code ?? ''] ?? null
}

/** Por qué falló. Mira también lo que lo causó (`cause`). */
export function causaDe(e: unknown): Causa {
  for (let x = e, i = 0; x && i < 5; x = (x as Error).cause, i++) { const c = una(x as DelSistema); if (c) return c }
  return 'otra'
}

/** Lo mismo, con palabras (en el idioma de ahora; empieza en minúscula, para ir en el medio de otra frase). */
export function fraseDe(e: unknown, causa: Causa = causaDe(e)): string {
  if (causa !== 'otra') return F[causa]
  const { code, syscall, message } = (e ?? {}) as NodeJS.ErrnoException
  return code && syscall ? conCodigo.x(code) : message ? errorLegible(message) : F.otra
}

/** Lo que contó el tar que abre los ZIP (libarchive habla siempre en inglés). */
export function causaDelTar(salida: string): Causa {
  if (/passphrase|encrypt/i.test(salida)) return 'clave'
  if (/no space left|not enough space|disk full/i.test(salida)) return 'sin-lugar'
  if (/unsupported/i.test(salida)) return 'formato'
  if (/unrecognized archive|decompression failed|bad crc|truncated|damaged|invalid|bad data|can't find|eocd/i.test(salida)) return 'roto'
  return 'otra'
}
