// Mide la fluidez de las ondas de Escuchando (el autor, 16/12: «los fps siguen bajos»): arma ondaCanvas.ts con esbuild, lo corre
// en una ventana de Electron sin pantalla y dice, por caso, el JS por cuadro, los cuadros por segundo y el peor cuadro.
//   node scripts/medir-onda.mjs
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-medir-onda-'))
const esbuild = path.resolve('node_modules/.bin/esbuild' + (process.platform === 'win32' ? '.cmd' : ''))
const r = spawnSync(esbuild, ['scripts/medir-onda/entrada.ts', '--bundle', `--outfile=${path.join(dir, 'bench.js')}`, '--log-level=warning'], { stdio: 'inherit', shell: process.platform === 'win32' })
if (r.status) process.exit(r.status)
fs.writeFileSync(path.join(dir, 'bench.html'), '<html><body style="margin:0"><script src="bench.js"></script></body></html>')
fs.copyFileSync('scripts/medir-onda/main.cjs', path.join(dir, 'main.js'))
fs.writeFileSync(path.join(dir, 'package.json'), '{"main":"main.js","name":"medir-onda"}')
const out = path.join(dir, 'resultado.json')
spawnSync(path.resolve('node_modules/electron/dist/electron' + (process.platform === 'win32' ? '.exe' : '')), [dir], { env: { ...process.env, HTML: path.join(dir, 'bench.html'), OUT: out }, timeout: 120_000 })
for (const [caso, m] of JSON.parse(fs.readFileSync(out, 'utf8'))) console.log(`${caso}: ${m.fps} cuadros/s · JS ${m.jsMs} ms por cuadro · peor cuadro ${m.peorCuadroMs} ms`)
fs.rmSync(dir, { recursive: true, force: true })
