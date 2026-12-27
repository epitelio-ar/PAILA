// La única regla de «¿de qué lado está este archivo?» cuando la Bandeja queda adentro de tu música (la carpeta de NAPIA):
// con fila en la biblioteca es biblioteca; sin fila y adentro de la carpeta que la Bandeja vigila, es una llegada (espera ahí
// hasta «Pasar a tu Música» y el escaneo no la suma); si nadie vigila esa carpeta, se escanea como siempre. `usados`,
// `no-sirvió` y `descartados` no son ni una cosa ni la otra, y solo adentro de una carpeta de llegada que PAILA conoce (la de
// ahora, las anteriores y la de NAPIA). La usan el escaneo (core/scan.ts), la Bandeja (core/inbox.ts, inboxflow.ts,
// inboxwatch.ts) y los avisos (apps/paila/electron/enlacenapia.ts). Acá también se guarda dónde está la Bandeja: si queda
// adentro de tu música, como carpeta de música + lugar adentro (la letra del disco puede cambiar). Tests: tests/llegada-*.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import { transaction, type Db } from './db'
import { ajusteJsonO, borrarAjuste, guardarAjuste, guardarAjusteJson, leerAjuste } from './datos/ajustes'
import { AUDIO_EXT } from './files'
import type { DestinoLlegada } from '@paila/shared/types'
import { carpetasDeMusica, rutaReal, type Carpeta, type Raiz } from './mismo-archivo'
import { bandejaCubre, bandejaTapaRaiz } from './sockseek/paila'

/** Subcarpetas de la Bandeja donde PAILA deja lo usado y lo que no sirvió: no se vuelven a revisar. */
export const INBOX_DONE_DIRS = ['usados', 'no-sirvió']
/** Donde NAPIA aparta las copias truchas de cada lista (<lista>/descartados, core/sockseek/carpetas.ts): no se miran, en ningún nivel. */
export const INBOX_SKIP_DIRS = ['descartados']
/**
 * No hay tope de carpetas hacia adentro: lo nuevo espera en la Bandeja esté donde esté (con el tope de 3 que había desde la
 * primera Bandeja, lo más hondo entraba solo a tu música mientras el resto esperaba). Lo único con tope es un ZIP adentro de
 * otro: hasta cuántos se abren, uno adentro del otro.
 */
export const ZIPS_ANIDADOS = 3
/** Lo que los navegadores y programas de descarga usan mientras el archivo no terminó de bajar. */
const PARTIAL = /\.(part|crdownload|tmp|incomplete|partial|download|opdownload)$/i

/** `biblioteca`: lo suma el escaneo. `llegada`: espera en la Bandeja. `apartado`: un canasto de PAILA o de NAPIA; no entra como música. */
export type Lado = 'biblioteca' | 'llegada' | 'apartado'

/** Para comparar nombres: los acentos de una sola forma (un disco de Mac los guarda de la otra) y sin mayúsculas. */
export const clave = (s: string) => s.normalize('NFC').toLowerCase()
const partes = (p: string) => path.resolve(p).split(/[\\/]+/).filter(Boolean)
const bajo = (base: string[], q: string[]) => (q.length >= base.length && base.every((s, i) => clave(s) === clave(q[i])) ? q.slice(base.length) : null)
/** Los pedazos de `p` de adentro de `base` (ninguno si es la misma), o null si está afuera. */
export const dentro = (base: string, p: string) => bajo(partes(base), partes(p))
const HECHOS = INBOX_DONE_DIRS.map(clave), SALTEADOS = INBOX_SKIP_DIRS.map(clave)
/** `dirs`: las carpetas entre una carpeta de llegada y el archivo. `usados` y `no-sirvió` van arriba de todo; `descartados`, en cualquier nivel. */
const enCanasto = (dirs: string[]) => HECHOS.includes(dirs[0] ?? '') || dirs.some((d) => SALTEADOS.includes(d))
/** ¿La Bandeja toma un archivo con este nombre? Audio o ZIP, sin descargas a medias ni archivos ocultos. */
export function nombreDeLlegada(base: string): boolean {
  if (PARTIAL.test(base) || base.startsWith('.') || base.startsWith('~$')) return false
  const ext = path.extname(base).slice(1).toLowerCase()
  return ext === 'zip' || AUDIO_EXT.has(ext)
}

