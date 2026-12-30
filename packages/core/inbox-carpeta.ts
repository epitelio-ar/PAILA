// Lo que hay adentro de una carpeta de la Bandeja, para recorrerla entera (core/inbox.ts, `expand`): sin tope de carpetas hacia
// adentro, porque lo nuevo espera esté donde esté (core/llegada.ts). El tope de 3 niveles que había desde la primera Bandeja era
// lo único que frenaba a una carpeta que, por un enlace, se contiene a sí misma; ahora un enlace a una carpeta se sigue una sola
// vez, y nunca si lleva adentro de lo que ya se está recorriendo o a una carpeta que lo contiene. Lee los tipos junto con los
// nombres (sin preguntar por cada archivo): 5.461 carpetas en 6 niveles, 0,36 s, cediendo el paso cada 200. Tests: tests/llegada-filas.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import { AUDIO_EXT } from './files'
import { INBOX_DONE_DIRS, clave, dentro } from './llegada'

/** Los hijos de `dir` que se miran (sin los ocultos). `raiz`: la carpeta real desde donde se recorre; `enlaces`: los ya seguidos. */
export function hijosDe(dir: string, raiz: string, enlaces: Set<string>): { p: string; carpeta: boolean }[] {
  const out: { p: string; carpeta: boolean }[] = []
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue
    const p = path.join(dir, e.name)
    if (!e.isSymbolicLink()) { out.push({ p, carpeta: e.isDirectory() }); continue }
    let real: string, carpeta: boolean
    try { real = fs.realpathSync.native(p); carpeta = fs.statSync(real).isDirectory() } catch { continue } // un enlace roto
    if (!carpeta) { out.push({ p, carpeta }); continue }
    if (enlaces.has(clave(real)) || dentro(raiz, real) || dentro(real, raiz)) continue
    enlaces.add(clave(real))
    out.push({ p, carpeta })
  }
  return out
}

/** La carpeta real (para comparar con adónde llevan los enlaces); si no se puede saber, como está escrita. */
export const realDe = (p: string) => { try { return fs.realpathSync.native(p) } catch { return path.resolve(p) } }

/** Los ZIP de la Bandeja a cualquier profundidad (core/llegada.ts), sin los ya usados; sin seguir enlaces a carpetas, que podrían volver sobre sí mismas. */
export function zipsDe(carpeta: string, arriba = true): string[] {
  let nombres: fs.Dirent[]
  try { nombres = fs.readdirSync(carpeta, { withFileTypes: true }) } catch { return [] }
  return nombres.flatMap((e) => {
    const n = e.name.toLowerCase(), p = path.join(carpeta, e.name)
    if (arriba && INBOX_DONE_DIRS.includes(n)) return []
    if (n.endsWith('.zip')) return [p]
    return e.isDirectory() ? zipsDe(p, false) : []
  })
}

/**
 * ¿Ya no queda nada por mirar en un ZIP abierto en `dir`? Devuelve las carpetas de trabajo que se pueden sacar (la suya y las de
 * los ZIP que traía adentro), o null si falta algo: un tema sin usar, acá o en un ZIP de adentro (cada ZIP se abre en su propia
 * carpeta: mirar solo la de afuera daba por terminado un ZIP cuyos temas esperaban en la de adentro), o un ZIP de adentro que no
 * se abrió (roto, o más de `ZIPS_ANIDADOS` uno adentro del otro: su carpeta no existe): no se sabe qué tiene.
 */
export function zipTerminado(dir: string, zipDir: (zip: string) => string): string[] | null {
  const out = [dir]
  let nombres: string[]
  try { nombres = fs.readdirSync(dir, { recursive: true }) as string[] } catch { return null }
  for (const n of nombres) {
    const ext = path.extname(n).slice(1).toLowerCase()
    if (AUDIO_EXT.has(ext)) return null
    if (ext !== 'zip') continue
    let st: fs.Stats
    try { st = fs.statSync(path.join(dir, n)) } catch { continue }
    if (st.isDirectory()) continue
    const suya = zipDir(path.join(dir, n))
    const mas = fs.existsSync(suya) ? zipTerminado(suya, zipDir) : null
    if (!mas) return null
    out.push(...mas)
  }
  return out
}
