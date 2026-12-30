// Lo que Organizar sabe de la biblioteca antes de decidir adónde va cada tema: cómo se escribe cada artista y cada disco, qué discos
// llegaron juntos, cuántos temas tiene cada uno y qué carpetas ya existen. No depende de la forma elegida, así que se prepara una vez
// y sirve para varias (`con`). Lo usan el plan entero (core/organizer.ts) y los ejemplos de «¿Cómo querés tus carpetas?»
// (core/organizer-ejemplos.ts): con las mismas dos piezas, un ejemplo dice lo mismo que después hace la opción.
import path from 'node:path'
import { visible, type Db } from './db'
import { dejadosDe } from './estado-dejar'
import { carpetasDelDisco } from './mayusculas-disco'
import { loose } from './names'
import { COMPILATION_HERE, VARIOS, folderArtistOf, targetFor, type TagRow } from './organizer'
import { discoJunto } from './organizer-disco-junto'
import { conFuturo, type Futuro } from './organizer-futuro'
import { anioPorDisco, officialSpelling, wholeNames } from './organizer-names'
import { unificarCarpetas } from './organizer-unificar'
import { setReason } from '@paila/shared/sets'
import type { OrganizeOptions } from '@paila/shared/types'

export interface Preparados {
  /** Los temas, con el artista y el disco como los usa la carpeta (los tags de verdad no se tocan). */
  rows: TagRow[]
  /** Los sets (por qué lo son), lo dejado como está y los que esperan una decisión: no se mueven, pero ocupan su lugar. */
  sets: Map<number, string>; dejados: ReadonlySet<number>
  quieto(t: TagRow): boolean
  /** Las cuentas de una forma. Cada vista previa pide las suyas: `lugar` recuerda cómo se pidió primero cada carpeta nueva. */
  con(opts: OrganizeOptions, rootPath: (rootId: number) => string | null): {
    /** Va suelto en la carpeta del artista: sin disco, el único de su disco, o de un compilado que no está junto. */
    suelto(t: TagRow): boolean
    /** Adónde va, con cada carpeta como ya está escrita; null si le faltan datos. */
    lugar(t: TagRow, suelto: boolean): string | null
    /** Lo mismo como lo pide la regla, sin mirar cómo está escrita cada carpeta ni recordar que la pidió: para comparar, con `clave`. */
    pide(t: TagRow, suelto: boolean): string | null
    /** Cuántos temas de su disco hay hoy en su carpeta (contándolo): con quién vive. */
    juntos(t: TagRow): number
  }
}

export function prepararTemas(db: Db, futuro: Futuro, quietos?: ReadonlySet<number>): Preparados {
  const rows = conFuturo(db, db.prepare(
    `SELECT id, root_id AS rootId, rel_path AS rel, ext, kind, artist, album_artist AS albumArtist, title, album, track, year, genre, duration
     FROM files WHERE ${visible()} AND error IS NULL AND kind = 'musica' ORDER BY root_id, rel_path`,
  ).all() as unknown as TagRow[], futuro)
  const dejados = dejadosDe(db, 'carpetas') // "Dejar como está" (core/estado.ts): no se mueve, pero su lugar sigue ocupado
  const whole = wholeNames(db, rows); for (const r of rows) r.whole = whole // "Earth, Wind & Fire" no se corta en la coma
  unificarCarpetas(rows, whole, officialSpelling(db, rows)) // una carpeta por artista y por disco (organizer-unificar.ts)
  discoJunto(rows, (r) => !!setReason(r.rel, r.duration, r) || !!quietos?.has(r.id)) // un disco que llegó junto queda junto (organizer-disco-junto.ts)
  // la carpeta de un disco se arma solo con 2 temas o más de ese disco; uno solo va directo a la carpeta del artista
  const albumKey = (r: TagRow) => `${r.rootId}|${loose(folderArtistOf(r))}|${loose(r.album ?? '')}`
  anioPorDisco(rows, albumKey) // un disco, una carpeta: el año más repetido entre sus temas (organizer-names.ts)
  const dirOf = (r: TagRow) => `${r.rootId}|${path.posix.dirname(r.rel)}`
  const sets = new Map<number, string>(), perDir = new Map<string, number>(), delDisco = new Map<string, TagRow[]>()
  for (const r of rows) {
    perDir.set(dirOf(r), (perDir.get(dirOf(r)) ?? 0) + 1)
    const why = setReason(r.rel, r.duration, r)
    if (why) { sets.set(r.id, why); continue }
    if (!r.album || quietos?.has(r.id)) continue
    const k = albumKey(r), l = delDisco.get(k); if (l) l.push(r); else delDisco.set(k, [r])
  }
  return {
    rows, sets, dejados,
    quieto: (t) => sets.has(t.id) || dejados.has(t.id) || !!quietos?.has(t.id),
    con(opts, rootPath) {
      const enDisco = carpetasDelDisco(db, rootPath) // cada carpeta como ya está escrita (core/mayusculas-disco.ts)
      // cuántos temas del disco se pueden ordenar con esta forma, en total y en cada carpeta de hoy
      const cuentas = new Map<string, { n: number; en: Map<string, number> }>()
      const cuenta = (k: string) => {
        let c = cuentas.get(k)
        if (!c) {
          cuentas.set(k, c = { n: 0, en: new Map() })
          for (const r of delDisco.get(k) ?? []) if (targetFor(r, opts, false)) { c.n++; c.en.set(dirOf(r), (c.en.get(dirOf(r)) ?? 0) + 1) }
        }
        return c
      }
      const pide = (t: TagRow, suelto: boolean) => {
        const x = targetFor(t, opts, suelto)
        // "solo carpetas": la carpeta de la regla con el nombre que ya tiene (01/11: 886 se renombraban por el n.º de pista)
        return x && (opts.soloCarpetas ? path.posix.join(path.posix.dirname(x), path.posix.basename(t.rel)) : x)
      }
      return {
        pide,
        juntos: (t) => (t.album ? cuenta(albumKey(t)).en.get(dirOf(t)) ?? 0 : 0),
        suelto(t) {
          if (!t.album) return true
          const c = cuenta(albumKey(t))
          if (c.n < 2) return true
          if (!t.albumArtist || !VARIOS.test(t.albumArtist.trim())) return false
          const aca = c.en.get(dirOf(t)) ?? 0 // un compilado que no está junto donde está hoy (COMPILATION_HERE)
          return aca < COMPILATION_HERE || aca * 2 < (perDir.get(dirOf(t)) ?? 0)
        },
        lugar(t, suelto) {
          const x = pide(t, suelto)
          return x && enDisco(t.rootId, x)
        },
      }
    },
  }
}
