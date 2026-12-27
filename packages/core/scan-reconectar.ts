// Lo que hace el escaneo (core/scan.ts) con un tema que no está donde estaba y un archivo que apareció sin fila: reconectarlos, si
// hay evidencia de que el archivo es ese tema. Qué evidencia alcanza lo dice core/mismo-tema.ts (el criterio es uno solo, también
// para las llegadas de la Bandeja); acá está el cuándo:
//   1. al terminar de recorrer, sin leer nada: VERSIÓN (mismo tamaño y fecha). También ve los archivos que cambiaron de lugar
//      entre sí (dos temas que intercambian el nombre): la fila sigue a su archivo, no al nombre. Pero una fila con su lugar
//      ocupado no se va detrás de una copia: solo se muda si otra fila viene a su lugar.
//   2. al leer cada archivo nuevo: NOMBRE (mismo nombre y tamaño; se confirma con la duración y los tags leídos).
//   3. con todo leído: SONIDO, para los que duran lo mismo que un desaparecido con huella. Recién ahí, para que el resultado no
//      dependa de qué archivo se leyó primero; cada uno se resuelve y se guarda cuando ya se decodificaron los que duran casi lo
//      mismo que él. Lo que no se llegó a comparar (se frenó, dejó de responder) no se anota ni como nuevo: el próximo escaneo lo
//      encuentra igual y sigue desde ahí.
// Lo que queda sin evidencia: el tema, desaparecido con su historia; el archivo, un tema nuevo. Tests: tests/mismo-tema.test.ts.
import type { CollectionKind } from '@paila/shared/types'
import { huellaVigente, listed, type Db } from './db'
import { findFfmpeg, type ProbeResult } from './probe'
import { pcmHash } from './audiohash'
import { SinAvance } from './sinavance'
import { anotarFalla } from './fallas'
import { CERCA, conHuella, confirmaNombre, porNombre, porSonido, porVersion, TAGS, type Archivo, type Falta, type Tags } from './mismo-tema'

export type Fila = { id: number; root_id: number; rel_path: string; size: number; mtime: number; duration: number | null; missing_at: string | null }
/** Un archivo del recorrido que hay que leer. `fila`: la que ya tiene ese lugar. `ocupada`: el lugar es de una fila que no se lista (papelera, excluida). */
export interface Encontrado extends Archivo { abs: string; kind: CollectionKind; fila?: Fila; ocupada?: boolean }
const nuevo = (t: Encontrado) => !t.fila && !t.ocupada
type FaltaDe = Falta & { fila: Fila }
const comoFalta = (r: Fila): FaltaDe => ({ id: r.id, rootId: r.root_id, rel: r.rel_path, size: r.size, mtime: r.mtime, fila: r })

export interface PorVersion {
  /** Cada fila con el archivo que es suyo (mismo tamaño y fecha): cambia de lugar y no hace falta leerlo. */
  mudanzas: { fila: Fila; a: Encontrado }[]
  /** Archivos nuevos que podrían ser un desaparecido por NOMBRE: se confirma al leerlos. */
  porNombre: Map<Encontrado, Fila>
}

/**
 * Paso 1. `faltan`: las filas cuyo archivo no apareció. `todo`: lo que hay para leer (lo nuevo y lo que cambió en su lugar); sale
 * de ahí lo que se muda, y lo que queda en un lugar que su fila dejó pasa a ser nuevo.
 */
