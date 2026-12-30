// Las listas .m3u y .m3u8 que la persona tiene entre su música guardan dónde está cada tema: si PAILA lo mueve, le cambia el nombre o lo
// manda a la papelera, su reproductor no lo encuentra más, y nadie lo decía (prueba con personas, 29/12). Acá se cuenta, para lo que se va
// a aplicar, qué listas quedan con temas sin encontrar. No toca las listas. Puro y sin preguntar nada: la pantalla pide las listas una vez
// (core/listas-rotas.ts) y con cada tilde vuelve a contar acá. Tests: tests/listas-rotas.test.ts.

/** Un tema de una lista, de los que hoy se encuentran. `completa`: la lista dice la ruta entera (no «desde donde está la lista»). */
export interface TemaDeLista { fileId: number; rootId: number; rel: string; completa: boolean }
/** Una lista de la carpeta de música. `total`: cuántos temas nombra; en `temas`, los que hoy se encuentran. `vecinos`: cuántos temas de música hay en su misma carpeta. */
export interface ListaDeMusica { rootId: number; rel: string; nombre: string; total: number; vecinos: number; temas: TemaDeLista[] }

/** Un renglón de lo que se va a aplicar: sirve una fila de la revisión tal cual, o uno de la barra (`campo: p.field, despues: p.after`). */
export interface CambioDeLugar { fileId: number; rel: string; campo: string; despues: string | null }

/** `temas`: los que deja de encontrar por esto (sin contar los que ya no encontraba). */
export interface ListaRota { nombre: string; rel: string; temas: number; total: number }
/** Las que se rompen, primero la que más pierde. `temas`: la suma de todas (un tema en dos listas cuenta dos veces). */
export interface ListasRotas { listas: ListaRota[]; temas: number }

const carpeta = (rel: string) => rel.slice(0, Math.max(0, rel.lastIndexOf('/')))
// Windows y Mac no distinguen mayúsculas ni cómo está escrito el acento: un retoque así no deja a nadie sin encontrar
const clave = (s: string) => s.normalize('NFC').toLowerCase()

/** De una carpeta a un archivo, como lo escribe una lista: «../Otro/tema.mp3». */
function desde(dir: string, rel: string): string {
  const a = dir ? dir.split('/') : [], b = rel.split('/')
  let i = 0
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++
  return [...a.slice(i).map(() => '..'), ...b.slice(i)].join('/')
}

/** Dónde queda cada tema de `cambios`: null si va a la papelera. El que no cambia de lugar no está. */
function lugaresNuevos(cambios: CambioDeLugar[]): Map<number, { rel: string; a: string | null }> {
  const de = new Map<number, { rel: string; nombre?: string; ext?: string; mover?: string; fuera?: true }>()
  for (const c of cambios) {
    if (!['papelera', 'mover', 'filename', 'extension'].includes(c.campo)) continue
    const x = de.get(c.fileId) ?? { rel: c.rel }
    if (c.campo === 'papelera') x.fuera = true
    else if (c.despues) x[c.campo === 'mover' ? 'mover' : c.campo === 'filename' ? 'nombre' : 'ext'] = c.despues
    de.set(c.fileId, x)
  }
  const out = new Map<number, { rel: string; a: string | null }>()
  for (const [id, x] of de) {
    const dir = carpeta(x.rel), punto = x.rel.lastIndexOf('.'), base = x.rel.slice(dir ? dir.length + 1 : 0, punto)
    out.set(id, { rel: x.rel, a: x.fuera ? null : x.mover ?? `${dir ? `${dir}/` : ''}${x.nombre ?? base}.${x.ext ?? x.rel.slice(punto + 1)}` })
  }
  return out
}

/** Las listas que dejan de encontrar algún tema si se aplican estos cambios (solo lo tildado: lo que manda el botón). */
export function listasQueSeRompen(listas: ListaDeMusica[], cambios: CambioDeLugar[]): ListasRotas {
  if (!listas.length || !cambios.length) return { listas: [], temas: 0 }
  const nuevo = lugaresNuevos(cambios), dirs = new Map<string, { fuera: number; van: number; a: Set<string> }>()
  for (const { rel, a } of nuevo.values()) {
    const d = dirs.get(carpeta(rel)) ?? { fuera: 0, van: 0, a: new Set<string>() }
    if (a == null) d.fuera++; else if (carpeta(a) !== carpeta(rel)) { d.van++; d.a.add(carpeta(a)) }
    dirs.set(carpeta(rel), d)
  }
  const out: ListaRota[] = []
  for (const l of listas) {
    const dir = carpeta(l.rel), d = dirs.get(dir)
    // la lista viaja con el disco si todos los temas de su carpeta van a una misma carpeta (core/organizer-extras.ts)
    const dirNuevo = d && d.van > 0 && d.a.size === 1 && d.van + d.fuera >= l.vecinos ? [...d.a][0] : dir
    const temas = l.temas.filter((t) => {
      const a = nuevo.has(t.fileId) ? nuevo.get(t.fileId)!.a : t.rel
      if (a == null) return true
      return t.completa || t.rootId !== l.rootId ? clave(a) !== clave(t.rel) : clave(desde(dirNuevo, a)) !== clave(desde(dir, t.rel))
    }).length
    if (temas) out.push({ nombre: l.nombre, rel: l.rel, temas, total: l.total })
  }
  out.sort((a, b) => b.temas - a.temas || a.nombre.localeCompare(b.nombre))
  return { listas: out, temas: out.reduce((n, l) => n + l.temas, 0) }
}
