// Los ejemplos de «¿Cómo querés tus carpetas?»: unos pocos temas y adónde irían con cada forma. Antes se armaba el plan entero de la
// biblioteca por cada opción y en el proceso principal: con 20.000 temas y la pregunta sin contestar, la ventana quedaba clavada 36 s
// (medido en Windows, 27/12). Ahora se prepara la biblioteca una vez para todas las opciones, se eligen los temas y se calcula el lugar
// de esos, con las mismas piezas que el plan (core/organizer-preparar.ts): lo que dice un ejemplo es lo que hace la opción. Un tema que
// chocaría con otro no sirve de ejemplo, así que no hace falta saber quién se queda con el lugar: alcanza con ver que nadie más lo pide.
import path from 'node:path'
import type { Db } from './db'
import { loose } from './names'
import { folderArtistOf, mainArtist, usable, variosName, type TagRow } from './organizer'
import { prepararTemas } from './organizer-preparar'
import { clave } from './mayusculas-disco'
import { generoPrincipal } from '@paila/shared/generos'
import { anioDe, numeroDe } from './organizer-names'
import type { OrganizeOptions } from '@paila/shared/types'

/** Un tema de ejemplo: dónde está y adónde iría. */
export interface EjemploCarpeta { fileId: number; from: string; to: string }

/** Cuántas carpetas distintas alcanzan (la pantalla muestra dos o tres temas de carpetas distintas) y hasta cuántos temas se buscan los que tienen todos los datos. */
const CARPETAS = 4, BUSCAR_ENTEROS = 3000
/** Un título que comparten más temas que esto no se mira: hay otros para mostrar. */
const PARECIDOS = 200
/** Si así quedan menos de tres ejemplos (250 temas «Tema 1»… «Tema 250»), cuántos de esos se miran igual, y cuántos parecidos se comparan en total por forma: con tope, no crece con la biblioteca. */
const DIFICILES = 200, COMPARAR = 2_000_000
/** El orden de los candidatos: salteado y siempre el mismo, igual que `elegirEjemplos` (ui/ordenarRegla.ts), para que las opciones muestren los mismos temas. */
export const mezcla = (id: number) => Math.imul(id ^ 0x5bd1e995, 2654435761) >>> 0

const sinExt = (rel: string) => path.posix.basename(rel, path.posix.extname(rel))
const juntar = (m: Map<string, TagRow[]>, k: string, r: TagRow) => { if (!k) return; const l = m.get(k); if (l) l.push(r); else m.set(k, [r]) }

