// Los datos de un WAV o un AIFF están en más de un lugar: el ID3 (que arma y lee la librería), la lista INFO del WAV (IART, INAM, IPRD…) y los
// bloques sueltos del AIFF (NAME). Cada programa mira el que quiere: ffprobe, el último del archivo. Acá se leen todos y, al escribir un dato,
// todos los que lo tienen pasan a decir lo mismo (27/12: PAILA cambiaba el artista en el ID3 y otros programas seguían viendo el de antes).
//  · «Espejo»: un lugar que a veces guarda otra cosa (AUTH es el autor; ANNO, cualquier nota) o que escribía la librería (ISTR, DIRC, IDVX).
//    Se cambia solo si decía lo mismo que el dato de antes.
//  · Si no hay ID3 se crea, con lo que ya decían los otros lugares, entero («3/12», la fecha completa). Nunca se crea una lista INFO ni un NAME.
//  · Si hay más de un ID3, los demás son un lugar más: ffprobe lee el último.
//  · En una grabación sin cerrar, el ID3 nuevo va adelante del sonido: ni el sonido ni el largo que dice se tocan.
//  · Para deshacer por partes, `lugaresDe` da cómo estaba cada lugar: queda en el respaldo de esa escritura (core/ops/delta.ts).
// Se hace pasar por el archivo de la librería (core/taglib-abrir.ts): mismo `tag`, `getTag` y `save`. Tests: tests/bloques.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import { textos } from '@paila/shared/idioma'
import { ByteVector, Id3v2FrameIdentifiers, Id3v2Tag, TagTypes } from 'node-taglib-sharp'
import { anioDeFecha } from './anio'
import { armar, datosDe, partesDe, reescribir, type Bloque, type Partes, type Pieza } from './bloques'

const T = textos({
  sinSonido: { es: 'no tiene el bloque del sonido', en: 'it has no sound block' },
  otroWav: { es: (t: string) => `es un WAV de los que se usan para pasar los 4 GB, ${t}`, en: (t: string) => `it's ${t}, the kind of WAV used to go over 4 GB` },
})

export const CAMPOS_BLOQUE = ['title', 'artist', 'album', 'track', 'year', 'genre', 'comment'] as const
export type CampoBloque = (typeof CAMPOS_BLOQUE)[number]
/** Cómo estaba un dato en cada lugar. `id3`: lo que decía el ID3 (sin eso, no había). `otros`: lugar y sus bytes en base64. */
export interface LugaresDeCampo { id3?: string | null; /** El ID3 tenía cada artista aparte. */ varios?: true; otros: [string, string][] }
/** 'iguales': no se sabe cómo estaba cada lugar (lo escribió una PAILA anterior): se cambian solo los que dicen lo mismo que el ID3. */
export type Lugares = Partial<Record<CampoBloque, LugaresDeCampo>> | 'iguales'

type Que = { campo: CampoBloque; espejo?: true }
const INFO: Record<string, Que> = {
  INAM: { campo: 'title' }, IART: { campo: 'artist' }, IPRD: { campo: 'album' }, ITRK: { campo: 'track' }, IPRT: { campo: 'track' },
  ICRD: { campo: 'year' }, IGNR: { campo: 'genre' }, ICMT: { campo: 'comment' }, ISTR: { campo: 'artist', espejo: true }, DIRC: { campo: 'album', espejo: true },
}
const SUELTOS: Record<string, Que> = { NAME: { campo: 'title' }, AUTH: { campo: 'artist', espejo: true }, ANNO: { campo: 'comment', espejo: true } }
/** El bloque IDVX que agregaba la librería: 32 letras de título y 28 de artista, con espacios. */
const IDVX: [CampoBloque, number, number][] = [['title', 0, 32], ['artist', 32, 28]]

/** Un lugar que no es el ID3. `datos`: null = se saca. */
interface Lugar extends Que { clave: string; pos: number; datos: Buffer | null; aiff: boolean; tope?: number; /** Está en otro ID3 (los datos, en UTF-8). */ de?: Id3v2Tag }
interface Lista { bloque: Bloque | null; subs: { id: string; datos: Buffer; lugar?: Lugar }[]; resto: Buffer; /** Se le sumó un renglón. */ crecio?: true }

/**
 * Estos lugares no dicen en qué juego de letras están: ffmpeg escribe y lee UTF-8, y otros programas usan el de Windows o, en un AIFF viejo,
 * el de Mac. Si no es UTF-8 válido, es uno de esos (en el de Mac, los acentos del castellano caen entre 0x80 y 0x9f; en el de Windows, más
 * arriba). Un texto sin acentos no lo dice: ahí vale UTF-8.
 */