/** Las carpetas de llegada como están hoy en el disco. `vigilada`: la que mira la Bandeja ahora (null: ninguna). */
/** `alias`: las carpetas a las que se llega por un enlace, como están escritas y su ruta de verdad (`vigilada` y `conocidas` van de verdad). */
/** `elegida`: la Bandeja guardada aunque ahora no esté (su disco se sacó): no se vigila, pero lo que bajó ahí la espera a ella. */
export interface Foto { vigilada: string | null; conocidas: string[]; alias?: [escrita: string, real: string][]; elegida?: string | null }
/** Un archivo escrito por un enlace (el escaneo y la Bandeja recorren la carpeta como está guardada), por su ruta de verdad. Sin tocar el disco. */
const deVerdad = (f: Foto, ruta: string) => { for (const [de, a] of f.alias ?? []) { const d = dentro(de, ruta); if (d) return path.join(a, ...d) } return ruta }

/** ¿`ruta` (un archivo, o una carpeta con `esCarpeta`) está en un canasto de una carpeta de llegada conocida? */
export function estaApartado(f: Foto, ruta: string, esCarpeta = false): boolean {
  const q = partes(deVerdad(f, ruta))
  return f.conocidas.some((c) => { const d = bajo(partes(c), q); return !!d && enCanasto((esCarpeta ? d : d.slice(0, -1)).map(clave)) })
}

/**
 * LA REGLA, para un archivo que no tiene fila en la biblioteca (el que la tiene es biblioteca, y de eso se ocupa quien pregunta:
 * core/scan.ts con lo que ya conoce, la Bandeja con core/mismo-archivo.ts).
 */
export function ladoSinFila(f: Foto, archivo: string): Lado {
  if (estaApartado(f, archivo)) return 'apartado'
  const d = f.vigilada ? dentro(f.vigilada, deVerdad(f, archivo)) : null
  if (!d?.length) return 'biblioteca'
  const dirs = d.slice(0, -1).map(clave)
  const laMira = !dirs.some((x) => x === '_paila' || x.startsWith('.')) && nombreDeLlegada(d[d.length - 1])
  return laMira ? 'llegada' : 'biblioteca'
}

/** ¿La Bandeja que vigila `carpeta` toma este archivo? (sin la base: lo que alcanza para un aviso del sistema, core/inboxwatch.ts). */
export const laMira = (carpeta: string, archivo: string) => ladoSinFila({ vigilada: carpeta, conocidas: [carpeta] }, archivo) === 'llegada'

// ---------- dónde está la Bandeja y qué carpetas de llegada se conocen ----------

const DIR = 'inbox_dir', EN = 'inbox_en', CONOCIDAS = 'llegada_carpetas', TOPE_CONOCIDAS = 40
/** `en`: la carpeta de música que la contiene y el lugar adentro. Vale más que `dir` si el disco cambió de letra. */
interface Guardada { dir: string; en?: { raiz: number; rel: string } }
const guardada = (dir: string, carpetas: Carpeta[]): Guardada => {
  const real = rutaReal(dir)
  for (const c of carpetas) { const d = dentro(c.real, real); if (d?.length) return { dir, en: { raiz: c.id, rel: d.join('/') } } }
  return { dir }
}
const hoyDe = (g: Guardada, carpetas: Carpeta[]) => { const c = g.en && carpetas.find((x) => x.id === g.en!.raiz); return c ? path.join(c.real, ...g.en!.rel.split('/')) : g.dir }
const conocidas = (db: Db) => ajusteJsonO<Guardada[]>(db, CONOCIDAS, 'leer las carpetas de llegada que PAILA conoce', [], Array.isArray).filter((g) => typeof g?.dir === 'string')
/** La Bandeja elegida. El lugar adentro de tu música solo vale si se anotó para esa misma carpeta (una PAILA anterior no lo actualiza). */
function elegida(db: Db): Guardada | null {
  const dir = leerAjuste(db, DIR)
  if (!dir) return null
  const en = ajusteJsonO<{ raiz: number; rel: string; de: string } | null>(db, EN, 'leer dónde está la Bandeja adentro de tu música', null, (v) => !!v && typeof v === 'object')
  return en && en.de === dir && typeof en.rel === 'string' ? { dir, en: { raiz: en.raiz, rel: en.rel } } : { dir }
}

