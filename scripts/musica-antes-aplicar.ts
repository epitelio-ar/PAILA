// Aplica el plan de scripts/musica-antes.ts SOLO dentro de D:\PAILA-trabajo\Música-antes-de-PAILA (la reconstrucción de la
// Música de antes de PAILA; se puede rehacer de cero copiando D:\Música otra vez). En orden: sacar lo que trajo PAILA → mover (en
// dos pasos, por una carpeta de paso, para que nadie pise a nadie) → traer de afuera (copias, nunca mover: afuera solo se lee)
// → tags de vuelta (respaldo liviano byte a byte; si no hay, los valores de antes) → la fecha de antes de cada tema → carpetas
// (las que borró PAILA vuelven; las que creó y quedaron vacías, y _PAILA, salen). Cada paso queda en aplicar.log.
import fs from 'node:fs'
import path from 'node:path'
import { fileSha1, readDelta, rebuild } from '@paila/core/ops/delta'
import { readTags, writeTags } from '@paila/core/tagio'
import type { Op } from './musica-antes-plan'

/** La única carpeta donde este script escribe. Cualquier otra (D:\Música, Música-copia…) corta todo. */
export function carpetaSegura(dir: string): string {
  const abs = path.resolve(dir)
  if (!/[\\/]PAILA-trabajo[\\/]Música-antes-de-PAILA$/i.test(abs.normalize('NFC'))) throw new Error(`No se escribe fuera de PAILA-trabajo\\Música-antes-de-PAILA: ${abs}`)
  return abs
}

/** Todos los archivos de una carpeta: ruta relativa (con /) → tamaño. Sin seguir accesos directos. */
export function recorrer(dir: string): Map<string, number> {
  const out = new Map<string, number>()
  const walk = (abs: string, rel: string) => {
    let es: fs.Dirent[]
    try { es = fs.readdirSync(abs, { withFileTypes: true }) } catch { return }
    for (const e of es) {
      const r = rel ? `${rel}/${e.name}` : e.name, a = path.join(abs, e.name)
      if (e.isSymbolicLink()) continue
      if (e.isDirectory()) walk(a, r)
      else { try { out.set(r, fs.statSync(a).size) } catch { /* se fue */ } }
    }
  }
  walk(dir, '')
  return out
}

type Tanda = { b: number; campos: Record<string, string | null>; delta: { file: string; pos: number; oldSha1: string; newSha1: string | null; entero: boolean } | null }
type Tema = { id: number; rel: string; mtime: number; size: number; tandas: Tanda[] }
interface PlanFile { ops: Op[]; temas: Tema[]; vacias: string[]; creadas: string[] }

/** El valor de una tapa como lo anota el diario ({mime, ref}) con los bytes, desde la carpeta de tapas de PAILA (solo se lee). */
function tapa(v: string | null, tapas: string): string | null | undefined {
  if (!v) return null
  const c = JSON.parse(v) as { mime: string; ref?: string; data?: string }
  if (c.data) return v
  for (const ext of ['.jpg', '.png']) { const f = path.join(tapas, `${c.ref}${ext}`); if (fs.existsSync(f)) return JSON.stringify({ mime: c.mime, data: fs.readFileSync(f).toString('base64') }) }
  return undefined // no está: esa tapa no vuelve
}

/** Los tags de un tema, al revés tanda por tanda. Devuelve cómo quedó. */
async function tagsDeVuelta(file: string, t: Tema, tmp: string, tapas: string, log: (s: string) => void): Promise<'exacto' | 'reescrito' | 'sin cambios' | string> {
  let sha = await fileSha1(file), roto = false, exactas = 0
  const vals: Record<string, string | null> = {}
  // una copia vieja puede estar en un punto del medio: se arranca en la tanda cuyo "después" (o "antes") es este archivo
  const heads = t.tandas.map((x) => (x.delta && fs.existsSync(x.delta.file) ? readDelta(x.delta.file, x.delta.pos).header : null))
  const desde = heads.findIndex((h) => h && (h.new.sha1 === sha || h.old.sha1 === sha))
  if (desde > 0) log(`tags ${t.rel}: el archivo es de antes de la tanda ${t.tandas[desde].b}, las ${desde} más nuevas no le tocan`)
  for (const x of t.tandas.slice(Math.max(desde, 0))) {
    if (!roto && x.delta && fs.existsSync(x.delta.file)) {
      const h = readDelta(x.delta.file, x.delta.pos).header
      if (sha === h.new.sha1) {
        if ((await rebuild(x.delta.file, file, tmp, x.delta.pos)) === h.old.sha1) { fs.renameSync(tmp, file); sha = h.old.sha1; exactas++; continue }
        fs.rmSync(tmp, { force: true })
      } else if (sha === h.old.sha1) continue // ya estaba como antes de esa tanda
    }
    roto = true
    Object.assign(vals, x.campos) // de la más nueva a la más vieja: queda el valor de antes de la primera
  }
  if (!roto) return exactas ? 'exacto' : 'sin cambios'
  const cambios: Record<string, string | null> = {}
  for (const [k, v] of Object.entries(vals)) {
    if (k === 'cover') { const c = tapa(v, tapas); if (c === undefined) { log(`tapa sin guardar: ${t.rel}`); continue } cambios.cover = c } else cambios[k] = v
  }
  try { writeTags(file, cambios as Parameters<typeof writeTags>[1]); return 'reescrito' } catch (e) { return `error: ${(e as Error).message}` }
}

