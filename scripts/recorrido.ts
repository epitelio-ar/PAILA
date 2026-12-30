// `npm run recorrido`: la auditoría automática de PAILA. Abre la app COMPILADA oculta y solo para mirar (PAILA_SOLO_LECTURA), con
// una COPIA de la base de esta PC, y pasa por todas las pantallas, sus secciones plegables y sus pestañas de adentro en dos tamaños:
// 1093×574 (una notebook de 1366×768 con Windows al 125 %) y 1600×1000. De cada vista guarda la captura y el texto, y controla solo:
//   - textos sin traducir (con una pasada más en inglés);
//   - lo que tiene forma de botón y no hace nada;
//   - lo que se sale de la ventana, se corta o se encima;
//   - el mismo número distinto en dos pantallas (total de temas, lo que hay para aplicar);
//   - la pantalla que cambia sola (nadie la pidió), y los errores de la ventana.
// Deja un informe en <salida>/<fecha>/informe.html con las capturas, los avisos y qué cambió contra el recorrido anterior.
// Antes: `npm run build` (si lo armado es más viejo que el código, frena; `--con-app-vieja` sigue igual). No toca la Música ni la base real. No dispara la búsqueda en internet (con la copia de la base, PAILA la
// arrancaría sola al abrir Ordenar): en la copia anota que ya buscó hoy. `--con-internet` la deja correr y espera a que termine
// mirando si la pantalla cambia sola (lo del 11/12).
//
//   npm run recorrido
//   npm run recorrido -- --solo home,ordenar,online      solo esas pantallas (la clave de cada una)
//   npm run recorrido -- --tamanos 1093x574 --sin-ingles  una sola pasada
//   npm run recorrido -- --salida <carpeta> --datos <carpeta con paila.db> --contra <recorrido anterior>
//   npm run recorrido -- --con-internet 15                deja buscar en internet y espera hasta 15 minutos
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { abrirApp, type App } from './conducir'
import { copiaDeLaBase } from './captura.mjs'
import { MEDIR } from './pantallas'
import { ABRIBLES, MIRAR, VIGIA, cambiosSolos, datosDeLaBase, esDelPrograma, frenarInternet, leerMedidas, numerosDistintos, sinTraducir, tocar, type Aviso, type Cambio, type Lectura, type Mirada } from './recorrido-controles'
import { armarInforme, recorridoAnterior, type Recorrido, type Vista } from './recorrido-informe'
import { esElCorrido } from './corrido.mjs'
import { exigirAppAlDia } from './app-al-dia.mjs'

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))
const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined }
const hay = (n: string) => process.argv.includes(n)
const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)

/** Las pantallas, por su clave (la de `paila:ir-a`), en el orden de las pestañas. La ficha se abre con el primer tema de Tu música. */
export const PANTALLAS = [
  'home', 'library', 'playlists', 'escuchando', 'requests', 'folderpl',
  'ordenar', 'dups', 'tidy', 'generos', 'albums', 'organize', 'sonido', 'wishlist', 'inbox', 'volumen', 'silencios', 'carry',
  'rekordbox', 'setbuilder', 'separar', 'tracklist', 'stats', 'space', 'comprimidos', 'servidor', 'history', 'trash', 'settings', 'ficha',
] as const
/** Cuántas secciones plegables y pestañas de adentro se abren por pantalla, como mucho (para que el recorrido no se haga eterno). */
const TOPE_ABRIBLES = 12

/** Lo que dice una pantalla mientras todavía está juntando sus datos: quieta no alcanza, hay que esperar a que se vaya. */
const CARGANDO = /contando…|Armando la lista|Cargando…|Calculando…|Leyendo…|Midiendo…|Counting…|Building the list|Loading…|Calculating…/i