type Letras = 'utf-8' | 'windows-1252' | 'macintosh'
const lector = { 'utf-8': new TextDecoder('utf-8', { fatal: true }), 'windows-1252': new TextDecoder('windows-1252'), macintosh: new TextDecoder('macintosh') }
const hastaNulo = (b: Buffer) => { const n = b.indexOf(0); return n < 0 ? b : b.subarray(0, n) }
function letrasDe(b: Buffer, aiff: boolean): Letras {
  const x = hastaNulo(b)
  try { lector['utf-8'].decode(x); return 'utf-8' } catch { return aiff && x.every((c) => c < 0xa0) ? 'macintosh' : 'windows-1252' }
}
/** El texto de un lugar, hasta el primer nulo. */
const texto = (b: Buffer, aiff: boolean): string | null => lector[letrasDe(b, aiff)].decode(hastaNulo(b)) || null
const tablas = new Map<Letras, Map<string, number>>()
/** El texto en ese juego de letras; si alguna no existe ahí, en UTF-8. */
function enLetras(s: string, l: Letras): Buffer {
  if (l === 'utf-8') return Buffer.from(s)
  let t = tablas.get(l)
  if (!t) tablas.set(l, t = new Map(Array.from({ length: 256 }, (_, i) => [lector[l].decode(Buffer.from([i])), i])))
  const bytes = [...s].map((c) => t.get(c))
  return bytes.some((x) => x == null) ? Buffer.from(s) : Buffer.from(bytes as number[])
}
const numero = (s: string | null) => { const n = parseInt(s ?? '', 10); return n > 0 ? String(n) : null }
/** La pista y el año, como los muestra la lista: el año son las cuatro primeras cifras, también en una fecha sin guiones («20140617»). */
const enLimpio = (c: CampoBloque, s: string | null) => (c === 'track' ? numero(s) : c === 'year' ? numero(anioDeFecha(s)) : s)
const valor = (c: CampoBloque, b: Buffer, aiff: boolean) => enLimpio(c, texto(b, aiff))
const valorDe = (l: Lugar): string | null => { const s = l.datos && valor(l.campo, l.datos, l.aiff); return l.tope ? s?.trimEnd() || null : s }
const igual = (l: Lugar, v: string | null) => { const x = valorDe(l); return x != null && v != null && x.trim() === (l.tope ? [...v].slice(0, l.tope).join('') : v).trim() }

/** Escribe un valor en un lugar, como lo guarda ese lugar. */
function escribir(l: Lugar, v: string | null, letras: Letras) {
  if (l.tope) { const b = Buffer.alloc(l.tope, 0x20); Buffer.from([...(v ?? '')].map((c) => (c.codePointAt(0)! > 255 ? 63 : c.codePointAt(0)!))).copy(b); l.datos = b; return }
  const de = l.campo === 'track' && l.datos ? /^\s*\d+(\/\d+)/.exec(texto(l.datos, l.aiff) ?? '')?.[1] ?? '' : '' // «3/12»: el total queda
  l.datos = v == null || v === '' ? null : Buffer.concat([enLetras(v + de, letras), Buffer.alloc(l.aiff ? 0 : 1)]) // en INFO, con su nulo al final
}

/** Escribe un dato en un ID3. La pista y la fecha, como texto: la librería ponía «03» y se quedaba con el año. */
function enTag(t: Id3v2Tag, c: CampoBloque, v: string | null) {
  const F = Id3v2FrameIdentifiers
  if (c === 'artist') t.performers = v ? [v] : []; else if (c === 'genre') t.genres = v ? [v] : []
  else if (c === 'track') { t.removeFrames(F.TRCK); if (v) t.setTextFrame(F.TRCK, v) }
  else if (c === 'year') { const id = t.version < 4 && !t.getTextAsString(F.TDRC) ? F.TYER : F.TDRC; t.removeFrames(F.TYER); t.removeFrames(F.TDRC); if (v) t.setTextFrame(id, v) }
  else t[c] = v ?? ''
}
/** Un ID3 que dice medir más que su bloque: lo que falta, ceros (la librería no lo abría). */
function abrirId3(d: Buffer): Id3v2Tag {
  const mide = 10 + ((d[6] & 0x7f) << 21 | (d[7] & 0x7f) << 14 | (d[8] & 0x7f) << 7 | (d[9] & 0x7f)) + (d[5] & 0x10 ? 10 : 0)
  return Id3v2Tag.fromData(ByteVector.fromByteArray(mide > d.length && mide < d.length + (1 << 20) ? Buffer.concat([d, Buffer.alloc(mide - d.length)]) : d))
}
/** Lo que dice un ID3, como texto. */
const deTag = (t: Id3v2Tag, c: CampoBloque): string | null => {
  const F = Id3v2FrameIdentifiers
  return (c === 'artist' ? t.joinedPerformers : c === 'genre' ? t.joinedGenres : c === 'track' ? t.getTextAsString(F.TRCK) : c === 'year' ? t.getTextAsString(F.TDRC) || t.getTextAsString(F.TYER) : t[c]) || null
}

