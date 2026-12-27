// Prueba en la app compilada, con el mouse de verdad de Chromium y música inventada: que un doble clic haga sonar el tema que se tocó
// (packages/diseno/src/dobleToque.ts), que la barra de arriba mida siempre lo mismo y se le lean el número y el botón (con 5, 1.234 y 12.345
// cambios, con y sin fallas, con y sin la ficha), que varias X seguidas saquen varios y que lo que no se pudo SE VEA sin mover el mouse.
// Antes: `npm run build`.
//
//   node scripts/run-ts.mjs scripts/probar-doble-clic-app.ts [--tamanos 900x560,1093x574,1366x768] [--idiomas es,en] [--cabina no,si] [--fotos <carpeta>] [--en <carpeta>]
//
// `--en`: dónde queda la música inventada y su base, para no armarla de nuevo la próxima vez (sin eso, una temporal que se borra).
// No molesta: ventana oculta, volumen en cero y sin aparato de sonido. Sale con 1 si algo falla.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { findFfmpeg } from '@paila/core/probe'
import { abrirApp, puertoLibre, type App } from './conducir'
import { irTocando } from './marco-app'
import { esperaVer, laBarra, medirBarra, proponer, seVe } from './medir-barra-aplicar'

const arg = (n: string, d: string) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d }
const TAMANOS = arg('tamanos', '900x560,1093x574,1366x768').split(','), IDIOMAS = arg('idiomas', 'es,en').split(','), CABINA = arg('cabina', 'no,si').split(','), FOTOS = arg('fotos', '')
/** Una ventana oculta dibuja un cuadro por segundo (a la vista, 60): lo que se reparte por ancho recién se puede medir después de esto. */
const CUADRO = 1500
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))
const QUEDA = arg('en', ''), tmp = QUEDA ? path.resolve(QUEDA) : fs.mkdtempSync(path.join(os.tmpdir(), 'paila-doble-clic-')), datos = path.join(tmp, 'datos'), musica = path.join(tmp, 'musica'), bandeja = path.join(tmp, 'bandeja')
const fallas: string[] = []

const PALABRAS = ['Noche', 'Puente', 'Lluvia', 'Patio', 'Tren', 'Farol', 'Esquina', 'Verano', 'Humo', 'Vereda']
function armarMusica() {
  const uno = (dir: string, artista: string, disco: string, n: number, titulo: string, hz: number) => {
    fs.mkdirSync(dir, { recursive: true })
    execFileSync(findFfmpeg()!, ['-v', 'error', '-f', 'lavfi', '-i', `sine=frequency=${hz}:duration=20,volume=0.02`, '-ac', '2', '-b:a', '192k', '-metadata', `artist=${artista}`, '-metadata', `title=${titulo}`, '-metadata', `album=${disco}`, '-metadata', `track=${n}`, '-metadata', 'date=2004', path.join(dir, `${String(n).padStart(2, '0')} - ${titulo}.mp3`)])
  }
  ;['Los Faroles', 'Barrio Norte', 'Terraza Azul', 'Vals del Humo'].forEach((a, i) => PALABRAS.forEach((p, j) => uno(path.join(musica, a, `Disco ${i + 1}`), a, `Disco ${i + 1}`, j + 1, `${p} ${i + 1}`, 200 + i * 97 + j * 31)))
  // a la Bandeja llegan, sueltos, ocho que ya están (los empareja y se comparan con doble clic)
  fs.mkdirSync(bandeja, { recursive: true })
  for (const p of PALABRAS.slice(0, 8)) { const n = PALABRAS.indexOf(p) + 1; fs.copyFileSync(path.join(musica, 'Barrio Norte', 'Disco 2', `${String(n).padStart(2, '0')} - ${p} 2.mp3`), path.join(bandeja, `Barrio Norte - ${p} 2.mp3`)) }
}

const abrir = async (tamano: string, idioma: string) => abrirApp(datos, {
  puerto: await puertoLibre(), tamano, argumentos: ['--mute-audio', '--disable-features=CalculateNativeWinOcclusion'], log: path.join(tmp, 'app.log'),
  env: { PAILA_IDIOMA: idioma, PAILA_MPV_AO: 'null', NAPIA_USER_DATA: path.join(tmp, 'napia-vacia'), ...APARTE() },
})

