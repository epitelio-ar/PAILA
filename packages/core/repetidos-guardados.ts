// Los grupos de repetidos quedan en la base (MASTERPLAN-5, 3.2): los arma Duplicados al buscar, o el estado de la colección cuando el
// análisis termina (core/estado.ts). Salís de Duplicados y volvés, y la lista sigue ahí, sin buscar de nuevo. Al leerla se pone al día:
// lo que ya se fue a la papelera o ya no está sale; un grupo con un archivo que cambió desde la búsqueda (lo editaste, se reemplazó)
// no se muestra, porque esa comparación ya no vale (se cuenta en `cambiaron`, para buscar de nuevo); los grupos que dejaste como
// están no vuelven; y cada grupo dice qué copia se queda en lo que ya está para aplicar.
// Los grupos se guardan con el número del criterio que los armó (CRITERIO): lo que armó un criterio anterior no se muestra ni se
// propone, hay que buscar de nuevo (E179: el de antes tildaba sacar temas de adentro de un disco). Lo ya sumado a la papelera con
// otro criterio no cuenta al leer y se retira al guardar (core/propuestas.ts, `retirarDeOtroCriterio`): también lo elegido «a mano» con la
// versión anterior, que ahí era aceptar con un botón lo que PAILA había tildado.
import type { Db } from './db'
import { anotarDevueltos, dejadosRepetidos } from './identidad/base'
import { canalesDe, COLUMNAS_CANALES } from './identidad/mezcla'
import { CRITERIO } from './identidad/politica'
import { ausentes } from './la-que-queda'
import { guardarResultado, leerResultado, proponerPapelera, propuestas, retirarDeOtroCriterio } from './propuestas'
import { alinear, contexto } from './repetidos-dicho'
import { mirarGrupos, type Entrada } from './repetidos-mirar'
import { sumadoAMano } from './revision-apagados'
import type { DupGroup, RepetidosAlDia } from '@paila/shared/types'
import { grupoEnIdioma } from './duplicates.textos'

/** `parcial`: se buscó en una sola carpeta; de lo demás no dice nada. */
export interface Guardados { grupos: DupGroup[]; versiones: Record<number, [number, number]>; criterio?: number; parcial?: boolean }

export function guardarRepetidos(db: Db, grupos: DupGroup[], parcial = false) {
  retirarDeOtroCriterio(db)
  anotarDevueltos(db)
  const ver = db.prepare('SELECT size, mtime FROM files WHERE id = ?')
  const versiones: Guardados['versiones'] = {}
  for (const g of grupos) for (const i of g.items) { const v = ver.get(i.id) as { size: number; mtime: number } | undefined; if (v) versiones[i.id] = [v.size, v.mtime] }
  guardarResultado(db, 'repetidos', { grupos, versiones, criterio: CRITERIO, ...(parcial ? { parcial } : {}) } satisfies Guardados)
  alinear(db) // una copia sumada por otra que ya no es su par (el grupo se partió, o cambió alguna de las dos) sale de la lista
}

/**
 * Lo último encontrado, al día con la música de hoy; null si nunca se buscó. Las copias de un disco que no está no cuentan: no se puede
 * comprobar que sigan ahí (core/la-que-queda.ts). `esperan`: cuántos grupos tienen alguna, y qué falta conectar.
 */
export function repetidosAlDia(db: Db): RepetidosAlDia | null {
  const r = leerResultado<Guardados>(db, 'repetidos')
  if (!r || r.datos.criterio !== CRITERIO) return null
  const hoy = db.prepare(`SELECT f.size, f.mtime, f.root_id AS raiz, f.trashed_at AS t, COALESCE(f.missing_at, f.excluded_at) AS m, f.rel_path AS rel, f.artist, f.title, ${COLUMNAS_CANALES}
    FROM files f LEFT JOIN analysis a ON a.file_id = f.id WHERE f.id = ?`)
  const escribio = db.prepare('SELECT 1 FROM journal WHERE file_id = ? AND applied_at >= ? LIMIT 1')
  const dejados = dejadosRepetidos(db)
  const sinDisco = ausentes(db), discos = new Set<string>()
  let esperan = 0
  const entradas: Entrada[] = []
  let cambiaron = 0
  for (const g of r.datos.grupos ?? []) {
    let cambio = false
    const lejos = new Set<string>()
    const vistos = g.items.flatMap((i) => {
      const f = hoy.get(i.id) as { size: number; mtime: number; raiz: number; t: string | null; m: string | null; rel: string; artist: string | null; title: string | null; channels: number | null; corr: number | null } | undefined
      if (!f || f.t || f.m) return []
      if (sinDisco.has(f.raiz)) { lejos.add(sinDisco.get(f.raiz)!); return [] }
      const v = r.datos.versiones?.[i.id]
      // lo que escribió PAILA misma (nombres, tags, tapas) no cambia el sonido: la comparación sigue valiendo
      if (v && (v[0] !== f.size || Math.abs(v[1] - f.mtime) > 2000) && !escribio.get(i.id, r.at)) cambio = true
      // el nombre y los tags de hoy: si lo editaste desde la ficha, el grupo lo muestra así (el autor, 08/12). Y si es mono o estéreo:
      // dos copias iguales en todo lo demás se veían iguales, y se podía tirar la que no era (prueba con personas, 29/12)
      return [{ ...i, rel: f.rel, artist: f.artist, title: f.title, canales: canalesDe(f.channels, f.corr).canales }]
    })
    if (cambio) { cambiaron++; continue }
    if (lejos.size && !g.items.every((i) => dejados.has(i.id))) { esperan++; for (const f of lejos) discos.add(f) }
    entradas.push({ g: grupoEnIdioma(g), hoy: vistos })
  }
  // qué va, por cuál y qué espera a la persona: core/repetidos-mirar.ts, con lo que dijo, lo que está en la lista y lo que PAILA recomienda
  const grupos = mirarGrupos(entradas, contexto(db, propuestas(db, 'papelera'), true, dejados))
  return { grupos, at: r.at, cambiaron, ...(esperan ? { esperan: { grupos: esperan, falta: [...discos] } } : {}) }
}

/**
 * El botón «Sumar» de Duplicados: lo tildado pasa a la lista, elegido a mano, y reemplaza lo que hubiera de esos grupos. Lee lo que la persona
 * dijo y no lo cambia. Entra solo lo que sigue yendo por esa misma copia: si algo cambió desde que se dibujó la pantalla, no.
 */
export function sumarRepetidos(db: Db, items: [number, number | null][], grupo: number[]) {
  const van = new Map((repetidosAlDia(db)?.grupos ?? []).flatMap((g) => g.van.map((v) => [v.id, v.por] as const)))
  const entraron = proponerPapelera(db, items.filter(([id, por]) => van.has(id) && van.get(id) === por).map(([id, kept]) => ({ id, kept })), 'Duplicados', grupo) // idioma-ok: el motivo de la tanda
  sumadoAMano(db, { papelera: entraron })
}