/** Las carpetas de tu música como las quiere esta regla: por su ruta real. */
export const carpetasDe = (raices: { id: number; path: string }[]): Carpeta[] => raices.map((r) => ({ id: r.id, real: rutaReal(r.path), escrita: r.path }))

/** La carpeta de música (su número) que contiene a `carpeta`, por la ruta de verdad; null si está afuera o no se sabe. */
export function raizDe(raices: { id: number; path: string }[], carpeta: string | null | undefined): number | null {
  if (!carpeta) return null
  const real = rutaReal(carpeta)
  return raices.find((r) => dentro(rutaReal(r.path), real))?.id ?? null
}

/**
 * Las carpetas de llegada de hoy. La Bandeja no se vigila si es una carpeta de tu música o la contiene (revisaría todos tus temas
 * como nuevos), ni si no está: ahí nadie la mira y todo se escanea como siempre.
 */
export function fotoDe(db: Db, carpetas: Carpeta[]): Foto {
  const raices = carpetas.map((c) => c.real)
  const sirve = (d: string) => !bandejaTapaRaiz(d, raices)
  const e = elegida(db), actual = e ? rutaReal(hoyDe(e, carpetas)) : null
  const todas = [actual, ...conocidas(db).map((g) => rutaReal(hoyDe(g, carpetas)))].filter((d): d is string => !!d && sirve(d))
  // lo que se llega por un enlace: las carpetas de música y la Bandeja como está guardada
  const escritas = [...carpetas.map((c) => [c.escrita, c.real]), [e?.dir, actual]].filter((x): x is [string, string] => !!x[0] && !!x[1] && clave(path.resolve(x[0])) !== clave(x[1]))
  return { vigilada: actual && sirve(actual) && fs.existsSync(actual) ? actual : null, elegida: actual && sirve(actual) ? actual : null, conocidas: todas.filter((d, i) => todas.findIndex((x) => clave(x) === clave(d)) === i), ...(escritas.length ? { alias: escritas } : {}) }
}

/** Anota una carpeta de llegada (una Bandeja anterior, o donde baja NAPIA): sus canastos no entran como música aunque ya nadie la vigile. */
export function conocerCarpeta(db: Db, dir: string, carpetas: Carpeta[]): void {
  const lista = conocidas(db), g = guardada(dir, carpetas)
  const igual = (x: Guardada) => clave(x.dir) === clave(g.dir) || (!!x.en && !!g.en && x.en.raiz === g.en.raiz && clave(x.en.rel) === clave(g.en.rel))
  if (!lista.some(igual)) guardarAjusteJson(db, CONOCIDAS, [g, ...lista].slice(0, TOPE_CONOCIDAS))
}

/**
 * Elegir, cambiar o sacar (`null`) la carpeta de la Bandeja. La que había queda entre las conocidas. Devuelve si hay que escanear:
 * la anterior estaba adentro de tu música y la nueva no la cubre, así que lo que esperaba ahí ya no lo mira nadie hasta que se escanee.
 */
export function ponerBandeja(db: Db, dir: string | null, carpetas: Carpeta[]): boolean {
  let suelta = false
  transaction(db, () => {
    const antes = elegida(db)
    if (antes) {
      const era = hoyDe(antes, carpetas)
      conocerCarpeta(db, era, carpetas)
      suelta = !!guardada(era, carpetas).en && (dir == null || !bandejaCubre(rutaReal(dir), rutaReal(era)))
    }
    if (dir == null) { borrarAjuste(db, DIR); borrarAjuste(db, EN); return }
    const g = guardada(dir, carpetas)
    guardarAjuste(db, DIR, dir)
    if (g.en) guardarAjusteJson(db, EN, { ...g.en, de: dir }); else borrarAjuste(db, EN)
  })
  return suelta
}