export class ArchivoBloques {
  readonly tag: Id3v2Tag
  readonly tagTypes = TagTypes.Id3v2
  private readonly partes: Partes
  private readonly id3: Bloque | null
  private readonly listas: Lista[] = []
  private readonly lugares: Lugar[] = []
  private readonly sueltos = new Map<Bloque | null, Lugar[]>()
  private readonly masId3 = new Map<Bloque, Id3v2Tag>()
  private idvx: { bloque: Bloque; datos: Buffer } | null = null

  private constructor(readonly name: string, fd: number, partes: Partes) {
    this.partes = partes
    const [primero, ...mas] = partes.bloques.filter((b) => /^(?:id3 |ID3 |ID32)$/.test(b.id) && b.largo > 10)
    this.id3 = primero ?? null
    for (const [n, b] of mas.entries()) {
      const de = abrirId3(datosDe(fd, b))
      this.masId3.set(b, de)
      for (const campo of CAMPOS_BLOQUE) { const v = deTag(de, campo); if (v) this.lugares.push({ campo, clave: `id3#${n + 1}/${campo}`, pos: b.desde, datos: Buffer.from(v), aiff: false, de }) }
    }
    for (const b of partes.bloques) {
      if (partes.aiff) { if (SUELTOS[b.id]) this.suelto(b.id, datosDe(fd, b), b) } else if (b.id === 'LIST') this.lista(b, datosDe(fd, b))
      else if (b.id === 'IDVX' && b.largo === 128) {
        const datos = datosDe(fd, b); this.idvx = { bloque: b, datos }
        for (const [campo, de, tope] of IDVX) this.lugares.push({ campo, espejo: true, clave: `IDVX/${campo}`, pos: b.desde, datos: datos.subarray(de, de + tope), aiff: false, tope })
      }
    }
    if (this.id3) { this.tag = abrirId3(datosDe(fd, this.id3)); return }
    this.tag = Id3v2Tag.fromEmpty()
    this.tag.version = partes.aiff ? 2 : 4 // las que creaba la librería en cada uno
    for (const c of CAMPOS_BLOQUE) { const l = this.principal(c); if (l) enTag(this.tag, c, texto(l.datos!, l.aiff)) } // entero, no solo el número
  }

  /** El archivo abierto, o null si por dentro no es un WAV ni un AIFF. */
  static abrir(file: string): ArchivoBloques | null {
    const fd = fs.openSync(file, 'r')
    try {
      const cabeza = Buffer.alloc(4); fs.readSync(fd, cabeza, 0, 4, 0)
      if (/^(?:RF64|BW64|RIFX)$/.test(cabeza.toString('latin1'))) throw new Error(T.otroWav(cabeza.toString('latin1')))
      const p = partesDe(fd); return p && new ArchivoBloques(path.resolve(file), fd, p)
    } finally { fs.closeSync(fd) }
  }

  private suelto(id: string, datos: Buffer, b: Bloque | null) {
    const n = this.lugares.filter((l) => l.clave.startsWith(id)).length, l: Lugar = { ...SUELTOS[id], clave: `${id}#${n}`, pos: b?.desde ?? this.partes.size, datos, aiff: true }
    this.lugares.push(l); this.sueltos.set(b, [...(this.sueltos.get(b) ?? []), l])
  }
  private lista(b: Bloque, d: Buffer) {
    if (d.toString('latin1', 0, 4) !== 'INFO') return
    const l: Lista = { bloque: b, subs: [], resto: Buffer.alloc(0) }
    let p = 4
    for (; p + 8 <= d.length; ) {
      const largo = d.readUInt32LE(p + 4), id = d.toString('latin1', p, p + 4)
      if (p + 8 + largo > d.length || !/^[\x20-\x7e]{4}$/.test(id)) break
      this.sumarSub(l, id, d.subarray(p + 8, p + 8 + largo)); p += 8 + largo + (largo & 1)
    }
    l.resto = d.subarray(Math.min(p, d.length)) // lo que no se entiende queda como está
    this.listas.push(l)
  }
  private sumarSub(l: Lista, id: string, datos: Buffer) {
    const n = this.listas.includes(l) ? this.listas.indexOf(l) : this.listas.length, sub: Lista['subs'][number] = { id, datos }
    if (INFO[id]) this.lugares.push(sub.lugar = { ...INFO[id], clave: `${n}/${id}#${l.subs.filter((s) => s.id === id).length}`, pos: l.bloque?.desde ?? this.partes.size, datos, aiff: false })
    l.subs.push(sub)
  }