interface Fila { id: number; titulo: string; x: number; y: number; ancho: number }
/** Las filas enteras a la vista, de arriba a abajo. */
const filas = (app: App) => app.js<Fila[]>(`(() => { const b = document.querySelector('.tbody').getBoundingClientRect(); return [...document.querySelectorAll('.tbody .tr[data-id]')].map((e) => { const r = e.getBoundingClientRect(); return { id: +e.dataset.id, titulo: (e.querySelector('[data-col=title],[data-col=tema]') ?? e).innerText.split('\\n')[0], x: r.x, y: r.y + r.height / 2, ancho: Math.min(r.width, b.right - r.x), arriba: r.top, abajo: r.bottom } }).filter((f) => f.arriba >= b.top - 1 && f.abajo <= b.bottom + 1).sort((a, c) => a.y - c.y) })()`)
const dondeEsta = (app: App, id: number) => app.js<number | null>(`(() => { const e = document.querySelector('.tbody .tr[data-id="${id}"]'); if (!e) return null; const r = e.getBoundingClientRect(); return r.y + r.height / 2 })()`)
const suena = (app: App) => app.js<string>("document.querySelector('.player-info b')?.innerText ?? ''")
/** Lo que ocupa la barra de arriba (0: no está). */
const altoBarra = (app: App) => app.js<number>("document.querySelector('.top')?.offsetHeight ?? 0")

/** La primera vez: escanea, espera el análisis y deja algo hecho en el Historial (para el cartel «Lo último: …»). */
async function preparar() {
  if (fs.existsSync(path.join(tmp, 'listo'))) return
  armarMusica()
  const app = await abrir('1366x768', 'es')
  try {
    await app.js(`localStorage.setItem('paila.volume', '0'); localStorage.setItem('paila.recorrido', 'visto'); window.paila.addRoot(${JSON.stringify(musica)}, [])`)
    await app.js('window.paila.scanStart()')
    for (let i = 0; i < 900; i++) { await espera(1000); if (await app.js<boolean>('window.paila.getState().then((e) => !e.scan.running)') && (await app.js<number>('window.paila.getTracks().then((t) => t.rows.length)')) >= 40) break }
    await app.js(`(async () => { const t = await window.paila.getTracks(), ids = t.rows.slice(0, 10).map((r) => r[t.fields.indexOf('id')]); const p = await window.paila.stageChange(ids, 'genre', 'Rock'); await window.paila.applyChanges(p.map((c) => ({ id: c.id, huella: c.huella ?? '', fileId: c.fileId, rel: c.rel }))) })()`, 600_000)
    await espera(1500)
  } finally { app.matar(); await app.terminado; await espera(700) }
  const db = new DatabaseSync(path.join(datos, 'paila.db'))
  db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('inbox_dir', ?)").run(bandeja)
  db.close()
  for (const d of ['datos', 'musica']) fs.cpSync(path.join(tmp, d), path.join(tmp, `${d}-limpia`), { recursive: true, preserveTimestamps: true })
  fs.writeFileSync(path.join(tmp, 'listo'), '')
}

/** Nada de la cuenta de verdad: otra carpeta de usuario (ahí busca PAILA la configuración de sockseek) y el sockseek de mentira. */
const APARTE = () => { const casa = path.join(tmp, 'casa'); fs.mkdirSync(casa, { recursive: true }); return { APPDATA: casa, USERPROFILE: casa, NAPIA_SOCKSEEK_FALSO: path.resolve('tests/fixtures/sockseek-falso.mjs') } }

/** Cada corrida empieza con la misma base y la misma música. «Lo último: …» se ofrece 10 minutos: lo hecho al preparar pasa a ser de recién. */
function deRecien() {
  for (const d of ['datos', 'musica']) { fs.rmSync(path.join(tmp, d), { recursive: true, force: true }); fs.cpSync(path.join(tmp, `${d}-limpia`), path.join(tmp, d), { recursive: true, preserveTimestamps: true }) }
  const db = new DatabaseSync(path.join(datos, 'paila.db')), ahora = new Date().toISOString()
  db.prepare('UPDATE journal SET applied_at = ?').run(ahora); db.prepare('UPDATE tandas SET at = ?').run(ahora)
  db.close()
}

