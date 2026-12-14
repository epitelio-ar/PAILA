// IPC de "Probar la placa de video (experimental)" (Configuración, con el modo avanzado; core/stems/placa.ts). Baja lo que falte
// (el modelo de Separar voz, el motor y DirectML.dll, verificados por huella), separa ~10 s de un tema con el procesador y con la
// placa en un proceso aparte (si el controlador se cuelga, se corta a los 2 minutos y PAILA sigue) y guarda un informe sin
// rutas ni nombres en <datos>/informes. Separar voz no cambia: sigue con el procesador.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { app, net, shell, utilityProcess } from 'electron'
import { pedido } from '../pedidos'
import type { Ctx } from '../context'
import type { PlacaPrueba } from '@paila/shared/types'
import { DIRECTML, STEMS_DIR, STEMS_FILES, bajarStems, placaLista, stemsToDownload, type FetchLike } from '@paila/core/stems/modelo'
import { errorCorto, fechaLocal, informePlaca, veredicto, type PlacaOut, type PlacaResultado } from '@paila/core/stems/placa'
import { idioma, textos } from '@paila/shared/idioma'
import { agenteActual } from '@paila/core/online/agente'

const T = textos({
  probando: { es: 'Probando la placa de video', en: 'Testing the graphics card' },
  listo: { es: 'Terminó la prueba de la placa de video', en: 'The graphics card test finished' },
  soloWindows: { es: 'Esta prueba es solo para Windows', en: 'This test is for Windows only' },
  separando: { es: 'Esperá a que termine Separar voz (o la bajada de su modelo)', en: 'Wait for Separate vocals (or its model download) to finish' },
  noContesto: { es: (s: number) => `No contestó en ${s} segundos (se cortó)`, en: (s: number) => `It didn't answer in ${s} seconds (stopped)` },
  seCerro: { es: (c: number) => `El proceso se cerró de golpe (código ${c}): puede ser el controlador de la placa`, en: (c: number) => `The process closed suddenly (code ${c}): it may be the graphics card driver` },
  bajando: { es: 'Bajando lo que hace falta', en: 'Downloading what is needed' },
  procesador: { es: 'Con el procesador', en: 'With the processor' },
  placa: { es: 'Con la placa de video', en: 'With the graphics card' },
})

const ESPERA_CPU = 300, ESPERA_PLACA = 120

/** Corre la prueba en un proceso nuevo; cada paso con su tiempo límite. Nunca tira error: lo que falla queda en el resultado. */
function correr(script: string, msg: { dir: string; ffmpeg: string; file: string | null; threads: number }, paso: (p: 'cpu' | 'placa') => void): Promise<PlacaResultado> {
  return new Promise((ok) => {
    const r: PlacaResultado = { cpu: null, placa: null, error: null, pasoError: null }
    const p = utilityProcess.fork(script, [], { serviceName: 'PAILA - prueba de la placa', stdio: 'ignore', env: { ...process.env, PAILA_IDIOMA_PROCESO: idioma() } })
    let fin = false, reloj: NodeJS.Timeout | null = null
    const terminar = (error?: string) => {
      if (fin) return
      fin = true
      if (reloj) clearTimeout(reloj)
      if (error && !r.error) { r.error = error; r.pasoError = r.cpu ? 'placa' : 'cpu' }
      try { p.kill() } catch { /* ya cerrado */ }
      ok(r)
    }
    const esperar = (s: number) => { if (reloj) clearTimeout(reloj); reloj = setTimeout(() => terminar(T.noContesto(s)), s * 1000) }
    p.on('message', (m: PlacaOut) => {
      if (m.type === 'placa-error') { r.error = m.error; r.pasoError = m.paso; return terminar() }
      if (m.type !== 'placa') return
      if (m.paso === 'cpu') { r.cpu = { carga: m.carga, segundos: m.segundos }; paso('placa'); esperar(ESPERA_PLACA) } else { r.placa = { carga: m.carga, segundos: m.segundos, parecido: m.parecido }; terminar() }
    })
    p.once('exit', (c) => terminar(T.seCerro(c)))
    p.once('spawn', () => { paso('cpu'); esperar(ESPERA_CPU); p.postMessage({ type: 'placa', id: 1, ...msg }) })
  })
}

