// Corrida supervisada de la conexión única de NAPIA (G10, paso 4; docs/pruebas/2026-12-13-conexion-unica.md): la NAPIA compilada,
// con su propia carpeta de datos y el destino en la carpeta de la prueba (nunca D:\Música), baja una lista real por el servidor de
// sockseek (`--bajar`, como desde PAILA). Mientras baja, mira «qué hay en la red» (con la conexión única no espera a que termine).
// Al terminar cierra NAPIA como una persona (la ventana) y revisa que no quede ningún sockseek prendido. Todo queda anotado en
// <carpeta>/bitacora.jsonl y el resumen sale por la consola. No lee la config de sockseek: NAPIA entra con la cuenta sola.
// Uso: node scripts/run-ts.mjs scripts/conexion-supervisada.ts <carpeta> <sockseek.exe napia.4>
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { abrirApp } from './conducir'

/** Temas reales, variados: muy compartidos, uno con tilde y uno más difícil. */
const LISTA = [
  'Soda Stereo - Persiana Americana',
  'Charly García - Demoliendo Hoteles',
  'Gustavo Cerati - Crimen',
  'Daft Punk - Around the World',
  'Los Fabulosos Cadillacs - Matador',
  'Massive Attack - Teardrop',
]
const MIRAR = ['Virus - Wadu Wadu', 'Spinetta - Muchacha ojos de papel']

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))
const sockseeks = () => (spawnSync('tasklist', ['/FI', 'IMAGENAME eq sockseek.exe', '/FO', 'CSV', '/NH'], { encoding: 'latin1', windowsHide: true }).stdout ?? '')
  .split(/\r?\n/).filter((l) => l.startsWith('"sockseek')).map((l) => Number(l.split('","')[1]))