/** Espera a que la pantalla deje de cambiar (el mismo texto tres veces seguidas) y de cargar, hasta `max` ms (cargando, hasta un minuto). */
async function quieta(app: App, max = 12_000) {
  const t0 = Date.now()
  let antes = '', iguales = 0, cargando = false
  while (Date.now() - t0 < (cargando ? Math.max(max, 60_000) : max)) {
    const r = await Promise.race([app.js<string>(`(() => { const m = document.querySelector('main')?.innerText ?? ''; return m.length + ':' + m.slice(0, 1500) })()`), espera(6_000).then(() => null)])
    if (r === null) return { ms: Date.now() - t0, congelada: true }
    cargando = CARGANDO.test(r)
    if (r === antes && !cargando) { if (++iguales >= 3) return { ms: Date.now() - t0, congelada: false } } else { iguales = 0; antes = r }
    await espera(150)
  }
  return { ms: Date.now() - t0, congelada: false, cargando }
}

const irA = (app: App, pantalla: string) => app.js(`(() => { window.__rec.pedido = Date.now(); window.dispatchEvent(new CustomEvent('paila:ir-a', { detail: ${JSON.stringify(pantalla)} })); return 0 })()`)
const cerrarVentanitas = (app: App) => app.js(`(() => { window.__rec && (window.__rec.pedido = Date.now()); (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return 0 })()`)

interface Pasada { tamano: string; idioma: 'es' | 'en'; fotos: boolean; solo?: string[]; conInternet?: number; /** dice si un texto sale de la música y no del programa */ esDato: (t: string) => boolean }

