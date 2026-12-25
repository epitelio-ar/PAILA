// NAPIA: las notas de cada elección (13/12, estrategia 3 del informe «de quién bajar»; docs/pruebas/2026-12-13-napia-elegir-copia.md).
// Hasta ahora quedaba solo lo que se bajó: de las bajadas buenas no se sabía la carpeta, de las fallas un solo usuario, y de la
// búsqueda nada más que el elegido. Así no se puede rehacer la elección con otra regla sin volver a bajar. Desde ahora, en la
// carpeta de datos de NAPIA (`apuntes/AAAA-MM-DD.jsonl`, un renglón JSON por cosa), sin salir nunca de esta compu:
// - `busqueda`: los primeros 20 resultados que tenía cada tema para elegir (sockseek 3.1.0-napia.5, download_start `candidates`),
//   con lo que anuncia cada uno (formato, peso, duración, kbps, Hz, bits, lugar libre, velocidad, cola), cuántos de los 20 están
//   en esa misma carpeta, si el nombre del archivo tiene el título, y la duración pedida;
// - `intento`: cada intento, bueno o malo: el puesto que tenía entre los resultados, si conectó o no (y cuánto tardó en rendirse),
//   si lo rechazó (cola llena, no compartido…), cómo terminó, cuánto tardó y a qué velocidad real bajó;
// - `calidad`: lo que dijo la revisión de PAILA de lo que llegó (buena, trucha, dañada) o que se cortó por lenta;
// - `acoustid` (E211, 25/12): lo que contestó AcoustID cuando se le preguntó si un archivo era el tema pedido (cada resultado con su
//   puntaje y sus grabaciones: número de MusicBrainz, título, artistas, duración, disco) y qué se decidió con eso. Solo se guarda;
// - en cada renglón, el estado del puerto (abierto o cerrado) y si había un problema con el servidor en ese momento.
// **Sin nombres:** el usuario y la carpeta van como un código (los primeros 12 caracteres del SHA-256 con una sal propia de esta
// compu, `apuntes/sal.txt`, que no sale de acá): se puede ver que dos intentos fueron del mismo usuario o de la misma carpeta, no
// quién era. El tema sí va con su nombre (es de tu lista). Con tope: se borra lo de más de 90 días y, si todo pasa de 30 MB, lo
// más viejo primero. Tests: tests/napia-apuntes.test.ts.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { Anuncio, TrackProgress } from '@paila/shared/napia'
import { apartarArchivo, escribirArchivo, leerArchivo } from '../datos/ajustes'
import type { Hecho } from './fama'
import type { RespuestaAcoustid } from './huella'
import { falloDe, type EventoIntento } from './intento'

/** El código de un usuario con la sal de esta compu (también para carpetas-enteras.jsonl: apuntes-carpeta.ts). */
export const codigoCon = (sal: string, x: string) => crypto.createHash('sha256').update(`${sal}\u0000${x}`).digest('hex').slice(0, 12)

/** De lo que contesta AcoustID: cuántos resultados y cuántas grabaciones de cada uno se anotan (suele contestar uno o dos). */
export const MAX_ACOUSTID = 5
export const MAX_GRABACIONES = 10
/** Cuántos resultados de cada búsqueda se anotan. */
export const MAX_RESULTADOS = 20
/** Tope de todo lo anotado y de cuánto tiempo se guarda. */
export const MAX_BYTES = 30 * 1024 * 1024
export const MAX_DIAS = 90

export interface Contexto {
  /** El puerto de escucha: abierto (desde afuera o por el router), cerrado, o no se sabe todavía. */
  puerto: 'abierto' | 'cerrado' | null
  /** Un problema con el servidor de Soulseek en ese momento (el tipo: «caido», «echado»…), o null. */
  servidor: string | null
}

export interface ApuntesOpciones {
  /** La carpeta donde van (en NAPIA, <datos>/apuntes). */
  carpeta: string
  /** La sal de los códigos (de fábrica, la de `sal.txt`, que se crea al azar la primera vez). */
  sal?: string
  contexto?: () => Contexto
  ahora?: () => Date
  maxBytes?: number
  maxDias?: number
}

/** Sin mayúsculas, acentos ni signos: para ver si el nombre del archivo tiene el título. */
const plano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
/** La carpeta de un archivo de otro usuario (Soulseek usa «\»). */
export const carpetaDe = (archivo: string) => archivo.replace(/[\\/][^\\/]*$/, '')
const nombreDe = (archivo: string) => archivo.split(/[\\/]/).pop() ?? archivo

/** Lo que se anota de lo que anuncia un archivo (sin la ruta: esa va como código). */
const anuncioCorto = (a: Anuncio) => ({ ext: a.ext, peso: a.peso, dur: a.duracion, kbps: a.kbps, hz: a.hz, bits: a.bits, libre: a.libre, vel: a.velocidad, cola: a.cola, duda: a.duda })

interface Abierto { u: string; c: string; desde: number; puesto: number }

/** Marca lo que hay que volver código cuando se pueda leer la sal (nunca llega al disco). */
const SIN_CODIGO = '\u0000sin-codigo\u0000'
/** Cuántos renglones esperan la sal como mucho (después se pierden los más viejos: son notas). */
const MAX_ESPERAN = 2000