/** `fuera`: los que no sirven de ejemplo aunque se muevan (los de una carta «¿Son el mismo?» sin contestar). */
export function ejemplosDe(db: Db, rootPath: (rootId: number) => string | null, opciones: OrganizeOptions[], quietos?: ReadonlySet<number>, fuera?: ReadonlySet<number>): EjemploCarpeta[][] {
  const p = prepararTemas(db, true, quietos), { rows } = p
  // quién puede pedir el mismo lugar que otro: los que se llaman igual, y el que ya está en un archivo con ese nombre
  const seLlama = new Map<string, TagRow[]>(), porArchivo = new Map<string, TagRow[]>()
  const nombres = (r: TagRow) => { const t = usable(r), k = loose(t.title ?? ''); return new Set([k, k.replace(/^\d+|\d+$/g, ''), loose(`${t.artist ?? ''}${t.title ?? ''}`)]) }
  // un género o un disco escrito de dos formas ("Cumbia" y "cumbia") es una sola carpeta, con el nombre del primero que la pide
  const escrito = { genero: new Map<string, TagRow[]>(), album: new Map<string, TagRow[]>() }
  const llaves = new Map<TagRow, { titulo: string; archivo: string }>() // ya limpias, para comparar de a muchos
  for (const r of rows) {
    const archivo = loose(sinExt(r.rel)); juntar(porArchivo, archivo, r)
    if (p.quieto(r)) continue
    llaves.set(r, { titulo: loose(usable(r).title ?? ''), archivo })
    for (const k of nombres(r)) juntar(seLlama, k, r)
    juntar(escrito.genero, clave(generoPrincipal(r.genre) ?? ''), r); juntar(escrito.album, clave(r.album ?? ''), r)
  }
  // los que pueden ir a la carpeta de cada artista (un tema de compilado, a la de «Varios Artistas» o a la suya); se arma solo si hace falta
  const artistas = (r: TagRow) => new Set([loose(folderArtistOf(r)), loose(variosName(mainArtist(r.folderArtist ?? usable(r).artist ?? '', r.whole)))])
  let porArtista: Map<string, TagRow[]> | null = null
  const delArtista = (t: TagRow) => {
    if (!porArtista) { porArtista = new Map(); for (const r of rows) if (!p.quieto(r)) for (const k of artistas(r)) juntar(porArtista, k, r) }
    return [...artistas(t)].map((k) => porArtista!.get(k) ?? [])
  }
  const candidatos = rows.filter((r) => !p.quieto(r) && !fuera?.has(r.id) && loose(r.title ?? '')).sort((a, b) => mezcla(a.id) - mezcla(b.id))

  return opciones.map((o) => {
    const { suelto, lugar, pide } = p.con(o, rootPath)
    const va = (t: TagRow) => lugar(t, suelto(t))
    /** Adónde quiere ir otro, para comparar: con `va` quedaría como el primero que pidió su carpeta, y el ejemplo la escribía distinto que el plan. */
    const querria = (t: TagRow) => {
      const solo = suelto(t), a = [clave(pide(t, solo) ?? '')]
      if (solo && t.album) a.push(clave(pide(t, false) ?? '')) // si su lugar está ocupado, el plan lo manda a la carpeta de su disco
      return a
    }
    const pedidas = new Set<TagRow[]>()
    /** Pide las carpetas en el orden del plan cuando hay más de una forma de escribirlas. */
    const enOrden = (de: TagRow[] | undefined, forma: (t: TagRow) => string | null, primero = false) => {
      if (!de || pedidas.has(de)) return
      pedidas.add(de)
      if (new Set(de.map(forma)).size < 2) return
      for (const t of de) if (va(t) && primero) return // con la carpeta sola en su nivel, el primero que la pide ya le puso el nombre
    }
    const usa = (campo: RegExp) => campo.test(o.rule)
    const [conGenero, conDisco, conAnio, conN] = [usa(/%g[eé]nero%/i), usa(/%[aá]lbum%/i), usa(/%a[nñ]i?o%/i), usa(/%n%/i)]
    const niveles = o.rule.split('/').filter((s) => s.trim()).length + (o.dest ? o.dest.split('/').filter((s) => s.trim()).length : 0)
    const desde = o.dest ? 1 : 0, generoSolo = /^\s*\/?\s*%g[eé]nero%\s*\//i.test(o.rule)
    const enteros: EjemploCarpeta[] = [], otros: EjemploCarpeta[] = [], carpetas = { enteros: new Set<string>(), otros: new Set<string>() }

    const mirar = (t: TagRow, parecidos: TagRow[][]) => {
      if (conGenero) enOrden(escrito.genero.get(clave(generoPrincipal(t.genre) ?? '')), (x) => generoPrincipal(x.genre), generoSolo)
      if (conDisco) enOrden(escrito.album.get(clave(t.album ?? '')), (x) => x.album)
      const to = va(t)
      if (!to || to === t.rel) return
      // ¿alguien más pide ese lugar, ya está ahí, o quiere el lugar donde está este?
      const suyo = clave(to), hoy = clave(t.rel)
      const otro = (r: TagRow) => r !== t && r.rootId === t.rootId
      if ((porArchivo.get(loose(sinExt(to))) ?? []).some((r) => otro(r) && clave(r.rel) === suyo)) return
      if (parecidos.some((l) => l.some((r) => { if (!otro(r) || p.quieto(r)) return false; return querria(r).some((x) => x === suyo || x === hoy) }))) return

      const partes = to.split('/'), m = { fileId: t.id, from: t.rel, to }
      const entero = partes.length === niveles && partes.slice(desde).every((x) => /^[\p{L}\p{N}]/u.test(x))
        && (!conGenero || !!generoPrincipal(t.genre)) && (!conAnio || !!anioDe(t.year)) && (!conN || !!numeroDe(t.track))
      const cual = entero ? 'enteros' : 'otros', carpeta = partes[desde] ?? ''
      if (carpetas[cual].has(carpeta)) return
      carpetas[cual].add(carpeta); (entero ? enteros : otros).push(m)
    }

    let mirados = 0
    const dificiles: { t: TagRow; parecidos: TagRow[][] }[] = []
    for (const t of candidatos) {
      if (carpetas.enteros.size >= CARPETAS || (++mirados > BUSCAR_ENTEROS && carpetas.otros.size >= CARPETAS)) break
      // antes de calcular nada: con miles de «Track 01» no se mira ninguno de esos
      const parecidos = o.soloCarpetas ? [porArchivo.get(loose(sinExt(t.rel))) ?? []] : [...nombres(t)].map((k) => seLlama.get(k) ?? [])
      if (parecidos.some((l) => l.length > PARECIDOS)) { if (dificiles.length < DIFICILES) dificiles.push({ t, parecidos }); continue }
      mirar(t, parecidos)
    }
    // Para que dos vayan al mismo lugar, el título del otro (o, con «solo carpetas», su archivo) tiene que estar en ese lugar, y el artista también,
    // si la forma lo usa. Mirar eso no arma nada, y deja a casi todos afuera; si igual quedan muchos, ese tema no se puede asegurar.
    const carpetaDeArtista = /%artista%.*\//i.test(o.rule), archivoConArtista = !o.soloCarpetas && /%artista%[^/]*$/i.test(o.rule)
    let comparados = 0
    for (const { t, parecidos } of dificiles) {
      if (enteros.length + otros.length >= CARPETAS - 1 || comparados > COMPARAR) break
      const to = pide(t, suelto(t)); if (!to) continue
      const donde = [loose(to), loose(t.rel)], quedan: TagRow[] = []
      for (const lista of carpetaDeArtista ? delArtista(t) : parecidos) for (const r of lista) {
        if (quedan.length > PARECIDOS || ++comparados > COMPARAR) break
        const l = llaves.get(r), k = l && (o.soloCarpetas ? l.archivo : l.titulo) // los quietos no piden lugar
        if (k != null && donde.some((x) => x.includes(k)) && (!archivoConArtista || donde.some((x) => x.includes(loose(usable(r).artist ?? ''))))) quedan.push(r)
      }
      if (quedan.length <= PARECIDOS && comparados <= COMPARAR) mirar(t, [quedan])
    }
    return enteros.length >= CARPETAS - 1 ? enteros : [...enteros, ...otros.slice(0, CARPETAS)]
  })
}