export function mudarPorVersion(faltan: Fila[], todo: Encontrado[]): PorVersion {
  // un lugar que cambió es, a la vez, un archivo que puede ser de otra fila y una fila cuyo archivo puede estar en otro lado
  const cambiados = todo.filter((t) => t.fila)
  const { pares, disputadas } = porVersion([...faltan, ...cambiados.map((t) => t.fila!)].map(comoFalta), todo.filter((t) => !t.ocupada))
  // Dos frenos, y se repite por si sacar una arrastra a otra:
  // - una fila no puede ir a un lugar que otra fila sigue ocupando;
  // - una fila cuyo lugar sigue ocupado se va solo si otra fila viene a ocupar ese lugar (un intercambio o una rueda de verdad). Si lo
  //   que hay ahí no es de nadie (el archivo se editó, o es otro), se queda como siempre: una copia de respaldo con la misma fecha que
  //   el original de antes no se lleva la historia del tema que la persona sigue usando.
  const suLugar = new Map(cambiados.map((t) => [t.fila!.id, t]))
  for (let saco = true; saco;) {
    saco = false
    const seVan = new Set([...pares.values()].map((f) => f.id))
    for (const [a, f] of pares) {
      const lugar = suLugar.get(f.id)
      if ((a.fila && !seVan.has(a.fila.id)) || (lugar && !pares.has(lugar))) { pares.delete(a); saco = true }
    }
  }
  const mudanzas = [...pares].map(([a, f]) => ({ fila: f.fila, a }))
  const seFueron = new Set(mudanzas.map((m) => m.fila.id)), tomados = new Set(mudanzas.map((m) => m.a))
  for (let i = todo.length - 1; i >= 0; i--) {
    const t = todo[i]
    if (tomados.has(t)) todo.splice(i, 1)
    else if (t.fila && seFueron.has(t.fila.id)) t.fila = undefined // su fila se fue con su archivo: lo que hay acá es otra cosa
  }
  const enDuda = new Set([...disputadas].map((d) => d.id))
  const sinResolver = faltan.filter((r) => !seFueron.has(r.id) && !enDuda.has(r.id)).map(comoFalta)
  return { mudanzas, porNombre: new Map([...porNombre(sinResolver, todo.filter(nuevo))].map(([a, f]) => [a, f.fila])) }
}

/** Escribe las mudanzas del paso 1 (adentro de una transacción). Primero las saca de su lugar: dos filas pueden cambiarlo entre sí. */
export function anotarMudanzas(db: Db, mudanzas: PorVersion['mudanzas']) {
  const aparte = db.prepare("UPDATE files SET rel_path = '\u0001mudando/' || id WHERE id = ?")
  const poner = db.prepare('UPDATE files SET root_id = ?, rel_path = ?, missing_at = NULL WHERE id = ?')
  for (const m of mudanzas) aparte.run(m.fila.id)
  for (const m of mudanzas) poner.run(m.a.rootId, m.a.rel, m.fila.id)
}

export interface AlLeer {
  db: Db
  porNombre: Map<Encontrado, Fila>
  /** Lo leído, a la base; `id`: es ese tema, que estaba en otro lugar. */
  anotar: (t: Encontrado, m: Partial<ProbeResult>, error: string | null, id: number | null) => void
  /** Dejó de responder: no se anota, queda para el próximo escaneo. */
  dejar: (e: SinAvance, t: Encontrado) => void
  hilos: number
  cancel: () => boolean
  /** Si el escaneo está en pausa, la promesa que se cumple cuando sigue. */
  pausa?: () => Promise<void> | null
  /** Empezó a comparar el sonido (0 de `de`) y cada vez que resuelve un archivo: para que se vea el avance. */
  comparando?: (hechos: number, de: number) => void
}

/** Dos archivos con el mismo sonido duran lo mismo; el contenedor puede decirlo con una diferencia menor que la tolerancia. */
const VENTANA = 2 * CERCA

/**
 * Pasos 2 y 3. `mirar` recibe cada archivo leído y lo anota (ahora, o en `terminar` si hay que comparar el sonido). Devuelve los temas
 * reconectados. El paso 3 decodifica en orden de duración y resuelve cada archivo apenas están decodificados todos los que duran
 * casi lo mismo que él (los únicos que pueden tener su mismo sonido): así el resultado no depende del orden, se ve el avance, y si se
 * frena queda guardado lo ya comparado en vez de tirarse todo. Lo que no se llegó a resolver no se anota, ni como nuevo.
 */