/** Lo que la Bandeja guardó con la ruta entera (lo revisado, lo ignorado, de dónde vino lo que pasó) sigue a la carpeta. */
function mudarRutas(db: Db, de: string, a: string) {
  for (const [tabla, col] of [['inbox_items', 'path'], ['inbox_ignored', 'path'], ['inbox_added', 'src']]) {
    const cambiar = db.prepare(`UPDATE OR REPLACE ${tabla} SET ${col} = ? WHERE ${col} = ?`)
    // por pedazos de la ruta, no contando letras: en minúsculas una «İ» ocupa más lugar y cortaba mal lo que seguía
    for (const r of db.prepare(`SELECT ${col} AS p FROM ${tabla}`).all() as { p: string }[]) { const d = dentro(de, r.p); if (d) cambiar.run(path.join(a, ...d), r.p) }
  }
}

/** Quien vigila la Bandeja (apps/paila/electron/ipc/inbox.ts) se entera si cambió de lugar a mitad de la sesión: lo nota el escaneo. */
const alMudarse = new WeakMap<Db, (dir: string) => void>()
export const alMudarBandeja = (db: Db, fn: (dir: string) => void) => { alMudarse.set(db, fn) }

/**
 * Pone al día dónde está la Bandeja y devuelve la carpeta de hoy (null: no hay). Si quedó adentro de tu música se anota como
 * carpeta de música + lugar; si después el disco aparece con otra letra, la Bandeja lo sigue (si no, todo lo que esperaba ahí
 * entraría solo a la biblioteca) y lo guardado con la ruta vieja se pasa a la nueva. Al abrir, al elegir carpeta y antes de escanear.
 */
export function bandejaAlDia(db: Db, carpetas: Carpeta[]): string | null {
  const e = elegida(db)
  if (!e) return null
  const hoy = hoyDe(e, carpetas)
  // por la ruta de verdad: la misma carpeta escrita por un enlace no es una mudanza (se «mudaba» cada vez, y quien sigue a NAPIA la volvía a elegir)
  if (e.en && clave(rutaReal(hoy)) !== clave(rutaReal(e.dir)) && fs.existsSync(hoy)) {
    transaction(db, () => { mudarRutas(db, e.dir, hoy); guardarAjuste(db, DIR, hoy); guardarAjusteJson(db, EN, { ...e.en, de: hoy }) })
    alMudarse.get(db)?.(hoy)
    return hoy
  }
  if (!e.en) { const g = guardada(e.dir, carpetas); if (g.en) guardarAjusteJson(db, EN, { ...g.en, de: e.dir }) }
  return e.dir
}

export type Destino = DestinoLlegada
/** Dónde queda lo que NAPIA baja a `carpeta`: en la Bandeja (espera), en tu música (se suma al escanear) o afuera (ahí queda). Sin carpeta, lo que se sepa. */
export function destinoDe(f: Foto, carpetas: Carpeta[], carpeta: string | null): Destino {
  if (!carpeta) return f.vigilada ? 'bandeja' : 'afuera'
  const real = rutaReal(carpeta)
  if (bandejaCubre(f.vigilada, real)) return 'bandeja'
  return carpetas.some((c) => bandejaCubre(c.real, real)) ? 'musica' : 'afuera'
}

/**
 * La foto con las carpetas de tu música. `ausentes`: las de un disco que ahora no está conectado, donde la base las vio la última
 * vez. No cuentan para decidir de qué lado está un archivo (no se puede mirar), pero lo que bajó ahí sigue siendo de tu música.
 */
export interface Vista { foto: Foto; carpetas: Carpeta[]; ausentes?: Carpeta[] }