/**
 * Los tags y la fecha de antes de cada tema. Una copia traída de afuera también pasa por acá aunque tenga el tamaño de la foto:
 * la foto del 20/10 ya tiene lo que PAILA escribió el 19/10, y la cadena sola ve en qué punto está cada archivo.
 */
async function tagsYFechas(temas: Tema[], root: string, log: (s: string) => void, n: (k: string) => void): Promise<Record<string, string>> {
  const tapas = path.join(process.env.APPDATA ?? '', 'PAILA', 'tapas'), tmp = path.join(root, '_PAILA_rearmando', 'tmp')
  fs.mkdirSync(path.dirname(tmp), { recursive: true })
  const res: Record<string, string> = {}
  for (const t of temas) {
    const f = path.join(root, ...t.rel.split('/'))
    if (!fs.existsSync(f)) { res[t.rel] = 'no está'; continue }
    if (t.tandas.length) { const r = await tagsDeVuelta(f, t, tmp, tapas, log); res[t.rel] = r; n(`tags: ${r.startsWith('error') ? 'error' : r}`); if (r.startsWith('error')) log(`tags ${t.rel}: ${r}`) }
    fs.utimesSync(f, new Date(), new Date(t.mtime)); n('fecha de antes')
  }
  try { fs.rmdirSync(path.dirname(tmp)) } catch { /* no estaba vacía: queda para mirar */ }
  return res
}

/** Vuelve a pasar los tags a los temas que la primera vuelta dio por originales intactos (arreglo del 08/12). */
export async function rehacerTags(planPath: string, carpeta: string, salida: string) {
  const root = carpetaSegura(carpeta)
  const plan = JSON.parse(fs.readFileSync(planPath, 'utf8')) as PlanFile
  const antes = JSON.parse(fs.readFileSync(path.join(salida, 'aplicar-resultado.json'), 'utf8')) as { cuenta: Record<string, number>; temas: Record<string, string> }
  const log = (s: string) => fs.appendFileSync(path.join(salida, 'aplicar.log'), `${new Date().toISOString()} (tags otra vez) ${s}\n`)
  const cuenta: Record<string, number> = {}
  const res = await tagsYFechas(plan.temas.filter((t) => antes.temas[t.rel] === 'original intacto' && t.tandas.length), root, log, (k) => { cuenta[k] = (cuenta[k] ?? 0) + 1 })
  Object.assign(antes.temas, res)
  fs.writeFileSync(path.join(salida, 'aplicar-resultado.json'), JSON.stringify(antes, null, 1))
  console.log(JSON.stringify(cuenta, null, 1))
}

