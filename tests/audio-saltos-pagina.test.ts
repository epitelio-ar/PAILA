// `vigilarSaltos` (ui/src/audioCambio.ts) en una página de verdad. El aviso «error» de un <audio> no sube por la página: solo se lo
// puede atajar de bajada, antes de que le llegue al reproductor. Con un documento de mentira (tests/audio-saltos.test.ts) eso no se
// nota: escuchando de subida los tests pasaban igual y en la app no andaba nunca. Acá se arma el código de la pantalla y corre en la
// página de Electron, sin mostrarla (tests/fixtures/pagina-suelta.cjs). El <audio> es de la página; lo que le pasa (que estaba saltando
// y no pudo leer) se le pone a mano, porque acá no hay un archivo que falle.
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { build } from 'esbuild'
import { describe, expect, it } from 'vitest'

const electron: string = createRequire(import.meta.url)('electron')

/** Lo que corre en la página: prende el vigilante como main.tsx y le hace fallar un salto y una carga a un <audio> que alguien mira. */
const EN_LA_PAGINA = `
  __pantalla.vigilarSaltos()
  const probar = (saltando, codigo) => {
    const a = document.createElement('audio'), visto = { cargas: [], lugares: [], leLlego: 0 }
    document.body.appendChild(a)
    a.addEventListener('error', () => { visto.leLlego++ }) // el reproductor (React escucha este aviso en el mismo <audio>)
    a.getAttribute = () => 'paila://audio/7?v=1'
    let en = 19.85
    Object.defineProperties(a, {
      seeking: { value: saltando }, error: { value: { code: codigo } }, paused: { value: true },
      src: { set: (v) => { visto.cargas.push(v) } }, currentTime: { get: () => en, set: (v) => { en = v; visto.lugares.push(v) } },
    })
    const e = new Event('error')
    a.dispatchEvent(e)
    return { ...visto, sube: e.bubbles }
  }
  ;({ salto: probar(true, 2), archivoRoto: probar(false, 4) })
`

describe('los saltos que fallan, en una página de verdad', () => {
  it('el salto que no se pudo hacer se ataja antes de que le llegue al reproductor, y se carga un poco antes; un archivo roto le llega', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-pagina-'))
    try {
      const armado = await build({
        entryPoints: ['apps/paila/ui/src/audioCambio.ts'], bundle: true, write: false, format: 'iife', globalName: '__pantalla', platform: 'browser',
        jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'silent',
      })
      const codigo = path.join(dir, 'codigo.js'), salida = path.join(dir, 'salida.json')
      fs.writeFileSync(codigo, `${armado.outputFiles[0].text}\n${EN_LA_PAGINA}`)
      const env: NodeJS.ProcessEnv = { ...process.env }
      delete env.ELECTRON_RUN_AS_NODE
      const p = spawn(electron, [path.resolve('tests/fixtures/pagina-suelta.cjs'), path.join(dir, 'datos'), codigo, salida], { env, stdio: 'ignore', windowsHide: true })
      const t = setTimeout(() => p.kill(), 50_000)
      await new Promise((r) => p.on('exit', r))
      clearTimeout(t)
      const r = JSON.parse(fs.readFileSync(salida, 'utf8'))
      expect(r.error).toBeUndefined()
      // el aviso no sube: escuchándolo de subida en el documento no llegaría nunca
      expect(r.salto.sube).toBe(false)
      expect(r.salto).toMatchObject({ cargas: ['paila://audio/7?v=1'], leLlego: 0 })
      expect(r.salto.lugares.at(-1)).toBeCloseTo(19.8, 6)
      expect(r.archivoRoto).toMatchObject({ cargas: [], lugares: [], leLlego: 1 })
    } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) }
  }, 60_000)
})