  private de = (c: CampoBloque) => this.lugares.filter((l) => l.campo === c && l.datos)
  /** El lugar que vale, de los de siempre (no los espejos): el último del archivo que lo diga, como para ffprobe. */
  private principal = (c: CampoBloque): Lugar | undefined => this.de(c).filter((l) => !l.espejo && valorDe(l) != null).sort((a, b) => a.pos - b.pos).at(-1)

  /** La pista o la fecha en el ID3, tal como estaban. */
  volver(c: 'track' | 'year', v: string | null) { enTag(this.tag, c, v) }
  /** La pista en el ID3: queda de cuántas era. */
  pista(v: string | null) { const n = numero(v), de = this.tag.trackCount; enTag(this.tag, 'track', n && de ? `${n}/${de}` : n) }

  /** El dato como lo lee ffprobe, y así el escaneo: gana el último lugar del archivo que lo tenga. `id3`: lo que dice el ID3. */
  leido(c: CampoBloque, id3: string | null): string | null {
    const l = this.principal(c)
    return !l ? id3 : id3 == null || !this.id3 || l.pos > this.id3.desde ? valorDe(l) : id3
  }
  /** Lo que dice hoy cada lugar que es de ese dato, sin el ID3 ni los espejos. */
  valores = (c: CampoBloque): [clave: string, valor: string | null][] => this.de(c).filter((l) => !l.espejo).map((l) => [l.clave, valorDe(l)])
  /** Esos bytes, como el dato que son. */
  valorEn = (c: CampoBloque, b: Buffer) => valor(c, b, this.partes.aiff)
  /** ¿Tiene ID3 de antes, o es el que PAILA crearía al guardar? */
  get conId3() { return !!this.id3 }
  /** ¿El ID3 tiene cada artista aparte? */
  get conVarios() { return this.tag.performers.length > 1 }
  get conOtros() { return this.lugares.length > 0 }

  /** Cómo está hoy ese dato en cada lugar, para poder volver a dejarlo así (la pista y la fecha, enteras). */
  foto(c: CampoBloque, id3: string | null): LugaresDeCampo {
    return { ...(this.id3 ? { id3: c === 'track' || c === 'year' ? deTag(this.tag, c) : id3 } : {}), ...(c === 'artist' && this.conVarios ? { varios: true as const } : {}), otros: this.de(c).map((l) => [l.clave, l.datos!.toString('base64')]) }
  }

  /** Pone un dato en los lugares que no son el ID3 (ese lo escribe core/tagio.ts). `id3`: lo que decía el ID3 antes de cambiarlo. */
  poner(c: CampoBloque, v: string | null, id3: string | null, como?: LugaresDeCampo | 'iguales') {
    const hay = this.de(c), letras = this.letras(), x = enLimpio(c, v)
    if (como && como !== 'iguales') {
      const antes = new Map(como.otros)
      for (const l of hay) { const b = antes.get(l.clave); if (b != null) l.datos = Buffer.from(b, 'base64'); else if (!l.espejo) escribir(l, x, letras); antes.delete(l.clave) }
      for (const [clave, b] of antes) this.reponer(clave, Buffer.from(b, 'base64'))
      return
    }
    const decian = [id3, ...hay.filter((l) => !l.espejo).map(valorDe)]
    for (const l of hay) if (como === 'iguales' ? !this.id3 || igual(l, id3) : !l.espejo || decian.some((d) => igual(l, d))) escribir(l, x, letras)
  }
  /** En qué letras están los lugares de este archivo: el que tenga acentos lo dice, y vale para todos (también para escribir). */
  private letras(): Letras { return this.lugares.filter((l) => l.datos && !l.tope && !l.de).map((l) => letrasDe(l.datos!, l.aiff)).find((x) => x !== 'utf-8') ?? 'utf-8' }
  /** Un lugar que se había sacado (el dato quedó vacío) y vuelve. */
  private reponer(clave: string, datos: Buffer) {
    const [, n, id] = /^(?:(\d+)\/)?(.{4})/.exec(clave) ?? [], hay = this.lugares.find((l) => l.clave === clave), otro = /^id3#(\d+)\/(\w+)$/.exec(clave)
    if (hay) { hay.datos = datos; return }
    if (otro) { const de = [...this.masId3.values()][Number(otro[1]) - 1]; if (de) this.lugares.push({ campo: otro[2] as CampoBloque, clave, pos: 0, datos, aiff: false, de }); return }
    if (this.partes.aiff) { if (SUELTOS[id]) this.suelto(id, datos, null); return }
    if (!INFO[id]) return
    let l = this.listas[Number(n)] ?? this.listas[0]
    if (!l) this.listas.push(l = { bloque: null, subs: [], resto: Buffer.alloc(0) })
    this.sumarSub(l, id, datos); l.crecio = true
  }