export class Apuntes {
  private sal: string | null
  /** Los renglones que esperan la sal: solo en memoria, porque todavía llevan los nombres. */
  private readonly esperan: { dia: string; r: Record<string, unknown> }[] = []
  private readonly abiertos = new WeakMap<TrackProgress, Abierto>()
  /** Lo último anotado de la búsqueda de cada tema (para no repetirla en cada intento). */
  private readonly ultimaBusqueda = new WeakMap<TrackProgress, string[]>()
  private escritos = 0
  private dia = ''
  /** El día de hoy ya pasó el tope: no se anota más hasta mañana. */
  private lleno = false

  constructor(private readonly o: ApuntesOpciones) {
    this.sal = o.sal ?? Apuntes.sal(o.carpeta)
    this.limpiar()
  }

  /**
   * La sal de esta compu: se crea al azar la primera vez y no sale de acá. null: está, pero otro programa la tiene tomada; no se inventa
   * otra (hasta el 23/12 sí, y los apuntes de antes ya no se podían juntar con los nuevos: E211).
   */
  static sal(carpeta: string): string | null {
    const f = path.join(carpeta, 'sal.txt'), r = leerArchivo(f)
    if (r.estado === 'tomado') return null
    if (r.estado === 'ok' && r.valor.trim().length >= 16) return r.valor.trim()
    const s = crypto.randomBytes(16).toString('hex')
    try { if (r.estado !== 'falta') apartarArchivo(f); escribirArchivo(f, s); return s } catch { return null }
  }

  /** El código de un usuario o de una carpeta: el mismo siempre en esta compu, y no deja saber cuál era. Sin la sal, queda marcado para después. */
  codigo(x: string): string { return this.sal ? codigoCon(this.sal, x) : `${SIN_CODIGO}${x}` }

  /** Escucha los intentos de una corrida (Progress.alEvento). `pedida`: la duración del tema en la lista (segundos). */
  escuchar(lista: string, pedida: (t: TrackProgress) => number | null = () => null): (e: EventoIntento) => void {
    const lc = this.codigo(`lista\u0000${lista}`)
    return (e) => {
      const tema = `${e.tema.artist ? `${e.tema.artist} - ` : ''}${e.tema.title}`
      if (e.tipo === 'inicio') {
        const previo = this.abiertos.get(e.tema)
        if (previo) this.cerrarIntento(lc, tema, e.tema, previo, { res: 'cambio' })
        const u = this.codigo(e.usuario), c = this.codigo(`${e.usuario}\u0000${carpetaDe(e.archivo)}`)
        let puesto = -1
        if (e.candidatos?.length) {
          const cands = e.candidatos.slice(0, MAX_RESULTADOS).map((x) => ({ u: this.codigo(x.usuario), c: this.codigo(`${x.usuario}\u0000${carpetaDe(x.archivo)}`), titulo: plano(nombreDe(x.archivo)).includes(plano(e.tema.title)), ...anuncioCorto(x.anuncio) }))
          const firma = cands.map((x) => `${x.u}/${x.c}/${x.peso}`)
          puesto = cands.findIndex((x) => x.u === u && x.c === c)
          const antes = this.ultimaBusqueda.get(e.tema)
          if (!antes || antes.join('|') !== firma.join('|')) {
            this.ultimaBusqueda.set(e.tema, firma)
            const enCarpeta = new Map<string, number>()
            for (const x of cands) enCarpeta.set(x.c, (enCarpeta.get(x.c) ?? 0) + 1)
            this.escribir({ ev: 'busqueda', lista: lc, tema, pedida: pedida(e.tema), resultados: cands.map((x) => ({ ...x, enCarpeta: enCarpeta.get(x.c) })) })
          }
        }
        this.abiertos.set(e.tema, { u, c, desde: this.ahora().getTime(), puesto })
        this.escribir({ ev: 'inicio', lista: lc, tema, u, c, puesto, ...anuncioCorto(e.anuncio) })
      } else if (e.tipo === 'fallo') {
        const a = this.abiertos.get(e.tema) ?? { u: this.codigo(e.usuario), c: this.codigo(`${e.usuario}\u0000${carpetaDe(e.archivo)}`), desde: this.ahora().getTime(), puesto: -1 }
        // más de un intento: sockseek reintentó porque se había cortado el servidor (no es culpa del otro)
        this.cerrarIntento(lc, tema, e.tema, a, { res: falloDe(e.error, e.mensaje), error: e.error || null, servidorCortado: e.intento > 1 || e.maxIntentos > 1 })
      } else {
        const a = this.abiertos.get(e.tema)
        if (!a) return
        const t = e.tema
        const vel = t.state === 'bajado' && t.total && t.msBajada ? Math.round((t.total / t.msBajada) * 1000) : null
        this.cerrarIntento(lc, tema, t, a, { res: t.state, bytes: t.total ?? null, vel })
      }
    }
  }

