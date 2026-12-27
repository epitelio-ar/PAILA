// Mide las trabas de la ventana (el autor, 08/12: «el botón de "no son repetidos" clava un segundo el programa»): abre la app
// COMPILADA oculta con una COPIA de la base y solo para mirar (PAILA_SOLO_LECTURA), recorre las pantallas y aprieta botones de
// decidir ("No son repetidos" en Duplicados y otros) midiendo dos cosas:
//   - en la ventana: cuánto tarda hasta que se ve el resultado y el hueco más largo sin poder dibujar ni contestar;
//   - en el proceso principal (electron/pedidos.ts, PAILA_MEDIR_IPC): cuánto lo dejó ocupado cada pedido. Mientras está ocupado,
//     la ventana no se puede mover ni recibe clics: se ve clavada.
// Antes: `npm run build`. Es trabajo pesado (abre la app con miles de temas): con el turno tomado (`npm run turnos`).
//   node scripts/run-ts.mjs scripts/trabas.ts --base <carpeta con paila.db> [--salida <carpeta>] [--veces 3]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { abrirApp } from './conducir'
import { soloConDj } from './marco-app'
import { PANTALLAS } from './pantallas'

const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined }
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))
const fuente = arg('--base') ?? path.join(process.env.APPDATA ?? os.homedir(), 'PAILA')
const salida = path.resolve(arg('--salida') ?? 'trabas')
const veces = Number(arg('--veces') ?? 3)
fs.mkdirSync(salida, { recursive: true })
// cada corrida arranca de la misma copia: el antes y el después se comparan con los mismos datos
const datos = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-trabas-'))
for (const f of ['paila.db', 'paila.db-wal', 'paila.db-shm']) if (fs.existsSync(path.join(fuente, f))) fs.copyFileSync(path.join(fuente, f), path.join(datos, f))
const ipc = path.join(salida, 'ipc.jsonl')
fs.rmSync(ipc, { force: true })
process.env.PAILA_MEDIR_IPC = ipc

/** En la ventana: corre `accion`, espera a que `listo` dé true y mide el tiempo y el hueco más largo del hilo de la interfaz. */
const AYUDA = `window.__medir = (accion, listo, limite = 8000) => new Promise((res) => {
  const t0 = performance.now(); let ult = t0, hueco = 0
  const tick = () => { const n = performance.now(); hueco = Math.max(hueco, n - ult); ult = n
    let ok = false; try { ok = !!listo() } catch {}
    if (ok || n - t0 > limite) res({ ms: Math.round(n - t0), hueco: Math.round(hueco), ok }); else setTimeout(tick, 4) }
  try { accion() } catch (e) { res({ ms: 0, hueco: 0, ok: false, error: String(e) }); return }
  setTimeout(tick, 4)
})`

interface Fila { que: string; ms: number; hueco: number; principal: number; ok: boolean; peor?: string }
const filas: Fila[] = []
const leerIpc = (desde: number) => (fs.existsSync(ipc) ? fs.readFileSync(ipc, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as { canal: string; traba: number; total: number; at: number; ultimo?: string }) : []).filter((m) => m.at >= desde)