/** La regla para quien no escanea (la Bandeja, los avisos): la foto vale un segundo, armarla es leer los discos. */
export class Llegadas {
  constructor(private db: Db, private raiz: () => Raiz | null | undefined) {}
  private vista: { hasta: number; carpetas: Carpeta[]; ausentes: Carpeta[]; foto: Foto } | null = null
  private mirar() {
    if (!this.vista || Date.now() > this.vista.hasta) { const carpetas = carpetasDeMusica(this.db, this.raiz()); this.vista = { hasta: Date.now() + 1000, carpetas, ausentes: carpetasDeMusica(this.db).filter((a) => !carpetas.some((c) => c.id === a.id)), foto: fotoDe(this.db, carpetas) } }
    return this.vista
  }
  foto(): Foto { return this.mirar().foto }
  /** La foto con las carpetas de tu música de ese momento (core/llegada-fin.ts). */
  conCarpetas(): Vista { const v = this.mirar(); return { foto: v.foto, carpetas: v.carpetas, ausentes: v.ausentes } }
  /** Un canasto (`usados`, `no-sirvió`, `descartados`) de una carpeta de llegada conocida: la Bandeja no lo revisa. */
  apartado(ruta: string, esCarpeta = false): boolean { return estaApartado(this.foto(), ruta, esCarpeta) }
  destino(carpeta: string | null): Destino { const v = this.mirar(); return destinoDe(v.foto, v.carpetas, carpeta) }
  /** Cambió la Bandeja o las carpetas de música: la próxima pregunta mira de nuevo. */
  olvidar() { this.vista = null }
  /** Lo mismo que las funciones de arriba, para la app (apps/paila/electron/ipc/inbox.ts): con las carpetas de música de ahora. */
  elegir(dir: string | null, raices: { id: number; path: string }[]) { const suelta = ponerBandeja(this.db, dir, carpetasDe(raices)); this.olvidar(); return suelta }
  conocer(dir: string, raices: { id: number; path: string }[]) { conocerCarpeta(this.db, dir, carpetasDe(raices)); this.olvidar() }
  alDia(raices: { id: number; path: string }[]): string | null { this.olvidar(); return bandejaAlDia(this.db, carpetasDe(raices)) }
}

/**
 * La regla para un escaneo, con lo que hay ahora. `lado`: qué hacer con un archivo que apareció y no tiene fila. Lo que ya pasó
 * por «Pasar a tu Música» es biblioteca aunque su carpeta quede adentro de la Bandeja. `devuelto`: volvió a la Bandeja con
 * «Deshacer» de «Pasar a tu Música»; es una llegada aunque se parezca al tema que quedó como desaparecido, y no se reconecta.
 */
export function reglaDelEscaneo(db: Db, raices: { id: number; path: string }[]) {
  const carpetas = carpetasDe(raices), real = new Map(carpetas.map((c) => [c.id, c.real]))
  bandejaAlDia(db, carpetas)
  const foto = fotoDe(db, carpetas)
  const sinLetra = (p: string) => clave(path.resolve(p)).replace(/^[a-z]:/, '')
  const pasados = new Set<string>(), devueltos = new Set<string>()
  if (foto.conocidas.length) for (const r of db.prepare('SELECT root_id AS raiz, rel, src, undone_at AS deshecho FROM inbox_added').all() as { raiz: number; rel: string; src: string; deshecho: string | null }[]) {
    if (r.deshecho) devueltos.add(sinLetra(rutaReal(r.src))); else pasados.add(`${r.raiz}|${clave(r.rel)}`)
  }
  const abs = (raiz: number, rel: string) => path.join(real.get(raiz) ?? '', ...rel.split('/'))
  return {
    foto,
    lado: (raiz: number, rel: string): Lado => (!foto.conocidas.length || pasados.has(`${raiz}|${clave(rel)}`) ? 'biblioteca' : ladoSinFila(foto, abs(raiz, rel))),
    devuelto: (raiz: number, rel: string) => devueltos.has(sinLetra(abs(raiz, rel))),
  }
}