export function reconectarAlLeer(o: AlLeer): { mirar: (t: Encontrado, m: Partial<ProbeResult>, error: string | null) => void; terminar: () => Promise<number[]> } {
  type Guardado = Falta & Tags
  type EnEspera = Encontrado & { m: Partial<ProbeResult>; error: string | null; duration: number; md5: string | null; oido: boolean; resuelto: boolean }
  const faltan = new Map((o.db.prepare(`SELECT f.id, f.root_id AS rootId, f.rel_path AS rel, f.size, f.mtime, f.duration,
      f.artist, f.album_artist AS albumArtist, f.title, f.album, f.track, f.year, f.genre, CASE WHEN ${huellaVigente('a', 'f')} THEN a.audio_md5 END AS md5
      FROM files f LEFT JOIN analysis a ON a.file_id = f.id WHERE f.missing_at IS NOT NULL AND ${listed('f')}`).all() as unknown as Guardado[]).map((r) => [r.id, r]))
  const huellas = conHuella(faltan.values())
  const hechas: number[] = [], enEspera: EnEspera[] = []
  const reconectar = (t: Encontrado, m: Partial<ProbeResult>, error: string | null, f: Guardado) => { faltan.delete(f.id); huellas.sacar(f); hechas.push(f.id); o.anotar(t, m, error, f.id) }
  const leido = (m: Partial<ProbeResult>): Tags & { duration?: number | null } => ({ duration: m.duration, ...Object.fromEntries(TAGS.map((k) => [k, m[k] ?? null])) })
  return {
    mirar(t, m, error) {
      if (!nuevo(t)) return o.anotar(t, m, error, null)
      const n = o.porNombre.get(t), guardado = n && faltan.get(n.id)
      if (guardado && confirmaNombre(guardado, leido(m))) return reconectar(t, m, error, guardado)
      if (huellas.hay(m.duration)) { enEspera.push({ ...t, m, error, duration: m.duration!, md5: null, oido: false, resuelto: false }); return }
      o.anotar(t, m, error, null)
    },
    async terminar() {
      if (!enEspera.length || o.cancel()) return hechas
      const ffmpeg = findFfmpeg(), cola = enEspera.sort((a, b) => a.duration - b.duration)
      const porSon = new Map<string, EnEspera[]>() // los ya decodificados, por su sonido
      let resueltos = 0, sinOir = 0, sig = 0, fin = 0
      o.comparando?.(0, cola.length)
      /**
       * Resuelve, en orden, cada archivo cuyos vecinos (los que duran casi lo mismo; están seguidos, la cola va por duración) ya se
       * decodificaron todos: con eso ya se sabe todo de ese sonido, y se resuelven juntos los que lo tienen.
       */
      const resolver = () => {
        while (sinOir < cola.length && cola[sinOir].oido) sinOir++
        for (; sig < cola.length; sig++) {
          const x = cola[sig]
          for (fin = Math.max(fin, sig); fin + 1 < cola.length && cola[fin + 1].duration - x.duration < VENTANA;) fin++
          if (fin >= sinOir) break
          if (x.resuelto) continue
          const iguales = x.md5 ? porSon.get(x.md5)!.filter((v) => !v.resuelto && Math.abs(v.duration - x.duration) < VENTANA) : [x]
          const pares = x.md5 ? porSonido(huellas.deSonido(x.md5), iguales) : new Map<EnEspera, Guardado>()
          for (const v of iguales) { v.resuelto = true; resueltos++; const f = pares.get(v); if (f) reconectar(v, v.m, v.error, f); else o.anotar(v, v.m, v.error, null) }
        }
        o.comparando?.(resueltos, cola.length)
      }
      let i = 0
      const oir = async () => {
        while (i < cola.length && !o.cancel()) {
          await o.pausa?.()
          if (o.cancel()) break
          const x = cola[i++]
          // ¿sigue habiendo con quién compararlo? (pudo reconectarse por el nombre o con otro archivo mientras tanto)
          if (ffmpeg && huellas.hay(x.duration)) try { x.md5 = await pcmHash(ffmpeg, x.abs) } catch (e) {
            if (e instanceof SinAvance) { o.dejar(e, x); x.resuelto = true; resueltos++ } // no se anota: en el próximo escaneo
            else anotarFalla('comparar el sonido de un archivo que reapareció (escaneo)', e)
          }
          if (x.md5) porSon.set(x.md5, [...(porSon.get(x.md5) ?? []), x])
          x.oido = true
          resolver()
        }
      }
      await Promise.all(Array.from({ length: Math.max(1, Math.min(o.hilos, cola.length)) }, oir))
      return hechas
    },
  }
}
