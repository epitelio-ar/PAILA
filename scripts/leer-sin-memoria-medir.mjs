// C3e (bitácora docs/pruebas/2026-12-13-c3e-leer-sin-memoria.md): ¿cuánto más tarda comparar la copia recién escrita en otro disco
// leyéndola directo del disco (FILE_FLAG_NO_BUFFERING, la marca O_DIRECT de libuv) en vez de la memoria de Windows? Solo mide: no cambia
// PAILA. N temas reales de la Música (solo se leen) se copian a una carpeta de origen; después cada uno se copia al destino (otro disco)
// como lo hace moverSeguro, se compara de las dos formas y se borra la copia. Al final, una copia con un byte cambiado.
//   node scripts/leer-sin-memoria-medir.mjs <origen> <destino> <N> preparar   (arma el origen)
//   node scripts/leer-sin-memoria-medir.mjs <origen> <destino>                 (mide; con el aviso de medición)
import fs from 'node:fs'
import path from 'node:path'
const MUSICA = 'F:/M\u00fasica', ORIGEN = process.argv[2], DESTINO = process.argv[3], N = Number(process.argv[4] || 200)
const AUDIO = /\.(mp3|flac|wav|aiff?|m4a|ogg|opus|wma)$/i
const DIRECT = 0x02000000 // UV_FS_O_DIRECT de libuv: en Windows abre con FILE_FLAG_NO_BUFFERING
const TRAMO = 4 * 1024 * 1024, SECTOR = 4096
const todos = []
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name === '_PAILA' || e.name.toUpperCase() === 'PIONEER') continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (AUDIO.test(e.name)) todos.push(p) } }
const leer = (fd, buf, n, pos) => { let k = 0; for (let r = -1; r !== 0 && k < n; k += r) r = fs.readSync(fd, buf, k, n - k, pos == null ? null : pos + k); return k }
function comparar(a, b, directo) {
  if (fs.statSync(a).size !== fs.statSync(b).size) return false
  const fa = fs.openSync(a, 'r'), fb = fs.openSync(b, fs.constants.O_RDONLY | (directo ? DIRECT : 0))
  try {
    const ba = Buffer.allocUnsafeSlow(TRAMO), bb = Buffer.allocUnsafeSlow(TRAMO)
    for (let pos = 0; ; pos += TRAMO) {
      const na = leer(fa, ba, TRAMO, null)
      // sin la memoria de Windows se lee de a tramos alineados al sector, con la posición explícita (el último viene más corto)
      let nb = 0
      if (directo) { for (;;) { const r = fs.readSync(fb, bb, nb, TRAMO - nb, pos + nb); nb += r; if (!r || nb >= TRAMO || nb % SECTOR) break } } else nb = leer(fb, bb, TRAMO, null)
      if (na !== nb || ba.compare(bb, 0, nb, 0, na) !== 0) return false
      if (!na) return true
    }
  } finally { fs.closeSync(fa); fs.closeSync(fb) }
}
const t = () => Number(process.hrtime.bigint()) / 1e6
if (process.argv[5] === 'preparar') {
  walk(MUSICA)
  const paso = Math.max(1, Math.floor(todos.length / N)), elegidos = todos.filter((_, i) => i % paso === 0).slice(0, N)
  fs.mkdirSync(ORIGEN, { recursive: true })
  elegidos.forEach((p, i) => fs.copyFileSync(p, path.join(ORIGEN, `${String(i).padStart(3, '0')}${path.extname(p)}`)))
  console.log(`de ${todos.length} temas, ${elegidos.length} copiados a ${ORIGEN}`)
  process.exit(0)
}
const archivos = fs.readdirSync(ORIGEN).sort()
fs.mkdirSync(DESTINO, { recursive: true })
let tCopia = 0, tNormal = 0, tDirecto = 0, bytes = 0, malos = 0
const filas = []
for (const n of archivos) {
  const a = path.join(ORIGEN, n), b = path.join(DESTINO, n)
  let t0 = t(); fs.copyFileSync(a, b, fs.constants.COPYFILE_EXCL); const fd = fs.openSync(b, 'r+'); fs.fsyncSync(fd); fs.closeSync(fd); const c = t() - t0
  t0 = t(); const ok1 = comparar(a, b, false); const n1 = t() - t0
  t0 = t(); const ok2 = comparar(a, b, true); const n2 = t() - t0
  if (!ok1 || !ok2) malos++
  const sz = fs.statSync(a).size
  bytes += sz; tCopia += c; tNormal += n1; tDirecto += n2
  filas.push({ n, mb: +(sz / 1e6).toFixed(1), copia: +c.toFixed(0), normal: +n1.toFixed(0), directo: +n2.toFixed(0) })
  fs.rmSync(b)
}
// un byte cambiado en la copia: las dos formas tienen que frenar
const a0 = path.join(ORIGEN, archivos[0]), b0 = path.join(DESTINO, 'roto' + path.extname(archivos[0]))
fs.copyFileSync(a0, b0); const fd = fs.openSync(b0, 'r+'); const x = Buffer.alloc(1); fs.readSync(fd, x, 0, 1, 5000); x[0] ^= 0xff; fs.writeSync(fd, x, 0, 1, 5000); fs.fsyncSync(fd); fs.closeSync(fd)
const frena = { normal: !comparar(a0, b0, false), directo: !comparar(a0, b0, true) }
fs.rmSync(b0)
const med = (k) => { const v = filas.map((f) => f[k]).sort((p, q) => p - q); return v[Math.floor(v.length / 2)] }
console.log(JSON.stringify({ temas: archivos.length, gb: +(bytes / 1e9).toFixed(2), malos, frena, seg: { copia: +(tCopia / 1000).toFixed(1), compararNormal: +(tNormal / 1000).toFixed(1), compararDirecto: +(tDirecto / 1000).toFixed(1) }, mediana_ms: { copia: med('copia'), normal: med('normal'), directo: med('directo') }, mbps_directo: +((bytes / 1e6) / (tDirecto / 1000)).toFixed(0), mas_grande: filas.sort((p, q) => q.mb - p.mb)[0] }, null, 1))
