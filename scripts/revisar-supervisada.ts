// Corrida supervisada de «Revisar la lista» y «bajar lo ya mirado» (NAPIA, G10; docs/pruebas/2026-12-13-conexion-unica.md): la NAPIA
// compilada abre una lista de 5 temas (uno que no existe), aprieta «Revisar la lista», saca capturas y después baja: la entrada de
// sockseek tiene que llevar los temas revisados como slsk://. Baja a la carpeta de la prueba (nunca D:\Música) y al final revisa
// que no quede ningún sockseek prendido. Uso: node scripts/run-ts.mjs scripts/revisar-supervisada.ts <carpeta> <sockseek.exe napia.4>
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { abrirApp } from './conducir'

const LISTA = ['Soda Stereo - De Música Ligera', 'Virus - Wadu Wadu', 'Los Redondos - Ji Ji Ji', 'Portishead - Glory Box', 'Banda Inexistente Zzq - Tema Que No Existe']
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))
const sockseeks = () => (spawnSync('tasklist', ['/FI', 'IMAGENAME eq sockseek.exe', '/FO', 'CSV', '/NH'], { encoding: 'latin1' }).stdout ?? '').split(/\r?\n/).filter((l) => l.startsWith('"sockseek')).map((l) => Number(l.split('","')[1]))

async function main() {
  const [carpeta, exe] = process.argv.slice(2)
  const datos = path.join(carpeta, 'datos'), bajadas = path.join(carpeta, 'bajadas'), lista = path.join(carpeta, 'mirado.txt')
  for (const d of [datos, bajadas]) fs.mkdirSync(d, { recursive: true })
  if (sockseeks().length) throw new Error('hay sockseek prendido')
  fs.writeFileSync(path.join(datos, 'napia.json'), JSON.stringify({ destino: bajadas, options: { calidad: 'buena', sacarRemaster: true, primeros: null, saltearTenes: false, arreglarNombres: true, preferirEstudio: true } }))
  fs.writeFileSync(lista, LISTA.join('\n') + '\n')
  process.env.NAPIA_SOCKSEEK = exe
  const app = await abrirApp(datos, { napia: true, argumentos: [lista], log: path.join(carpeta, 'napia.log'), puerto: 9362, tamano: '1300x900' })
  const decir = (s: string) => console.log(`${new Date().toLocaleTimeString('es-AR', { hour12: false })} ${s}`)
  try {
    await app.esperarTexto('Revisar la lista', 30_000)
    await app.captura(path.join(carpeta, '1-antes.png'))
    await app.clic('Revisar la lista')
    await espera(4000)
    await app.captura(path.join(carpeta, '2-revisando.png'))
    await app.esperarTexto(/no aparece/, 240_000)
    decir('revisada: ' + (await app.texto()).split('\n').filter((l) => /fácil|difícil|aparece|baja en/.test(l)).join(' | '))
    await app.captura(path.join(carpeta, '3-revisada.png'))
    await app.js('window.napia.start()')
    const t0 = Date.now()
    for (;;) {
      await espera(5000)
      const s = await app.js<{ running: boolean; finished: unknown; counts: Record<string, number> }>('window.napia.status()')
      if (!s.running && s.finished) { decir('terminó ' + JSON.stringify(s.counts)); break }
      if (Date.now() - t0 > 20 * 60_000) { decir('20 min: corto'); await app.js('window.napia.cancel()'); break }
    }
    const st = await app.js<{ tracks: { artist: string; title: string; state: string; calidad?: { estado: string } }[] }>('window.napia.status()')
    for (const t of st.tracks) decir(`- ${t.artist} - ${t.title}: ${t.state} ${t.calidad?.estado ?? ''}`)
    const txt = path.join(datos, 'listas')
    for (const f of fs.readdirSync(txt).filter((f) => f.endsWith('.txt'))) decir(`entrada ${f}: ${fs.readFileSync(path.join(txt, f), 'utf8').replace(/\r?\n/g, ' || ').slice(0, 600)}`)
    await app.captura(path.join(carpeta, '4-bajada.png'))
  } finally {
    await Promise.race([app.cerrar(), espera(30_000)])
    await espera(3000)
    decir('sockseek que quedan: ' + (sockseeks().join(', ') || 'ninguno'))
  }
  process.exit(0)
}
void main().catch((e) => { console.error(e); process.exit(1) })
