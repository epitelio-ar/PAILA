// NAPIA: qué comparte sockseek de verdad, para que «Lo que compartís» (Compartidos.tsx, D215) sea exacto. Imita, regla por regla, el
// recorrido de NapiaShare.Scan de apps/napia/sockseek-freno/compartir.patch y compartir-fuera.patch (desde la napia.12):
//  · se saltean las carpetas y archivos con atributo oculto, de sistema o de punto de reanálisis (enlaces, archivos en la nube);
//    fuera de Windows, .NET llama «oculto» a lo que empieza con punto. El nombre con punto en Windows NO cuenta: se comparte.
//  · nunca una carpeta «PAILA-trabajo» (y desde la napia.12, «_PAILA») en ningún lugar de la ruta;
//  · desde la napia.12: ni una carpeta de --share-exclude (lo privado de PAILA; si la lista no se pudo leer, nada), ni un proyecto
//    de Ableton (con «Ableton Project Info» o un .als: la carpeta entera, con lo de adentro), ni una nota de voz;
//  · solo las extensiones de audio de la lista, y nunca un archivo de 0 bytes.
// Si cambia el parche, hay que revisar esto: tests/napia-compartido-reglas.test.ts falla si las líneas imitadas ya no están.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

/** NapiaShare.Audio (compartir.patch). */
export const AUDIO_SOCKSEEK = new Set(['.mp3', '.flac', '.m4a', '.ogg', '.opus', '.wav', '.aiff', '.aif', '.wma', '.ape', '.wv', '.aac', '.alac'])
/** NapiaShare.IsVoiceNote (compartir-fuera.patch). */
export const NOTAS_DE_VOZ = ['WhatsApp ', 'PTT-', 'AUD-', 'Nota de voz', 'Grabación de voz', 'Voice note', 'Voice memo'] // idioma-ok (nombres de archivo, no textos)

export interface Reglas {
  /** El sockseek sabe dejar afuera lo privado, «_PAILA», Ableton y las notas de voz (aceptaExcluir, napia.12). */
  completas: boolean
  /** Las rutas de --share-exclude (solo con `completas`). null: la lista no se pudo leer y sockseek no comparte nada. */
  fuera: string[] | null
}

/** Como Path.GetExtension: desde el último punto, vacía si el punto es lo último. */
export const extensionDe = (nombre: string) => { const i = nombre.lastIndexOf('.'); return i < 0 || i === nombre.length - 1 ? '' : nombre.slice(i).toLowerCase() }
export const esAudio = (nombre: string) => AUDIO_SOCKSEEK.has(extensionDe(nombre))
export const esNotaDeVoz = (nombre: string) => NOTAS_DE_VOZ.some((p) => nombre.toLowerCase().startsWith(p.toLowerCase()))
/** IsForbidden: la raíz de un disco o una ruta que pasa por «PAILA-trabajo» (o «_PAILA», con las reglas completas). */
export function prohibida(ruta: string, completas: boolean): boolean {
  const partes = ruta.split(/[\\/]+/).filter(Boolean)
  return partes.length < 2 || partes.some((p) => p.toLowerCase() === 'paila-trabajo' || (completas && p.toLowerCase() === '_paila'))
}
/** Excluded: esa ruta o algo adentro de una de la lista (sin mayúsculas, como en Windows). null: la lista no se pudo leer. */
export function excluida(ruta: string, fuera: string[] | null): boolean {
  if (!fuera) return true
  const p = path.resolve(ruta).replace(/[\\/]+$/, '').toLowerCase()
  return fuera.some((x) => { const y = path.resolve(x).replace(/[\\/]+$/, '').toLowerCase(); return p === y || p.startsWith(y + path.sep) })
}
/** IsAbletonProject, con lo que hay en la carpeta: «Ableton Project Info» o un archivo .als. */
export const esAbleton = (hijos: fs.Dirent[]) => hijos.some((h) => (h.isDirectory() && h.name.toLowerCase() === 'ableton project info') || (!h.isDirectory() && /\.als$/i.test(h.name)))

/** Cuánto se espera a Windows antes de darse por vencido (la pantalla avisa que no se pudo mirar). */
export const ESPERA_OCULTOS = 120_000
/** Desde qué largo de ruta `dir` ya no ve (MAX_PATH, 260, con margen): ahí se le pregunta a PowerShell. */
export const RUTA_LARGA = 240