async function main() {
  const [carpeta, exe] = process.argv.slice(2)
  if (!carpeta || !exe) { console.error('Uso: conexion-supervisada.ts <carpeta> <sockseek.exe>'); process.exit(1) }
  if (/m[uú]sica/i.test(path.resolve(carpeta)) && !/PAILA-trabajo/i.test(carpeta)) throw new Error('La prueba no va en la carpeta de Música')
  const datos = path.join(carpeta, 'datos'), bajadas = path.join(carpeta, 'bajadas'), lista = path.join(carpeta, 'supervisada.txt')
  for (const d of [datos, bajadas]) fs.mkdirSync(d, { recursive: true })
  const anotar = (o: object) => fs.appendFileSync(path.join(carpeta, 'bitacora.jsonl'), JSON.stringify({ t: Date.now(), ...o }) + '\n')
  const hora = () => new Date().toLocaleTimeString('es-AR', { hour12: false })
  const decir = (s: string) => { console.log(`${hora()} ${s}`); anotar({ dice: s }) }

  const antes = sockseeks()
  if (antes.length) throw new Error(`Hay sockseek prendido (${antes.join(', ')}): la cuenta tiene que estar libre`)
  fs.writeFileSync(path.join(datos, 'napia.json'), JSON.stringify({ destino: bajadas, options: { calidad: 'buena', sacarRemaster: true, primeros: null, saltearTenes: false, arreglarNombres: true, preferirEstudio: true } }, null, 1))
  fs.writeFileSync(lista, LISTA.join('\n') + '\n')
  process.env.NAPIA_SOCKSEEK = exe
  const app = await abrirApp(datos, { napia: true, argumentos: [lista, '--bajar'], log: path.join(carpeta, 'napia.log'), puerto: 9361 })
  decir(`NAPIA abierta (proceso ${app.pid}), bajando ${LISTA.length} temas`)

  const inicio = Date.now(), mirados: object[] = []
  let ultimo = '', mirando = false
  while (Date.now() - inicio < 45 * 60_000) {
    const s = await app.js<{ running: boolean; finished: unknown; counts: Record<string, number>; problem: { kind: string } | null; tracks: { title: string; state: string; detail?: string }[] }>('window.napia.status()').catch(() => null)
    if (!s) { await espera(5000); continue }
    const resumen = `${s.running ? 'bajando' : 'quieta'} ${JSON.stringify(s.counts)}${s.problem ? ` problema=${s.problem.kind}` : ''} sockseek=${sockseeks().length}`
    if (resumen !== ultimo) { decir(resumen); ultimo = resumen }
    // mirar mientras baja: con la conexión única no tiene que esperar a que termine
    if (s.running && !mirando && (s.counts.bajando ?? 0) + (s.counts.buscando ?? 0) > 0) {
      mirando = true
      for (const texto of MIRAR) {
        const t0 = Date.now()
        const r = await app.js(`window.napia.enLaRed(${JSON.stringify(texto)}, {})`).catch((e: Error) => ({ error: e.message }))
        mirados.push({ texto, segundos: Math.round((Date.now() - t0) / 1000), r })
        decir(`mirar «${texto}» mientras baja: ${Math.round((Date.now() - t0) / 1000)} s → ${JSON.stringify(r).slice(0, 200)}`)
      }
    }
    if (!s.running && s.finished) {
      const tanda = await app.js<{ items?: { estado: string }[] }>('window.napia.tanda()').catch(() => null)
      if (!tanda?.items?.some((i) => i.estado === 'espera' || i.estado === 'bajando')) { anotar({ final: s }); break }
    }
    await espera(5000)
  }
  const final = await app.js<{ tracks: { artist: string; title: string; state: string; detail?: string; file?: string }[] }>('window.napia.status()').catch(() => null)
  const servidorPid = (() => { try { return Number(fs.readFileSync(path.join(datos, 'sockseek-servidor.pid'), 'utf8')) } catch { return null } })()
  decir(`terminó en ${Math.round((Date.now() - inicio) / 60_000)} min; servidor prendido: ${servidorPid ?? 'no'}; sockseek: ${sockseeks().join(', ') || 'ninguno'}`)

  // cerrar como una persona: la ventana; si no cierra en 30 s, a la fuerza (y eso se anota)
  await app.js('window.close()').catch(() => null)
  const cerro = await Promise.race([app.terminado.then(() => true), espera(30_000).then(() => false)])
  if (!cerro) { decir('NAPIA no se cerró sola en 30 s: se corta'); app.matar() }
  await espera(3000)
  const quedan = sockseeks()
  decir(`NAPIA cerrada${cerro ? '' : ' (a la fuerza)'}; sockseek que quedan: ${quedan.join(', ') || 'ninguno'}`)
  for (const p of quedan) if (p === servidorPid) spawnSync('taskkill', ['/PID', String(p), '/T', '/F'], { windowsHide: true })

  const registro = (() => { try { return fs.readFileSync(path.join(datos, 'sockseek-servidor.log'), 'utf8') } catch { return '' } })()
  const entradas = (registro.match(/Logging in as/g) ?? []).length
  const archivos = fs.readdirSync(bajadas, { recursive: true }).map(String).filter((f) => /\.(mp3|flac|m4a|ogg|opus|wav|aiff?)$/i.test(f))
  anotar({ fin: { temas: final?.tracks, mirados, entradas, archivos, quedan } })
  console.log('\n## Resumen')
  for (const t of final?.tracks ?? []) console.log(`- ${t.artist} - ${t.title}: ${t.state}${t.detail ? ` (${t.detail})` : ''}`)
  console.log(`- entradas a Soulseek del servidor: ${entradas}; archivos en la carpeta de la prueba: ${archivos.length}`)
  console.log(`- mirados mientras bajaba: ${mirados.length}; sockseek al final: ${quedan.length ? quedan.join(', ') : 'ninguno'}`)
  process.exit(0)
}

void main().catch((e) => { console.error(e); process.exit(1) })