type Ver = (que: string, ok: boolean, dato?: unknown) => void
const cerrarFicha = async (app: App) => { await app.mouse(400, 20, { veces: 0 }); await app.js("document.querySelector('aside.detail .close')?.click(); 0"); await espera(500) }
/** El centro de cada uno de los que se ven enteros en la pantalla, con lo que dice. */
const centros = (app: App, sel: string) => app.js<{ x: number; y: number; dice: string }[]>(`[...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => { const r = e.getBoundingClientRect(); return { x: r.x + Math.min(r.width / 2, 60), y: r.y + r.height / 2, dice: e.innerText.trim() } }).filter((r) => r.y > 120 && r.y < innerHeight - 120)`)

/** Las otras listas donde dos toques seguidos hacen algo: la página de un disco y la Bandeja. */
async function otrasListas(app: App, ver: Ver, foto: (n: string) => Promise<void>) {
  await cerrarFicha(app); await espera(CUADRO) // con la ficha abierta la columna Álbum no se ve
  const celda = (await centros(app, '.tbody [data-col=album] .ir-a'))[2]
  if (celda) { await app.mouse(celda.x - 10, celda.y); await espera(1500) }
  else { const f = (await filas(app))[1]; await app.mouse(f.x + 60, f.y); await espera(CUADRO); await app.js("[...document.querySelectorAll('aside.detail .ir-a, aside.detail .link')].find((x) => /^Disco \\d/.test(x.innerText))?.click(); 0"); await espera(CUADRO) } // muy angosta, la columna no está: por la ficha
  const enDisco = await app.js<boolean>("!!document.querySelector('.pd-tema')")
  if (!enDisco) { ver('se abre la página del disco', false); await foto('falla-disco') }
  else {
    await app.js("document.querySelectorAll('.pd-tema')[4]?.scrollIntoView({ block: 'center' })"); await espera(CUADRO) // en una notebook la tapa ocupa toda la pantalla
    const t = (await centros(app, '.pd-tema .tema-ficha')).at(1)
    if (!t) { ver('la página del disco tiene temas a la vista', false); return }
    await app.mouse(t.x, t.y, { veces: 2, pausa: 200 }); await espera(1200)
    ver('página de un disco, doble clic en el nombre: suena ese', (await suena(app)).toLowerCase() === t.dice.toLowerCase(), { toque: t.dice, suena: await suena(app) })
  }
  await cerrarFicha(app)
  await app.js("window.dispatchEvent(new CustomEvent('paila:ir-a', { detail: 'inbox' })); 0")
  for (let i = 0; i < 60 && !await app.js("!!document.querySelector('.bj-fila:not(.bj-cab) .tema-ficha')"); i++) await espera(1000)
  await app.js("document.querySelector('.bj-fila:not(.bj-cab) .tema-ficha')?.scrollIntoView({ block: 'center' })"); await espera(CUADRO)
  const b = (await centros(app, '.bj-fila:not(.bj-cab) .bj-col:nth-child(2) .tema-ficha'))[0]
  if (!b) { ver('la Bandeja muestra lo que llegó', false, (await app.js<string>("document.querySelector('.main').innerText")).slice(0, 300)); return }
  const quien = await app.js<string>(`document.elementFromPoint(${b.x}, ${b.y}).closest('.bj-fila').querySelector('b').innerText`)
  await app.mouse(b.x, b.y, { veces: 2, pausa: 200 }); await espera(1200)
  const ventana = await app.js<string>("document.querySelector('.rep-modal')?.innerText ?? ''")
  ver('Bandeja, doble clic en un renglón: se compara ese', ventana.includes(quien.replace(/\.\w+$/, '')) || ventana.includes(quien.split(' - ')[1]?.replace(/\.\w+$/, '') ?? quien), { toque: quien, ventana: ventana.slice(0, 160) }); if (!ventana) await foto('falla-bandeja')
  await app.tecla('Escape'); await espera(400); await cerrarFicha(app)
}