/** Corre un programa y junta lo que escribe; null si no arrancó o se pasó del tiempo. */
export function salida(exe: string, args: string[], o: { env?: NodeJS.ProcessEnv; verbatim?: boolean }): Promise<{ codigo: number | null; out: Buffer } | null> {
  return new Promise((ok) => {
    const p = spawn(exe, args, { windowsHide: true, windowsVerbatimArguments: o.verbatim, env: o.env })
    const partes: Buffer[] = []
    const reloj = setTimeout(() => { p.kill(); ok(null) }, ESPERA_OCULTOS)
    p.stdout.on('data', (b: Buffer) => partes.push(b))
    p.on('error', () => { clearTimeout(reloj); ok(null) })
    p.on('close', (codigo) => { clearTimeout(reloj); ok({ codigo, out: Buffer.concat(partes) }) })
  })
}
/** Los renglones de una salida, sacando solo el fin de renglón (un nombre puede terminar con espacio). */
const renglones = (t: string) => t.split('\n').map((l) => l.replace(/\r$/, '')).filter(Boolean)
/** La ruta con `\\?\` para que Windows lea más de 260 caracteres (una de red, `\\servidor\recurso`, con `\\?\UNC\`); y al revés. */
export const largaDe = (r: string) => (r.startsWith('\\\\?\\') ? r : r.startsWith('\\\\') ? '\\\\?\\UNC\\' + r.slice(2) : '\\\\?\\' + r)
export const cortaDe = (r: string) => (r.startsWith('\\\\?\\UNC\\') ? '\\\\' + r.slice(8) : r.startsWith('\\\\?\\') ? r.slice(4) : r)

/**
 * Lo que Windows marca oculto, de sistema o punto de reanálisis debajo de `raiz` (en minúscula), de una sola vez. null: no se pudo
 * preguntar (la pantalla lo avisa; nunca callado). Lo que cuelga de algo de la lista no hace falta: quitarOcultos saca la carpeta entera.
 *  · normal: `dir /s /b` con cada atributo (cmd /u da los nombres en Unicode). `dir` termina con código 1 y sin salida cuando no
 *    hay ninguno (normal); cualquier otro código, error. No ve rutas de más de 260 caracteres: para eso,
 *  · `largas`: PowerShell con `\\?\` (lee rutas largas), unas 3 veces más lento; la ruta le llega por el ambiente, nunca en el comando,
 *    y la salida en UTF-8 termina con «FIN» (si no está, se cortó; «ERROR» si algo falló, salvo una carpeta sin permiso).
 * `correr`: para los tests (cómo termina cada programa).
 */