export async function aplicar(planPath: string, carpeta: string, salida: string) {
  const root = carpetaSegura(carpeta)
  const plan = JSON.parse(fs.readFileSync(planPath, 'utf8')) as PlanFile
  const logPath = path.join(salida, 'aplicar.log')
  const log = (s: string) => fs.appendFileSync(logPath, `${new Date().toISOString()} ${s}\n`)
  const abs = (rel: string) => path.join(root, ...rel.split('/'))
  const paso = path.join(root, '_PAILA_rearmando')
  fs.mkdirSync(paso, { recursive: true })
  const cuenta: Record<string, number> = {}
  const n = (k: string) => { cuenta[k] = (cuenta[k] ?? 0) + 1 }

  for (const o of plan.ops) if (o.tipo === 'sacar') { if (fs.existsSync(abs(o.rel))) { fs.rmSync(abs(o.rel)); n('sacado'); log(`sacar ${o.rel} (${o.por})`) } }
  const movs = plan.ops.filter((o): o is Extract<Op, { tipo: 'mover' }> => o.tipo === 'mover')
  movs.forEach((o, i) => { try { fs.renameSync(abs(o.from), path.join(paso, String(i))) } catch (e) { n('mover: no estaba'); log(`NO mover ${o.from}: ${(e as Error).message}`) } })
  movs.forEach((o, i) => {
    const src = path.join(paso, String(i)), dst = abs(o.to)
    if (!fs.existsSync(src)) return
    if (fs.existsSync(dst)) { n('mover: choque'); log(`CHOQUE ${o.from} → ${o.to} (queda en ${src})`); return }
    fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.renameSync(src, dst); n('movido')
  })
  for (const o of plan.ops) {
    if (o.tipo !== 'traer') continue
    const dst = abs(o.to)
    if (fs.existsSync(dst)) { n('traer: choque'); log(`CHOQUE traer ${o.src} → ${o.to}`); continue }
    fs.mkdirSync(path.dirname(dst), { recursive: true })
    fs.copyFileSync(o.src, dst)
    const st = fs.statSync(o.src); fs.utimesSync(dst, st.atime, st.mtime)
    n('traído'); log(`traer ${o.src} → ${o.to}`)
  }

  const res = await tagsYFechas(plan.temas, root, log, n)

  for (const v of plan.vacias) if (!fs.existsSync(abs(v))) { fs.mkdirSync(abs(v), { recursive: true }); n('carpeta recreada') }
  fs.rmSync(path.join(root, '_PAILA'), { recursive: true, force: true }); log('sacar _PAILA')
  const vacias = new Set(plan.vacias.map((v) => v.toLowerCase())), creadas = new Set(plan.creadas.map((v) => v.toLowerCase()))
  const desde = Date.parse('2026-10-17T21:00:00Z') // cuando PAILA vio la Música por primera vez
  const podar = (a: string, rel: string): boolean => {
    let vacia = true
    for (const e of fs.readdirSync(a, { withFileTypes: true })) {
      if (e.isDirectory() && podar(path.join(a, e.name), rel ? `${rel}/${e.name}` : e.name)) continue
      vacia = false
    }
    if (!vacia || !rel || vacias.has(rel.toLowerCase())) return false
    const dePaila = creadas.has(rel.toLowerCase()) || /^(Biblioteca|_PAILA_rearmando)(\/|$)/i.test(rel) || fs.statSync(a).birthtimeMs > desde
    if (dePaila) { fs.rmdirSync(a); n('carpeta vacía de PAILA sacada'); log(`sacar carpeta ${rel}`) }
    return dePaila
  }
  podar(root, '')
  fs.writeFileSync(path.join(salida, 'aplicar-resultado.json'), JSON.stringify({ cuenta, temas: res }, null, 1))
  console.log(JSON.stringify(cuenta, null, 1))
}

export async function verificar(planPath: string, carpeta: string, salida: string) {
  const root = path.resolve(carpeta)
  const plan = JSON.parse(fs.readFileSync(planPath, 'utf8')) as PlanFile
  const hoy = recorrer(root)
  const bytes = [...hoy.values()].reduce((s, x) => s + x, 0)
  const c = { archivos: hoy.size, gb: +(bytes / 1e9).toFixed(1), temas: plan.temas.length, igual: 0, faltan: 0, otroTam: 0, otraFecha: 0 }
  const dif: string[] = []
  for (const t of plan.temas) {
    const f = path.join(root, ...t.rel.split('/'))
    let st: fs.Stats
    try { st = fs.statSync(f) } catch { c.faltan++; dif.push(`falta\t${t.rel}`); continue }
    const tam = st.size === t.size, fecha = Math.abs(st.mtimeMs - t.mtime) < 2
    if (tam && fecha) c.igual++
    if (!tam) { c.otroTam++; dif.push(`tamaño\t${t.rel}\t${t.size}\t${st.size}`) }
    if (!fecha) { c.otraFecha++; dif.push(`fecha\t${t.rel}\t${t.mtime}\t${st.mtimeMs}`) }
  }
  fs.writeFileSync(path.join(salida, 'diferencias.tsv'), dif.join('\n'))
  const muestra = [...plan.temas].sort(() => Math.random() - 0.5).slice(0, 15).map((t) => {
    const f = path.join(root, ...t.rel.split('/'))
    if (!fs.existsSync(f)) return { rel: t.rel, esta: false }
    const st = fs.statSync(f), tg = readTags(f)
    return { rel: t.rel, tam: `${st.size}/${t.size}`, fecha: new Date(st.mtimeMs).toISOString().slice(0, 10), artista: tg.artist, titulo: tg.title, album: tg.album, anio: tg.year, tandas: t.tandas.length }
  })
  console.log(JSON.stringify(c, null, 1)); console.log(JSON.stringify(muestra, null, 1))
}