/** Una pasada: abre la app en un tamaño y un idioma y recorre todo. Devuelve las vistas y los avisos que se ven en la ventana. */
async function pasada(datos: string, dir: string, o: Pasada, puerto: number): Promise<{ vistas: Vista[]; avisos: Aviso[]; lecturas: Lectura[] }> {
  const vistas: Vista[] = [], avisos: Aviso[] = [], lecturas: Lectura[] = []
  const app = await abrirApp(datos, { puerto, soloLectura: true, tamano: o.tamano, log: path.join(dir, `app-${o.tamano}-${o.idioma}.log`) })
  const ya = new Set<string>() // lo que se repite en todas las pantallas (la barra de arriba, la lateral) se avisa una sola vez
  const avisar = (a: Aviso) => { const k = `${a.tipo}|${a.detalle}`; if (a.tipo !== 'cambia sola' && ya.has(k)) return; ya.add(k); avisos.push(a) }
  try {
    await app.esperarTexto(/Inicio|Home/, 90_000)
    await espera(3500)
    if (o.idioma === 'en') {
      await app.js(`window.paila.setIdioma('en').then(() => location.reload())`).catch(() => { /* se recargó antes de contestar */ })
      await espera(5000)
      await app.js(`document.head.insertAdjacentHTML('beforeend','<style>*{animation:none!important;transition:none!important}</style>'); 0`)
    }
    // al abrir, PAILA mira las carpetas sola: se espera a que termine (hasta 4 min) para que los números ya no se muevan
    for (let i = 0; i < 120; i++) { if (!/Buscando archivos|archivos encontrados|Looking for files|files found/i.test(await app.js<string>(`document.querySelector('header')?.innerText ?? ''`).catch(() => ''))) break; await espera(2000) }
    await cerrarVentanitas(app)
    await app.js(VIGIA)
    let consolaVista = app.consola.length

    /** Mira la vista abierta: captura, texto y controles. */
    const mirar = async (pantalla: string, variante: string, ms: number) => {
      const m = await Promise.race([app.js<Mirada>(MIRAR), espera(25_000).then(() => null)])
      if (!m) { avisar({ tipo: 'no abre', pantalla, variante, tamano: o.tamano, detalle: 'la ventana no contestó en 25 s (congelada)' }); return null }
      const med = await app.js<Record<string, any>>(MEDIR).catch((): Record<string, any> => ({}))
      const arriba = await app.js<string>(`[...document.querySelectorAll('header')].map((e) => e.innerText).join('\\n')`).catch(() => '')
      const nombre = `${pantalla}${variante ? `--${slug(variante)}` : ''}`
      const base = path.join(o.idioma === 'es' ? o.tamano : `${o.tamano}-${o.idioma}`, nombre)
      fs.mkdirSync(path.dirname(path.join(dir, 'textos', base)), { recursive: true })
      fs.writeFileSync(path.join(dir, 'textos', `${base}.txt`), `${m.titulo}\n[arriba] ${arriba.replace(/\n+/g, ' · ')}\n\n${m.texto}`)
      let captura: string | undefined
      if (o.fotos) { captura = `capturas/${base.split(path.sep).join('/')}.png`; await app.captura(path.join(dir, captura)).catch(() => { captura = undefined }) }
      const v: Vista = { pantalla, variante, tamano: o.tamano, idioma: o.idioma, titulo: m.titulo, cual: m.cual, captura, texto: `textos/${base.split(path.sep).join('/')}.txt`, ms, programa: m.programa, desplazable: m.desplazable }
      vistas.push(v)
      const donde = { pantalla, variante, tamano: o.tamano }
      for (const x of m.muertos) avisar({ tipo: 'botón que no hace nada', ...donde, detalle: x })
      for (const x of m.trabajos) avisar({ tipo: 'trabajo corriendo', ...donde, detalle: x })
      if (med.costado) avisar({ tipo: 'se sale o se corta', ...donde, detalle: 'la pantalla se desplaza de costado' })
      for (const x of med.salen ?? []) avisar({ tipo: 'se sale o se corta', ...donde, detalle: `se sale por la derecha: ${x.que} «${x.texto}»` })
      for (const x of (med.cortados ?? []).filter((c: string) => !o.esDato(c) && esDelPrograma(c, m.programa))) avisar({ tipo: 'se sale o se corta', ...donde, detalle: `texto cortado: «${x}»` })
      // la barra de arriba queda fija: lo que pasa por debajo al bajar no está encimado
      for (const x of (med.encimados ?? []).filter((e: string) => !e.split(' ⟷ ').some((p) => p.trim().length > 2 && arriba.includes(p.trim())))) avisar({ tipo: 'se sale o se corta', ...donde, detalle: `controles encimados: ${x}` })
      // con una sección plegable recién abierta la pantalla ya bajó hasta ella: ahí no se mide si el botón principal quedó a la vista
      if (med.principal && !med.principal.aLaVista && !variante.startsWith('plegable')) avisar({ tipo: 'se sale o se corta', ...donde, detalle: `el botón principal «${med.principal.texto}» no se ve sin bajar` })
      if (o.idioma === 'es') lecturas.push(...leerMedidas(pantalla, variante, o.tamano, m.texto, arriba))
      // lo de abajo: una captura más si la pantalla es larga
      if (o.fotos && m.desplazable > 200 && !variante) {
        await app.js(`(() => { const m = document.querySelector('main'); m.scrollTop = m.scrollHeight; return 0 })()`); await espera(400)
        v.capturaAbajo = `capturas/${base.split(path.sep).join('/')}--abajo.png`
        await app.captura(path.join(dir, v.capturaAbajo)).catch(() => { v.capturaAbajo = undefined })
        await app.js(`(() => { document.querySelector('main').scrollTop = 0; return 0 })()`)
      }
      return m
    }
    /** Los cambios de pantalla que nadie pidió y los errores de la ventana desde la última vez. */
    const novedades = async (pantalla: string) => {
      const cambios = await app.js<Cambio[]>('window.__rec ? window.__rec.cambios.splice(0) : []').catch(() => [])
      for (const c of cambiosSolos(cambios)) avisar({ tipo: 'cambia sola', pantalla, variante: '', tamano: o.tamano, detalle: `estando en ${pantalla}, la app pasó sola de ${c.de} a ${c.a}` })
      for (const l of app.consola.slice(consolaVista)) if (/^(ERROR|error:)/.test(l) || l.startsWith('(la ventana cargó de nuevo')) avisar({ tipo: 'error', pantalla, variante: '', tamano: o.tamano, detalle: l.slice(0, 300) })
      consolaVista = app.consola.length
    }

    let cualAntes = ''
    for (const pantalla of PANTALLAS.filter((p) => !o.solo || o.solo.includes(p))) {
      const t0 = Date.now()
      if (pantalla === 'ficha') { await irA(app, 'library'); await quieta(app, 6000); await app.js(`(() => { window.__rec.pedido = Date.now(); document.querySelector('.tbody .tr')?.click(); return 0 })()`); await espera(800) }
      await irA(app, pantalla)
      const q = await quieta(app)
      const m = await mirar(pantalla, '', Date.now() - t0)
      console.log(`${o.tamano} ${o.idioma} ${pantalla}: ${Date.now() - t0} ms${q.congelada ? ' · CONGELADA' : ''}${'cargando' in q && q.cargando ? ' · seguía cargando al minuto' : ''}`)
      if (!m) continue
      if (m.cual === cualAntes && !['requests', 'folderpl', 'ficha', 'escuchando'].includes(pantalla)) avisar({ tipo: 'no abre', pantalla, variante: '', tamano: o.tamano, detalle: `pedí ${pantalla} y la app siguió en ${m.cual}` })
      cualAntes = m.cual
      // las secciones plegadas y las pestañas de adentro: se abren de a una, se miran y se dejan como estaban
      const ab = await app.js<{ plegables: { i: number; texto: string; abierto: boolean }[]; tabs: { i: number; texto: string; on: boolean; lleva: boolean }[] }>(ABRIBLES).catch(() => ({ plegables: [], tabs: [] }))
      let abiertos = 0
      for (const p of ab.plegables.filter((x) => !x.abierto)) {
        if (abiertos++ >= TOPE_ABRIBLES) break
        if (!(await app.js<boolean>(tocar('plegables', p.i)))) continue
        await quieta(app, 5000)
        await mirar(pantalla, `plegable ${p.i + 1} ${p.texto}`, 0)
        await app.js(tocar('plegables', p.i)); await espera(250)
      }
      const prendida = ab.tabs.find((t) => t.on)
      for (const t of ab.tabs.filter((x) => !x.on && !x.lleva)) {
        if (abiertos++ >= TOPE_ABRIBLES) break
        if (!(await app.js<boolean>(tocar('tabs', t.i)))) continue
        await quieta(app, 6000)
        const mt = await mirar(pantalla, `pestaña ${t.texto}`, 0)
        if (mt && mt.cual !== m.cual) { await irA(app, pantalla); await quieta(app, 5000); break } // la pestaña llevaba a otra pantalla
      }
      if (prendida && ab.tabs.length > 1) { await app.js(tocar('tabs', prendida.i)); await espera(300) }
      await cerrarVentanitas(app)
      await novedades(pantalla)
    }
    // quieta en una pantalla un rato: sin tocar nada, no tiene que cambiar sola. Con --con-internet se espera a que terminen los trabajos.
    await irA(app, 'tidy'); await quieta(app, 6000) // la franja de internet de los nombres oficiales (D189)
    const hasta = Date.now() + (o.conInternet ? o.conInternet * 60_000 : 8_000)
    while (Date.now() < hasta) {
      await espera(2000)
      if (o.conInternet && !(await app.js<number>(`document.querySelectorAll('.tira-parte:not(.tira-cambios), .job.running').length`).catch(() => 0))) { await espera(6000); break }
    }
    await novedades('tidy')
  } finally { await app.cerrar().catch(() => app.matar()) }
  return { vistas, avisos, lecturas }
}