const app = await abrirApp(datos, { puerto: 9517, soloLectura: true, tamano: '1600x1000', log: path.join(salida, 'app.log') })
try {
  await app.esperarTexto(/Inicio|Home/, 60_000)
  await espera(4000) // que termine de cargar lo del arranque
  await app.js(AYUDA)
  const medir = async (que: string, accion: string, listo: string, limite = 8000) => {
    const desde = Date.now()
    const r = await app.js<{ ms: number; hueco: number; ok: boolean; error?: string }>(`window.__medir(() => { ${accion} }, () => (${listo}), ${limite})`)
    await espera(300)
    const ms = leerIpc(desde)
    const peor = ms.reduce((a, m) => (m.traba > (a?.traba ?? 0) ? m : a), null as null | (typeof ms)[number])
    const f: Fila = { que, ms: r.ms, hueco: r.hueco, principal: peor?.traba ?? 0, ok: r.ok, ...(peor ? { peor: peor.canal === '(pulso)' ? `pulso tras ${peor.ultimo}` : peor.canal } : {}) }
    filas.push(f)
    console.log(`${que.padEnd(38)} ${String(f.ms).padStart(6)} ms · hueco ventana ${String(f.hueco).padStart(5)} ms · principal ocupado ${String(f.principal).padStart(5)} ms${f.peor ? ` (${f.peor})` : ''}${f.ok ? '' : ' · NO TERMINÓ'}${r.error ? ` · ${r.error}` : ''}`)
    return f
  }
  const ir = (p: string) => `window.__t0 = performance.now(); window.dispatchEvent(new CustomEvent('paila:ir-a', { detail: ${JSON.stringify(p)} }))`
  // una pantalla que abre: se mira 2 s (lo que pide al abrir) y cuenta el hueco más largo y lo que ocupó el proceso principal
  const dosSegundos = `performance.now() - window.__t0 > 2000`

  // 1. abrir cada pantalla
  for (const p of PANTALLAS) {
    if (soloConDj(p.clave)) continue
    await medir(`abrir ${p.clave}`, ir(p.clave), dosSegundos)
    await espera(300)
  }

  // 2. Duplicados: "No son repetidos" (el primer grupo), varias veces
  await medir('abrir dups (otra vez)', ir('dups'), `document.querySelector('.dup-grupo')`)
  await espera(1500)
  // la ficha desde Duplicados (después de 1.0.5: el nombre de cada copia la abre al costado)
  if (await app.js<boolean>(`!!document.querySelector('.dup-grupo .tema-ficha')`)) {
    await medir('ficha desde Duplicados', `document.querySelector('.dup-grupo .tema-ficha').click()`, `document.querySelector('aside.detail')`)
    await app.captura(path.join(salida, 'ficha-desde-duplicados.png')).catch(() => {})
    await espera(800)
  }
  await app.captura(path.join(salida, 'duplicados-antes-de-marcar.png')).catch(() => {})
  for (let i = 0; i < veces; i++) {
    const hay = await app.js<boolean>(`!!document.querySelector('.dup-grupo')`)
    if (!hay) { console.log('Duplicados: no hay grupos'); break }
    await app.js(`window.__antes = document.querySelector('.dup-grupo').innerText`)
    await medir(`No son repetidos (${i + 1})`, `[...document.querySelector('.dup-grupo').querySelectorAll('button')].find((b) => /No son repetidos|They aren't repeats/.test(b.textContent)).click()`,
      `document.querySelector('.dup-grupo')?.innerText !== window.__antes`)
    await espera(1200)
  }
  await app.captura(path.join(salida, 'duplicados-despues-de-marcar.png')).catch(() => {})
  // "Me quedo con esta" (solo en la pantalla: no tendría que tocar el proceso principal)
  await medir('Me quedo con esta', `[...document.querySelectorAll('.dup-grupo button')].find((b) => /^Me quedo/.test(b.textContent))?.click()`, `true`)
  await espera(800)

  // 3. Ordenar, "Para decidir vos": "Dejar los dos" en la primera carta
  await medir('abrir ordenar (otra vez)', ir('ordenar'), dosSegundos)
  await espera(2500)
  for (let i = 0; i < veces; i++) {
    const hay = await app.js<boolean>(`!![...document.querySelectorAll('.ord-carta button')].find((b) => /Dejar los dos|Keep both/i.test(b.textContent))`)
    if (!hay) { console.log('Ordenar: no hay cartas de "Dejar los dos"'); break }
    await app.js(`window.__antes = document.querySelector('.ord-carta').innerText`)
    await medir(`Dejar los dos (${i + 1})`, `[...document.querySelectorAll('.ord-carta button')].find((b) => /Dejar los dos|Keep both/i.test(b.textContent)).click()`,
      `document.querySelector('.ord-carta')?.innerText !== window.__antes`)
    await espera(1200)
  }
  // 4. Ordenar: destildar y volver a tildar el primero que haya
  for (let i = 0; i < veces; i++) {
    const hay = await app.js<boolean>(`!!document.querySelector('main.main input[type=checkbox]:not(:disabled)')`)
    if (!hay) break
    await app.js(`window.__antes = document.querySelector('main.main input[type=checkbox]:not(:disabled)').checked`)
    await medir(`Ordenar: tildar/destildar (${i + 1})`, `document.querySelector('main.main input[type=checkbox]:not(:disabled)').click()`,
      `document.querySelector('main.main input[type=checkbox]:not(:disabled)').checked !== window.__antes`)
    await espera(800)
  }
  // 5. la biblioteca: elegir un tema (abre la ficha al costado)
  await medir('abrir biblioteca', ir('library'), `document.querySelector('.tbody .tr')`)
  await espera(1500)
  await medir('elegir un tema (ficha)', `document.querySelectorAll('.tbody .tr')[3]?.click()`, `document.querySelector('aside.detail')`)
  await espera(800)
} finally {
  fs.writeFileSync(path.join(salida, 'trabas.json'), JSON.stringify(filas, null, 2))
  const todos = leerIpc(0).filter((m) => m.canal !== '(pulso)').sort((a, b) => b.traba - a.traba).slice(0, 25)
  console.log('\nLos pedidos que más ocuparon el proceso principal:')
  for (const m of todos) console.log(`  ${m.canal.padEnd(32)} ${String(m.traba).padStart(6)} ms de una · ${String(m.total).padStart(6)} ms en total`)
  await app.cerrar().catch(() => app.matar())
  try { fs.rmSync(datos, { recursive: true, force: true }) } catch { /* queda en temporales */ }
}