export async function ocultosDeWindows(raiz: string, largas = false, correr: typeof salida = salida): Promise<Set<string> | null> {
  const base = path.resolve(raiz)
  // dir dice lo mismo (código 1, sin salida) si no hay ninguno que si la carpeta no está: se mira antes
  if (!fs.existsSync(base)) return null
  if (largas) {
    // sin permiso para una carpeta: sockseek tampoco entra (IgnoreInaccessible); con cualquier otro error, no se pudo mirar
    const ps = '[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false; '
      + 'Get-ChildItem -LiteralPath $env:NAPIA_RAIZ -Recurse -Force -Attributes Hidden,System,ReparsePoint -ErrorAction SilentlyContinue -ErrorVariable +errores | ForEach-Object { $_.FullName }; '
      + "if (@($errores | Where-Object { $_.Exception -isnot [System.UnauthorizedAccessException] }).Count -eq 0) { 'FIN' } else { 'ERROR' }"
    const r = await correr('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { env: { ...process.env, NAPIA_RAIZ: largaDe(base) } })
    const l = r && r.codigo === 0 ? renglones(r.out.toString('utf8')) : null
    if (!l || l.pop() !== 'FIN') return null
    return new Set(l.map((x) => cortaDe(x).toLowerCase()))
  }
  // cmd cambia %ALGO% por su valor aun entre comillas (y !ALGO! con DelayedExpansion, que /v:off apaga): con un % en la ruta de la
  // carpeta compartida no se pregunta; lo de adentro puede tenerlo (cmd solo cambia la línea de comando, no lo que lista)
  if (base.includes('%')) return null
  // la ruta va siempre entre comillas (una «&» suelta cortaría el comando); /d: sin los AutoRun del registro
  const uno = (attr: string) => correr('cmd.exe', ['/d', '/v:off', '/u', '/c', `dir /s /b /a:${attr} "${base}"`], { verbatim: true })
    .then((r) => (!r ? null : r.codigo === 0 ? renglones(r.out.toString('utf16le')) : r.codigo === 1 && !r.out.length ? [] : null))
  const r = await Promise.all(['h', 's', 'l'].map(uno))
  if (r.some((x) => x == null)) return null
  return new Set(r.flat().map((x) => x!.toLowerCase()))
}

export interface Recorrido {
  /** Por carpeta (relativa a la raíz), sus temas compartidos. */
  carpetas: { rel: string; archivos: string[] }[]
  total: number
  /** Se cortó en el tope. */
  cortada: boolean
  /** Carpetas que no se pudieron leer (sockseek también las saltea). */
  sinLeer: number
  /** La ruta más larga que vio (de RUTA_LARGA para arriba, `dir` no ve lo oculto ahí). */
  largo: number
}

/**
 * El recorrido de NapiaShare.Scan sobre la carpeta de verdad. `oculto(ruta, nombre)`: si el sistema la saltea por atributo (en Windows,
 * con ocultosDeWindows; en Mac y Linux, el nombre con punto).
 */
const A_LA_VEZ = 16

export async function recorrerCompartido(raiz: string, reglas: Reglas, oculto: (ruta: string, nombre: string) => boolean, tope = Infinity): Promise<Recorrido> {
  const carpetas: Recorrido['carpetas'] = []
  let total = 0, cortada = false, sinLeer = 0, largo = 0
  // la carpeta misma prohibida: sockseek no comparte nada (NapiaShare.Create)
  const pendientes = prohibida(path.resolve(raiz), reglas.completas) ? [] : [path.resolve(raiz)]
  // una carpeta: sus hijos con las reglas; las subcarpetas van a la fila
  const leer = async (d: string) => {
    if (reglas.completas && excluida(d, reglas.fuera)) return
    let hijos: fs.Dirent[]
    try { hijos = await fs.promises.readdir(d, { withFileTypes: true }) } catch { sinLeer++; return }
    if (reglas.completas && esAbleton(hijos)) return
    const candidatos: string[] = []
    for (const h of hijos) {
      const full = path.join(d, h.name)
      if (full.length > largo) largo = full.length
      if (h.isSymbolicLink() || oculto(full, h.name)) continue
      if (h.isDirectory()) { if (!prohibida(full, reglas.completas)) pendientes.push(full); continue }
      if (!h.isFile() || !esAudio(h.name)) continue
      if (reglas.completas && (esNotaDeVoz(h.name) || excluida(full, reglas.fuera))) continue
      candidatos.push(h.name)
    }
    // los de 0 bytes no se comparten (size <= 0): el tamaño, en paralelo
    const tamanos = await Promise.all(candidatos.map((n) => fs.promises.stat(path.join(d, n)).then((x) => x.size, () => 0)))
    const archivos: string[] = []
    for (let i = 0; i < candidatos.length; i++) {
      if (tamanos[i] <= 0) continue
      if (total >= tope) { cortada = true; break }
      archivos.push(candidatos[i]); total++
    }
    if (archivos.length) carpetas.push({ rel: path.relative(path.resolve(raiz), d), archivos })
  }
  // varias carpetas a la vez (en un disco común se nota: la espera de cada una se pisa con la de las otras)
  const trabajador = async () => { while (!cortada) { const d = pendientes.pop(); if (d == null) { if (!enCurso) return; await new Promise((r) => setImmediate(r)); continue } enCurso++; try { await leer(d) } finally { enCurso-- } } }
  let enCurso = 0
  await Promise.all(Array.from({ length: A_LA_VEZ }, trabajador))
  return { carpetas, total, cortada, sinLeer, largo }
}

/** El oculto de cada sistema mientras se recorre: en Windows, lo que dio ocultosDeWindows (null: se saca después con quitarOcultos, o no se pudo preguntar y se avisa); fuera de Windows, el punto. */
export const ocultoSegun = (windows: boolean, ocultos: Set<string> | null) =>
  windows ? (ruta: string) => !!ocultos?.has(ruta.toLowerCase()) : (_ruta: string, nombre: string) => nombre.startsWith('.')

/** Saca de un recorrido lo oculto o de sistema según Windows (`ocultosDeWindows`): un archivo marcado, y todo lo que está dentro de
 *  una carpeta marcada (sockseek no entra). Se hace después para que preguntarle a Windows y recorrer vayan a la vez. */
export function quitarOcultos(r: Recorrido, raiz: string, ocultos: Set<string>): Recorrido {
  const base = path.resolve(raiz)
  const tapada = (rel: string) => { for (let x = rel; x && x !== '.'; x = path.dirname(x)) if (ocultos.has(path.join(base, x).toLowerCase())) return true; return false }
  const carpetas: Recorrido['carpetas'] = []
  let total = 0
  for (const c of r.carpetas) {
    if (tapada(c.rel)) continue
    const archivos = c.archivos.filter((a) => !ocultos.has(path.join(base, c.rel, a).toLowerCase()))
    if (archivos.length) { carpetas.push({ rel: c.rel, archivos }); total += archivos.length }
  }
  return { ...r, carpetas, total }
}

/** La última vez que sockseek leyó la carpeta, de su registro del servidor («… Sharing 3149 files in 210 folders from 'X'.»). */
export function indiceDeSockseek(registro: string): { temas: number; cuando: number | null } | null {
  let ultimo: { temas: number; cuando: number | null } | null = null
  for (const l of registro.split(/\r?\n/)) {
    const m = /Sharing (\d+) files in \d+ folders from/.exec(l)
    if (!m) continue
    const h = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)/.exec(l)
    ultimo = { temas: Number(m[1]), cuando: h ? new Date(+h[1], +h[2] - 1, +h[3], +h[4], +h[5], +h[6]).getTime() : null }
  }
  return ultimo
}