async function main() {
  exigirAppAlDia('recorrido', process.env.PAILA_ARMADA ? [] : ['paila'])
  const medicion = path.join(os.tmpdir(), 'paila-medicion.lock')
  if (fs.existsSync(medicion) && !hay('--igual')) { console.error(`Hay una medición de velocidad en curso (${medicion}): el recorrido espera a que termine.`); process.exit(2) }
  const tamanos = (arg('--tamanos') ?? '1093x574,1600x1000').split(',')
  const trabajo = 'D:\\PAILA-trabajo'
  const raiz = path.resolve(arg('--salida') ?? (fs.existsSync(trabajo) ? path.join(trabajo, 'recorridos') : 'recorridos'))
  const d = new Date(), p2 = (n: number) => String(n).padStart(2, '0')
  const fecha = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}`
  const dir = path.join(raiz, fecha)
  const antes = arg('--contra') ?? recorridoAnterior(raiz, fecha)
  fs.mkdirSync(dir, { recursive: true })
  const datos = arg('--datos') ?? copiaDeLaBase('paila-recorrido')
  const conInternet = hay('--con-internet') ? Number(arg('--con-internet')) || 10 : undefined
  if (!conInternet) frenarInternet(datos)
  const esDato = datosDeLaBase(datos)
  const solo = arg('--solo')?.split(',')
  const t0 = Date.now()
  const rec: Recorrido = { fecha, tamanos, vistas: [], avisos: [], lecturas: [], segundos: 0, conInternet: !!conInternet }
  let puerto = 9601
  for (const tamano of tamanos) {
    const r = await pasada(datos, dir, { tamano, idioma: 'es', fotos: true, solo, esDato, conInternet: tamano === tamanos[0] ? conInternet : undefined }, puerto++)
    rec.vistas.push(...r.vistas); rec.avisos.push(...r.avisos, ...numerosDistintos(r.lecturas)); rec.lecturas.push(...r.lecturas)
  }
  if (!hay('--sin-ingles')) {
    // la misma pantalla en inglés (el tamaño grande, sin capturas): lo que sale igual en los dos idiomas quedó sin traducir
    const tamano = tamanos[tamanos.length - 1]
    const r = await pasada(datos, dir, { tamano, idioma: 'en', fotos: false, solo, esDato }, puerto++)
    rec.vistas.push(...r.vistas)
    const ya = new Set<string>()
    for (const en of r.vistas) {
      const es = rec.vistas.find((v) => v.idioma === 'es' && v.tamano === tamano && v.pantalla === en.pantalla && v.variante.replace(/ .*/, '') === en.variante.replace(/ .*/, '') && (!en.variante || v.variante.split(' ')[1] === en.variante.split(' ')[1] || en.variante.startsWith('pestaña')))
      const s = sinTraducir(es?.programa ?? [], en.programa, esDato)
      for (const t of s.enIngles) if (!ya.has(`en|${t}`)) { ya.add(`en|${t}`); rec.avisos.push({ tipo: 'sin traducir', pantalla: en.pantalla, variante: en.variante, tamano: `${tamano} en inglés`, detalle: `en castellano en la pantalla en inglés: «${t}»` }) }
      for (const t of s.enCastellano) if (!ya.has(`es|${t}`)) { ya.add(`es|${t}`); rec.avisos.push({ tipo: 'sin traducir', pantalla: en.pantalla, variante: en.variante, tamano, detalle: `en inglés en la pantalla en castellano: «${t}»` }) }
    }
  }
  rec.segundos = Math.round((Date.now() - t0) / 1000)
  fs.writeFileSync(path.join(dir, 'recorrido.json'), JSON.stringify(rec, null, 1))
  const informe = armarInforme(dir, rec, antes)
  const porTipo = new Map<string, number>()
  for (const a of rec.avisos) porTipo.set(a.tipo, (porTipo.get(a.tipo) ?? 0) + 1)
  console.log(`\nRecorrido listo en ${Math.round(rec.segundos / 60)} min: ${rec.vistas.length} vistas (${rec.vistas.filter((v) => v.idioma === 'es').length} en castellano y ${rec.vistas.filter((v) => v.idioma !== 'es').length} en inglés), ${rec.avisos.length} avisos (${[...porTipo].map(([t, n]) => `${t}: ${n}`).join(' · ') || 'ninguno'})`)
  console.log(`Informe: ${informe}`)
}

if (esElCorrido(import.meta.filename, 'recorrido.ts')) await main()