  getTag(tipo: TagTypes) { return tipo === TagTypes.Id3v2 ? this.tag : undefined }
  dispose() { /* no deja nada abierto */ }

  /** Cada bloque que cambió, armado de nuevo (vacío: se saca); los que no están acá quedan como están. */
  private cambiados(): Map<Bloque | null, Buffer> {
    const { aiff } = this.partes, out = new Map<Bloque | null, Buffer>()
    for (const l of this.listas) {
      if (l.bloque && !l.crecio && l.subs.every((s) => !s.lugar || s.lugar.datos === s.datos)) continue
      const subs = l.subs.flatMap((s) => { const d = s.lugar ? s.lugar.datos : s.datos; return d ? [armar(false, s.id, d)] : [] })
      out.set(l.bloque, subs.length || l.resto.length ? armar(false, 'LIST', Buffer.concat([Buffer.from('INFO'), ...subs, l.resto])) : Buffer.alloc(0))
    }
    for (const [b, ls] of this.sueltos) out.set(b, Buffer.concat(ls.flatMap((l) => (l.datos ? [armar(aiff, l.clave.slice(0, 4), l.datos)] : []))))
    if (this.idvx) {
      const d = Buffer.from(this.idvx.datos)
      for (const [c, de] of IDVX) this.lugares.find((l) => l.clave === `IDVX/${c}`)!.datos!.copy(d, de)
      out.set(this.idvx.bloque, armar(false, 'IDVX', d))
    }
    const nombre = (b: Bloque | null) => (aiff || b?.id === 'ID3 ' ? 'ID3 ' : 'id3 ') // con otro nombre (en un AIFF, en minúscula) los demás programas no lo ven
    const armado = (t: Id3v2Tag, b: Bloque | null) => (t.isEmpty ? Buffer.alloc(0) : armar(aiff, nombre(b), Buffer.from(t.render().toByteArray())))
    for (const [b, t] of this.masId3) {
      const suyos = this.lugares.filter((l) => l.de === t).filter((l) => (l.datos ? valor('title', l.datos, false) : null) !== deTag(t, l.campo))
      for (const l of suyos) enTag(t, l.campo, l.datos && texto(l.datos, false))
      if (suyos.length) out.set(b, armado(t, b))
    }
    const id3 = armado(this.tag, this.id3)
    if (this.id3) out.set(this.id3, id3); else out.set(null, Buffer.concat([out.get(null) ?? Buffer.alloc(0), id3]))
    return out
  }

  save() {
    const { aiff, bloques, cierra, size, dice } = this.partes
    if (!bloques.some((b) => b.id === (aiff ? 'SSND' : 'data'))) throw new Error(T.sinSonido)
    const nuevos = this.cambiados(), agrega = nuevos.get(null) ?? Buffer.alloc(0), piezas: Pieza[] = [[0, 12]]
    const donde = cierra === 'no' ? bloques.length - 1 : bloques.length // lo nuevo, al final; si el último (casi siempre el sonido) no cierra, adelante de él
    let hasta = 12
    for (const [i, b] of bloques.entries()) {
      if (i === donde) piezas.push(agrega)
      piezas.push(nuevos.get(b) ?? [b.desde, b.fin])
      // le faltaba su byte de relleno: sin él, lo que sigue no lo encuentra nadie
      if (b.largo & 1 && b.fin === b.desde + 8 + b.largo && !nuevos.has(b) && (i + 1 < bloques.length || (agrega.length && i < donde))) piezas.push(Buffer.alloc(1))
      hasta = b.fin
    }
    if (donde === bloques.length) piezas.push(agrega)
    if (hasta < size) piezas.push([hasta, size]) // lo que sigue al último bloque y no es uno, al final como estaba
    const fd = fs.openSync(this.name, 'r+')
    try { reescribir(fd, aiff, piezas, size - hasta, cierra === 'no' ? { dice, size } : undefined) } finally { fs.closeSync(fd) }
  }
}
