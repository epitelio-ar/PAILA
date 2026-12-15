// Prueba de corte (scripts/corte.ts), paso «comparar»: la copia de la Música contra el original, archivo por archivo (tamaño
// y fecha) y MD5 de una muestra de temas. Solo lee las dos carpetas.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { AUDIO_EXT } from '@paila/core/files'
import { arg, fail, log } from './corte-base'

export function comparar() {
  const copia = arg('--copia'), original = arg('--original'), n = Number(arg('--muestra', '50'))
  if (!copia || !original) fail('Uso: comparar --copia <Música-copia> --original <Música>')
  const list = (root: string) => {
    const files = new Map<string, fs.Stats>(), dirs = new Set<string>()
    for (const f of fs.readdirSync(root, { recursive: true }) as string[]) {
      const st = fs.statSync(path.join(root, f))
      const rel = f.split(path.sep).join('/')
      if (st.isDirectory()) dirs.add(rel); else files.set(rel, st)
    }
    return { files, dirs }
  }
  const a = list(original), b = list(copia)
  const faltan = [...a.files.keys()].filter((r) => !b.files.has(r))
  const sobran = [...b.files.keys()].filter((r) => !a.files.has(r))
  const todos = [...a.files.keys()].filter((r) => b.files.has(r) && (a.files.get(r)!.size !== b.files.get(r)!.size || Math.abs(a.files.get(r)!.mtimeMs - b.files.get(r)!.mtimeMs) > 2000))
  // --desde <fecha>: lo que cambió en el ORIGINAL después de empezar la prueba (y la copia tiene su fecha de antes) no es de la
  // prueba: lo cambió otro (el 22/10 alguien aplicó el volumen parejo con otra PAILA en medio de la corrida)
  const desde = arg('--desde') ? Date.parse(arg('--desde')) : Infinity
  const delOriginal = todos.filter((r) => a.files.get(r)!.mtimeMs > desde && b.files.get(r)!.mtimeMs < desde)
  const distintos = todos.filter((r) => !delOriginal.includes(r))
  const carpetas = [...b.dirs].filter((d) => !a.dirs.has(d))
  log(`Original ${a.files.size} archivos, copia ${b.files.size}. Faltan ${faltan.length}, sobran ${sobran.length}, distintos ${distintos.length}, carpetas de más ${carpetas.length}${delOriginal.length ? ` (aparte, ${delOriginal.length} que cambiaron en el original después de empezar, no en la copia)` : ''}`)
  for (const [t, l] of [['falta', faltan], ['sobra', sobran], ['distinto', distintos], ['carpeta de más', carpetas]] as const) for (const r of l.slice(0, 15)) log(`  ${t}: ${r}`)
  const md5 = (f: string) => crypto.createHash('md5').update(fs.readFileSync(f)).digest('hex')
  const audio = [...a.files.keys()].filter((r) => AUDIO_EXT.has(path.extname(r).slice(1).toLowerCase()) && b.files.has(r) && !delOriginal.includes(r))
  let bad = 0
  for (let i = 0; i < Math.min(n, audio.length); i++) {
    const r = audio[Math.floor(Math.random() * audio.length)]
    if (md5(path.join(original, ...r.split('/'))) !== md5(path.join(copia, ...r.split('/')))) { bad++; log(`  MD5 distinto: ${r}`) }
  }
  log(`MD5 de ${Math.min(n, audio.length)} temas al azar: ${bad} distintos`)
}