  /**
   * Lo que dijo la revisión de lo que llegó de ese usuario (ControlOpciones.fama), o que se cortó por lento. `nota`: la de esta
   * revisión; sin el dato, la que tenga el tema (que puede ser la de la copia anterior: por eso el control la pasa).
   */
  calidad(tema: TrackProgress | null | undefined, usuario: string, hecho: Hecho, nota?: string | null) {
    if (hecho.tipo === 'sinConexion') return
    const archivo = tema?.archivo ?? ('archivo' in hecho ? hecho.archivo : null) ?? null
    this.escribir({
      ev: 'calidad', tema: tema ? `${tema.artist ? `${tema.artist} - ` : ''}${tema.title}` : null, u: this.codigo(usuario),
      c: archivo ? this.codigo(`${usuario}\u0000${carpetaDe(archivo)}`) : null, entrega: hecho.tipo, nota: nota !== undefined ? nota : tema?.calidad?.nota ?? null,
    })
  }

  /** Lo que contestó AcoustID de un archivo que llegó para ese tema (huella.ts, `preguntar`) y qué se decidió: es el tema, es otro, o no sabe. */
  acoustid(tema: { artist: string; title: string }, duracion: number | null, r: RespuestaAcoustid, usuario?: string | null) {
    this.escribir({
      ev: 'acoustid', tema: `${tema.artist ? `${tema.artist} - ` : ''}${tema.title}`, dur: duracion == null ? null : Math.round(duracion), u: usuario ? this.codigo(usuario) : null,
      dijo: r.dijo === true ? 'es' : r.dijo === false ? 'otro' : 'noSabe', ...(r.error ? { error: r.error } : {}), de: r.hits?.length ?? null,
      resultados: r.hits?.slice(0, MAX_ACOUSTID).map((h) => ({ puntaje: h.score, de: h.recordings.length, grabaciones: h.recordings.slice(0, MAX_GRABACIONES).map((g) => ({
        id: g.id ?? null, titulo: g.title, artistas: g.credit.map((c) => c.name), dur: g.length, disco: g.release ?? null, ...(g.odd ? { rara: true } : {}) })) })) ?? null,
    })
  }

  private cerrarIntento(lista: string, tema: string, t: TrackProgress, a: Abierto, fin: Record<string, unknown>) {
    this.abiertos.delete(t)
    this.escribir({ ev: 'intento', lista, tema, u: a.u, c: a.c, puesto: a.puesto, ms: this.ahora().getTime() - a.desde, ...fin })
  }

  private ahora() { return this.o.ahora?.() ?? new Date() }

  /** Un renglón, con la hora, el puerto y el servidor. Si no se puede escribir, se pierde (las notas no frenan nada). */
  private escribir(r: Record<string, unknown>) {
    const ahora = this.ahora(), dia = ahora.toISOString().slice(0, 10)
    const ctx = this.o.contexto?.() ?? { puerto: null, servidor: null }
    try {
      if (dia !== this.dia || ++this.escritos % 500 === 0) { this.dia = dia; this.limpiar() }
      if (this.lleno) return
      this.esperan.push({ dia, r: { v: 1, at: ahora.toISOString(), ...r, puerto: ctx.puerto, servidor: ctx.servidor } })
      const sal = this.sal ??= Apuntes.sal(this.o.carpeta)
      if (!sal) { if (this.esperan.length > MAX_ESPERAN) this.esperan.shift(); return }
      fs.mkdirSync(this.o.carpeta, { recursive: true })
      const codigos = (_k: string, v: unknown) => (typeof v === 'string' && v.startsWith(SIN_CODIGO) ? codigoCon(sal, v.slice(SIN_CODIGO.length)) : v)
      for (const x of this.esperan.splice(0)) fs.appendFileSync(path.join(this.o.carpeta, `${x.dia}.jsonl`), JSON.stringify(x.r, codigos) + '\n')
    } catch { /* sin lugar o sin permiso */ }
  }

  /** Borra lo de más de MAX_DIAS y, si todo pasa de MAX_BYTES, lo más viejo primero (nunca el día de hoy entero). */
  limpiar() {
    let archivos: { f: string; dia: string; bytes: number }[]
    try {
      archivos = fs.readdirSync(this.o.carpeta).filter((f) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(f))
        .map((f) => ({ f: path.join(this.o.carpeta, f), dia: f.slice(0, 10), bytes: fs.statSync(path.join(this.o.carpeta, f)).size }))
        .sort((a, b) => a.dia.localeCompare(b.dia))
    } catch { return }
    const hoy = this.ahora().toISOString().slice(0, 10)
    const limite = new Date(this.ahora().getTime() - (this.o.maxDias ?? MAX_DIAS) * 24 * 3600_000).toISOString().slice(0, 10)
    let total = archivos.reduce((n, a) => n + a.bytes, 0)
    this.lleno = (archivos.find((a) => a.dia === hoy)?.bytes ?? 0) > (this.o.maxBytes ?? MAX_BYTES)
    for (const a of archivos) {
      if (a.dia === hoy) break
      if (a.dia >= limite && total <= (this.o.maxBytes ?? MAX_BYTES)) continue
      try { fs.rmSync(a.f, { force: true }); total -= a.bytes } catch { /* en uso */ }
    }
  }
}