const aprieta = (app: App, sel: string, dice = /./) => app.js<boolean>(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => ${dice}.test(x.innerText)); b?.click(); return !!b })()`)

/** Seis X seguidas en la cola, sin mover el mouse, sacan seis. */
async function seisX(app: App, ver: Ver) {
  await app.js("document.querySelectorAll('audio').forEach((a) => a.pause()); 0") // si el tema termina, la cola avanza sola y la cuenta da uno de más
  for (const pausa of [250, 350]) {
    await app.js(`(async () => { const t = await window.paila.getTracks(); window.dispatchEvent(new CustomEvent('paila:encolar', { detail: { ids: t.rows.slice(10, 22).map((r) => r[t.fields.indexOf('id')]), donde: 'end' } })) })()`); await espera(CUADRO)
    if (!await app.js("!!document.querySelector('.pq-row')")) { await app.js("[...document.querySelectorAll('.player button')].find((b) => /cola|queue/i.test(b.title + b.ariaLabel))?.click(); 0"); await espera(CUADRO) }
    await espera(7000) // el cartelito «se sumaron…» comparte la columna con la cola: al irse, la corre
    const cuantas = () => app.js<number>("document.querySelectorAll('.pq-row .pq-btn[title*=\"ola\"], .pq-row .pq-btn[title*=\"queue\"]').length")
    const x = (await app.js<{ x: number; y: number }[]>("[...document.querySelectorAll('.pq-row .pq-btn[title^=\"Sacar\"], .pq-row .pq-btn[title^=\"Remove\"]')].slice(0, 1).map((e) => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })"))[0]
    const antes = await cuantas()
    if (!x) { ver('la cola tiene con qué sacar', false); return }
    await app.mouse(x.x, x.y, { veces: 6, pausa }); await espera(500)
    ver(`seis X seguidas en la cola, cada ${pausa} ms: salen seis`, antes - await cuantas() === 6, { antes, quedan: await cuantas() })
  }
  await app.js("[...document.querySelectorAll('.player button')].find((b) => /cola|queue/i.test(b.title + b.ariaLabel))?.click(); 0"); await espera(500)
}

/** Lo que se dice de un archivo que no está donde estaba. */
const FALTA = /El archivo ya no está|The file (isn't where|is no longer)/

/** Aplicar con un archivo que ya no está, y deshacer con otro que tampoco: lo que no se pudo se lee sin mover el mouse. */
async function lasFallas(app: App, ver: Ver, foto: (n: string) => Promise<void>) {
  await cerrarFicha(app); await espera(CUADRO)
  const fs0 = await filas(app), malo = fs0[1].id, bueno = fs0[2].id
  const rel = await app.js<string>(`window.paila.getTracks().then((t) => { const r = t.rows.find((x) => x[t.fields.indexOf('id')] === ${malo}); return r[t.fields.indexOf('rel')] })`)
  fs.renameSync(path.join(musica, rel), path.join(tmp, 'se-corrio.mp3'))
  await app.js(`window.paila.stageChange([${malo}, ${bueno}], 'genre', 'Cumbia').then(() => { window.dispatchEvent(new Event('paila:papelera')) })`); await espera(CUADRO)
  await app.mouse(fs0[0].x + 200, fs0[0].y, { veces: 0 }); await espera(1500) // el mouse queda quieto en la primera fila
  // se cierra la ventana apenas arranca: cómo terminó lo dice la tira de arriba
  const alto = (await medirBarra(app)).alto, ok = await aprieta(app, '.tira-cambios > .tira-boton', /(para aplicar|to apply)$/) && (await espera(800), await aprieta(app, '.aplicar-ventana .btn', /^(Aplicar|Apply) /))
  await app.tecla('Escape')
  const v = await esperaVer(app, /1 (de|of) 2$/, '.tira-cambios'), m = await medirBarra(app)
  ver('falla al aplicar: la tira dice cuántos se hicieron, con el mouse en la primera fila', ok && !!v.ve && !m.mal.length && m.alto === alto && m.falla, { v, m }); await foto('falla-al-aplicar')
  // la misma tira, angosta y con la cuenta más larga: se le cambian los números en la pantalla
  await app.mouse(fs0[0].x + fs0[0].ancho * 0.3, fs0[0].y); await espera(CUADRO)
  await app.js("document.querySelectorAll('.tira-cambios .tira-que').forEach((e) => { e.textContent = e.textContent.replace(/\\d+/g, '12.345') }); 0"); const g = await medirBarra(app)
  ver('  y con 12.345 y la ficha abierta, también', !g.mal.length && g.alto === alto && g.numeros[0] === '12.345', g); await foto('barra-listo'); await cerrarFicha(app)
  await aprieta(app, '.tira-cambios > .tira-boton', /./)
  const por0 = await esperaVer(app, FALTA, '.aplicar-ventana')
  ver('  y por qué, en la ventana', !!por0.ve, por0); await app.tecla('Escape'); await espera(CUADRO)
  const q = await medirBarra(app); ver('  cerrada la ventana, el que no se pudo sigue a la vista', q.numeros[0] === '1' && !q.mal.length, q)
  await proponer(app, datos, 0)

  const otro = await app.js<string>("window.paila.history().then(async (h) => { const e = h.find((x) => /10/.test(x.summary)), d = await window.paila.historyDetail(e.kind, e.id), t = await window.paila.getTracks(), i = d.rows.map((r) => r.fileId).find((x) => x != null); return t.rows.find((x) => x[t.fields.indexOf('id')] === i)[t.fields.indexOf('rel')] })")
  fs.renameSync(path.join(musica, otro), path.join(tmp, 'se-corrio-2.mp3'))
  await app.js("window.dispatchEvent(new CustomEvent('paila:ir-a', { detail: 'history' })); 0"); await espera(CUADRO)
  const tocar = async (sel: string, dice = /./) => { const b = (await app.js<{ x: number; y: number }[]>(`[...document.querySelectorAll(${JSON.stringify(sel)})].filter((e) => ${dice}.test(e.innerText.trim())).slice(0, 1).map((e) => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x + Math.min(r.width / 2, 150), y: r.y + r.height / 2 } })`))[0]; if (b) await app.mouse(b.x, b.y); await espera(CUADRO); return !!b }
  const pasos = [await tocar('.lista-filas .box-head', /10/), await tocar('.hist-detail .btn', /^(Deshacer|Undo)/), await tocar('.hist-detail .confirmar .btn', /^(Sí|Yes)/)]
  const u = await esperaVer(app, /(Uno no se pudo|One couldn't be done)/, '.main .page'), por = await esperaVer(app, FALTA, '.main .page')
  ver('deshacer con un archivo que falta: se lee cuál no se pudo, sin mover el mouse', pasos.every(Boolean) && !!u.ve && !!por.ve, { pasos, u, por }); await foto('falla-al-deshacer')
  // otra vez, con la página abajo de todo cuando termina: la trae a la vista, salvo que la haya bajado la persona (la rueda)
  for (const rueda of [false, true]) {
    await tocar('.hist-detail .btn', /^(Deshacer|Undo)/)
    const abajo = await app.js<number>(`(() => { let c = document.querySelector('.hist-detail').parentElement; while (c && !(c.scrollHeight > c.clientHeight + 20 && /auto|scroll/.test(getComputedStyle(c).overflowY))) c = c.parentElement
      window.__caja = c; [...document.querySelectorAll('.hist-detail .confirmar .btn')].find((b) => /^(Sí|Yes)/.test(b.innerText)).click()
      if (${rueda}) c.dispatchEvent(new WheelEvent('wheel', { deltaY: 900, bubbles: true })); c.scrollTop = 99999; return c.scrollTop })()`)
    await espera(4000)
    const s = await seVe(app, /(Uno no se pudo|One couldn't be done)/, '.main .page'), queda = await app.js<number>('window.__caja.scrollTop'), tope = await app.js<number>('window.__caja.scrollHeight - window.__caja.clientHeight')
    await foto(rueda ? 'bajo-la-persona' : 'no-bajo')
    ver(rueda ? 'si la persona bajó la página, no se la mueve' : 'si no la movió la persona, la falla se trae a la vista', !!s && (rueda ? queda > tope - 3 : s.ve), { abajo, queda, tope, s })
  }
}

async function enUnTamano(tamano: string, idioma: string, cabina: boolean) {
  const donde = `${tamano} ${idioma}${cabina ? ' cabina' : ''}`
  deRecien()
  const app = await abrir(tamano, idioma)
  const ver = (que: string, ok: boolean, dato: unknown = '') => { console.log(`${ok ? 'bien ' : 'FALLA'} ${donde} · ${que} ${JSON.stringify(dato)}`); if (!ok) fallas.push(`${donde}: ${que}`) }
  const foto = async (n: string) => { if (FOTOS) await app.captura(path.join(FOTOS, `${donde.replace(/ /g, '-')}-${n}.png`)) }
  try {
    await app.js("localStorage.setItem('paila.volume', '0'); localStorage.setItem('paila.recorrido', 'visto'); localStorage.removeItem('paila.deshacer-oculto'); localStorage.setItem('paila.cabina', '" + (cabina ? 1 : 0) + "'); 0")
    await app.js('location.reload(); 0').catch(() => {})
    await espera(4000)
    const aTuMusica = async () => { await app.js("document.querySelector('.rec-saltar, .recorrido .link')?.click(); 0"); await app.tecla('Escape'); await irTocando(app, 'library', 0); await espera(700) }
    await aTuMusica(); await cerrarFicha(app)
    await foto('0-tu-musica')
    console.log(`      ventana ${await app.js('innerWidth + "x" + innerHeight')}, cartel ${await altoBarra(app)} px, filas a la vista ${(await filas(app)).length}`)

    /** Doble clic en una fila, con la ficha cerrada; `lado`: a qué altura del ancho. */
    const doble = async (cual: number, lado: number, nombre: string, pausa = 150) => {
      await cerrarFicha(app); await espera(CUADRO) // las columnas se reacomodan recién en el cuadro que sigue
      const antes = await altoBarra(app), f = ((fs) => fs.at(cual) ?? fs.at(-1)!)(await filas(app))
      // al costado del nombre del disco o del artista: esos con un solo toque llevan a su página
      const x = await app.js<number>(`(() => { let x = ${f.x + f.ancho * lado}; while (document.elementFromPoint(x, ${f.y})?.closest('.ir-a')) x += 6; return x })()`)
      await app.mouse(x, f.y, { veces: 0 }); await espera(60)
      await app.js("window.__cayo = []; if (!window.__mira) { window.__mira = 1; window.addEventListener('mousedown', (e) => window.__cayo.push(e.target.closest('.ir-a, button')?.className ?? e.target.closest('.tr')?.dataset.id ?? e.target.className), true) } 0")
      await app.mouse(x, f.y, { veces: 2, pausa })
      await espera(900)
      const s = await suena(app), y = await dondeEsta(app, f.id)
      ver(`doble clic ${nombre}: suena el que se tocó`, s.toLowerCase() === f.titulo.toLowerCase(), { toque: f.titulo, suena: s, cartel: [antes, await altoBarra(app)], fila: [Math.round(f.y), y && Math.round(y)], cayo: await app.js('window.__cayo') })
      if (s.toLowerCase() !== f.titulo.toLowerCase()) await foto(`falla-${nombre.replace(/\W+/g, '-')}`)
      return { f, y }
    }
    const t = await doble(3, 0.3, 'en una fila del medio')
    ver('  y la fila no se movió', t.y != null && Math.abs(t.y - t.f.y) < 2, { antes: t.f.y, ahora: t.y })
    await foto('1-doble-clic')
    await doble(1, 0.3, 'en otra, rápido', 60)
    await doble(0, 0.3, 'en la primera')
    await doble(2, 0.93, 'a la derecha, donde se abre la ficha')
    await doble(-1, 0.5, 'en la última a la vista')
    // la barra ya no crece, pero algo puede aparecer arriba entre los dos toques
    await app.js("window.addEventListener('mouseup', () => setTimeout(() => { const d = document.createElement('div'); d.id = 'corre'; d.style.cssText = 'height:28px;flex:none'; document.querySelector('.main').prepend(d) }, 50), { once: true }); 0")
    const c = await doble(3, 0.3, 'con la lista corrida entre los dos toques', 400)
    ver('  y se había corrido de verdad', c.y != null && Math.abs(c.y - c.f.y) > 20, { antes: c.f.y, ahora: c.y })
    await app.js("document.getElementById('corre').remove()")
    await cerrarFicha(app)

    const abrirFicha = async () => { const f = (await filas(app))[0]; await app.mouse(f.x + f.ancho * 0.3, f.y) }
    await laBarra(app, datos, { ver, idioma, foto, abrirFicha, cerrarFicha: () => cerrarFicha(app) })

    // Ctrl, Mayúsculas y el menú del botón derecho: caen en la fila que se tocó
    await cerrarFicha(app)
    const elegidas = () => app.js<number[]>("[...document.querySelectorAll('.tbody .tr.sel')].map((e) => +e.dataset.id)")
    // en un lugar de la fila que siga a la vista, y sin botón, con la ficha abierta (en la ventana mínima le quedan 200 px)
    await abrirFicha(); await espera(CUADRO)
    const fs0 = await filas(app), a = fs0[0], b = fs0[2]
    const dx = await app.js<number>(`(() => { for (let d = 30; d < 400; d += 4) if ([${a.y}, ${b.y}].every((y) => { const e = document.elementFromPoint(${a.x} + d, y); return e?.closest('.tr[data-id]') && !e.closest('button, a') })) return d; return 200 })()`)
    await cerrarFicha(app); await espera(CUADRO)
    await app.mouse(a.x + dx, a.y); await espera(60); await app.mouse(b.x + dx, b.y, { ctrl: true }); await espera(700)
    ver('Ctrl + clic elige esas dos', JSON.stringify((await elegidas()).sort()) === JSON.stringify([a.id, b.id].sort()), { quiero: [a.id, b.id], quedo: await elegidas() })
    await cerrarFicha(app)
    await app.mouse(a.x + dx, a.y); await espera(60); await app.mouse(b.x + dx, b.y, { shift: true }); await espera(700)
    ver('Mayúsculas + clic elige el tramo', (await elegidas()).length === 3, { quedo: await elegidas() })
    await cerrarFicha(app)
    await app.mouse(a.x + dx, a.y); await espera(60); await app.mouse(b.x + dx, b.y, { derecho: true }); await espera(500)
    const menu = await app.js<string>("document.querySelector('.menu-tema')?.innerText ?? ''")
    ver('el botón derecho abre el menú de esa fila', menu.includes(b.titulo), { quiero: b.titulo, menu: menu.slice(0, 60) })
    // dos toques en «Reproducir»: el menú se cierra con el primero y el segundo cae en la fila de abajo, que no tiene que sonar. En la primera
    // fila, el menú se abre siempre para abajo: «Reproducir» queda sobre otra, y se toca donde esa no tiene un enlace (si no, no prueba nada)
    await app.tecla('Escape'); await espera(CUADRO); await app.mouse(a.x + dx, a.y, { derecho: true }); await espera(CUADRO)
    const rep = await app.js<{ x: number; y: number; abajo: number }>("(() => { const e = [...document.querySelectorAll('.menu-tema button, .menu-tema [role=menuitem]')].find((x) => /^(Reproducir|Play)/.test(x.innerText.trim())), r = e.getBoundingClientRect(), y = r.y + r.height / 2; for (let x = r.x + 6; x < r.right - 6; x += 6) { const k = document.elementsFromPoint(x, y).find((k) => k.closest('.tr[data-id]')); if (k && !k.closest('.ir-a, button, a')) return { x, y, abajo: +k.closest('.tr[data-id]').dataset.id } } return { x: r.x + 20, y, abajo: 0 } })()")
    await app.mouse(rep.x, rep.y, { veces: 2, pausa: 250 }); await espera(1200)
    ver(`dos toques en «Reproducir» del menú: suena ese${rep.abajo ? ', no el de la fila de abajo' : ' (abajo no hay lugar sin enlace: acá no prueba más que eso)'}`, rep.abajo !== a.id && (await suena(app)).toLowerCase() === a.titulo.toLowerCase(), { quiero: a.titulo, suena: await suena(app), abajo: fs0.find((f) => f.id === rep.abajo)?.titulo })
    await app.tecla('Escape'); await espera(300)
    await otrasListas(app, ver, foto)
    await aTuMusica(); await espera(500)
    await seisX(app, ver)
    await lasFallas(app, ver, foto)
  } finally { app.matar(); await app.terminado; await espera(700) }
}

try {
  await preparar()
  for (const t of TAMANOS) for (const i of IDIOMAS) for (const c of CABINA) await enUnTamano(t, i, c === 'si')
} finally { if (!QUEDA) try { fs.rmSync(tmp, { recursive: true, force: true }) } catch { console.log(`Quedó ${tmp}`) } }
console.log(fallas.length ? `\n${fallas.length} fallas:\n${fallas.join('\n')}` : '\nTodo bien.')
process.exit(fallas.length ? 1 : 0)