/** Las placas que ve Electron, con su controlador (sin nada que identifique a la persona). */
async function placas(): Promise<{ nombre: string; controlador: string; activa: boolean }[]> {
  try {
    const g = (await app.getGPUInfo('complete')) as { gpuDevice?: { vendorId?: number; deviceId?: number; driverVersion?: string; deviceString?: string; active?: boolean }[] }
    const hex = (n?: number) => (n ?? 0).toString(16).padStart(4, '0')
    return (g.gpuDevice ?? []).map((d) => ({ nombre: d.deviceString || `${hex(d.vendorId)}:${hex(d.deviceId)}`, controlador: d.driverVersion ?? '', activa: !!d.active }))
  } catch { return [] }
}

export function registerPlaca(c: Ctx, dir: string) {
  const modelDir = path.join(c.userData, 'modelos', STEMS_DIR)
  const threads = Math.max(1, Math.min(4, Math.floor(os.availableParallelism() / 2)))
  let ultimo: string | null = null

  /** Un tema cualquiera de la biblioteca que esté a mano (o ninguno: se usa un sonido de prueba). */
  const unTema = (): string | null => {
    try {
      const ids = c.lib.db.prepare(`SELECT id FROM files WHERE kind NOT IN ('produccion', 'excluir') ORDER BY random() LIMIT 30`).all() as { id: number }[]
      for (const { id } of ids) { const t = c.stems.tema(id); if (t && t.duration && t.duration > 20 && fs.existsSync(t.abs)) return t.abs }
    } catch { /* sin biblioteca */ }
    return null
  }

  pedido('placa:probar', () => {
    if (process.platform !== 'win32') throw new Error(T.soloWindows)
    // el motor y la carpeta del modelo son los mismos que usan Separar y la bajada del modelo: mientras, no (revisión del 13/12, M6)
    if (c.jobs.isRunning('separar') || c.jobs.isRunning('separar-modelo')) throw new Error(T.separando)
    return c.jobs.run('placa', T.probando, async (h): Promise<PlacaPrueba> => {
      if (stemsToDownload(modelDir) || !placaLista(modelDir)) {
        h.update({ current: T.bajando })
        await bajarStems(modelDir, ((url: string) => net.fetch(url, { headers: { 'User-Agent': agenteActual() } })) as FetchLike, { progress: (done, total) => h.update({ done: Math.round(done / 1e6), total: Math.round(total / 1e6) }), cancelled: h.cancelled }, STEMS_FILES, DIRECTML)
      }
      const file = unTema()
      const release = c.lib.hold('placa') // el análisis espera: si no, los tiempos no dicen nada
      let r: PlacaResultado
      try {
        r = await correr(path.join(dir, 'stems-worker.js'), { dir: modelDir, ffmpeg: c.ffmpeg, file, threads }, (p) => h.update({ current: p === 'cpu' ? T.procesador : T.placa }))
      } finally {
        release()
        if (!c.lib.status.running && !c.lib.held) c.analyze().catch(() => null)
      }
      const cpu = os.cpus()[0]
      const texto = informePlaca({
        fecha: fechaLocal(), version: app.getVersion(), sistema: `${os.type()} ${os.release()} ${os.arch()}`,
        procesador: cpu?.model.trim() ?? '?', nucleos: os.availableParallelism(), hilos: threads, placas: await placas(), conTema: !!file, resultado: r,
      }, [os.userInfo().username, os.homedir(), c.userData, ...(file ? [file, path.basename(file)] : [])])
      const carpeta = path.join(c.userData, 'informes')
      fs.mkdirSync(carpeta, { recursive: true })
      ultimo = path.join(carpeta, `prueba-placa-${fechaLocal().replace(/[ :]/g, '-')}.txt`)
      fs.writeFileSync(ultimo, texto)
      return { cpu: r.cpu, placa: r.placa, error: r.error ? errorCorto(r.error) : null, veredicto: veredicto(r), informe: texto }
    }, () => T.listo)
  })
  // solo el informe que se acaba de guardar (no cualquier ruta que llegue de la pantalla)
  pedido('placa:mostrar', () => { if (ultimo && fs.existsSync(ultimo)) shell.showItemInFolder(ultimo) })
}
