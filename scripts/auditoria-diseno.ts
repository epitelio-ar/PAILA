// Auditoría de diseño (11/12/2026): recorre TODAS las pantallas de PAILA (las de cada pestaña, las herramientas y el pie), saca una captura de cada una y mide lo que hace al diseño, no al uso:
//   - contraste: textos con menos de 4,5 : 1 contra su fondo (3 : 1 si la letra es grande), agrupados por clase y color;
//   - letra: cuántos tamaños distintos hay a la vista y cuánto texto queda por debajo de 12 px;
//   - jerarquía: cuántos botones llenos (principales) se ven a la vez y si hay título;
//   - lo que ya mide scripts/pantallas.ts: botón principal a la vista, textos cortados, controles encimados, lo que se sale de costado.
// Abre la app COMPILADA oculta con una COPIA de la base y en solo mirar (PAILA_SOLO_LECTURA). Antes: `npm run build`.
//   node scripts/run-ts.mjs scripts/auditoria-diseno.ts --datos <carpeta> --salida <carpeta> [--tamano 1093x574] [--idioma en] [--escala 1.25] [--modo sobrio|cabina|historieta] [--antes "<js que corre en la pantalla antes de capturar>"]
import fs from 'node:fs'
import path from 'node:path'
import { abrirApp, type App } from './conducir'
import { copiaDeLaBase } from './captura.mjs'
import { MEDIR, sinTraducir } from './pantallas'
import { ponerModo, type Modo } from './capturas'
import { SECCIONES, HERRAMIENTAS } from '../apps/paila/ui/src/secciones'
import type { PageKey } from '../apps/paila/ui/src/nav'

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))
const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined }

/** Todas las pantallas, en el orden de las pestañas; después las herramientas sueltas y el pie. */
export const TODAS: PageKey[] = [...SECCIONES.flatMap((s) => [...s.partes, ...(s.detalle ?? [])]), ...HERRAMIENTAS, 'history', 'trash', 'settings']

/** Va a una pantalla por su clave, con el pedido que la app atiende para los guiones (`paila:ir-a`, atajos.ts): sirve también para
 * las que no tienen renglón en la barra (Análisis, Traer una lista, Carpetas → Playlists). */
export async function irA(app: App, page: PageKey): Promise<void> {
  await app.js(`(() => { window.dispatchEvent(new CustomEvent('paila:ir-a', { detail: ${JSON.stringify(page)} })); return 0 })()`)
}

/** Lo que se mide del diseño de la pantalla abierta (corre adentro de la ventana). */
export const MEDIR_DISENO = `(() => {
  const main = document.querySelector('main') || document.body
  const H = innerHeight, W = innerWidth
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < H && r.right > 0 && r.left < W && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05 }
  const rgba = (c) => { const m = c.match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const p = m[1].split(/[ ,\\/]+/).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 && !Number.isNaN(p[3]) ? p[3] : 1 } }
  const sobre = (arriba, abajo) => ({ r: arriba.r * arriba.a + abajo.r * (1 - arriba.a), g: arriba.g * arriba.a + abajo.g * (1 - arriba.a), b: arriba.b * arriba.a + abajo.b * (1 - arriba.a), a: 1 })
  const fondoDe = (el) => { const capas = []; for (let p = el; p; p = p.parentElement) { const c = rgba(getComputedStyle(p).backgroundColor); if (c && c.a > 0) { capas.push(c); if (c.a >= 1) break } } let f = { r: 14, g: 16, b: 19, a: 1 }; for (let i = capas.length - 1; i >= 0; i--) f = sobre(capas[i], f); return f }
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b) }
  const opacidad = (el) => { let o = 1; for (let p = el; p; p = p.parentElement) o *= Number(getComputedStyle(p).opacity); return o }
  const hex = (c) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
  const clase = (el) => el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : '')
  const bajos = {}, tamanos = {}
  let chicas = 0, letras = 0
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const t = n.textContent.trim(); const el = n.parentElement
    if (t.length < 2 || !el || !vis(el) || el.closest('.grade, .info, svg')) continue
    const s = getComputedStyle(el), px = parseFloat(s.fontSize)
    tamanos[px] = (tamanos[px] || 0) + t.length
    letras += t.length; if (px < 12) chicas += t.length
    const fondo = fondoDe(el); let color = rgba(s.color); if (!color) continue
    color = sobre({ ...color, a: color.a * opacidad(el) }, fondo)
    const a = lum(color), b = lum(fondo), razon = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    const grande = px >= 18.66 || (px >= 14 && Number(s.fontWeight) >= 700)
    if (razon < (grande ? 3 : 4.5)) { const k = clase(el) + ' ' + hex(color) + ' sobre ' + hex(fondo) + ' ' + px + 'px'; const x = bajos[k] || (bajos[k] = { razon: Math.round(razon * 100) / 100, letras: 0, ej: t.slice(0, 50), apagado: !!el.closest(':disabled, .off, .skipped') }); x.letras += t.length }
  }
  const llenos = [...main.querySelectorAll('button.btn:not(.ghost):not(.small), a.btn:not(.ghost):not(.small)')].filter(vis).map((b) => (b.innerText || '').trim().slice(0, 40) + (b.classList.contains('danger') ? ' [peligro]' : b.classList.contains('aplicar') ? ' [aplicar]' : ''))
  const titulo = [...main.querySelectorAll('h1, h2, .page-title')].find(vis)
  return { tamanos, chicas, letras, bajos, llenos, titulo: titulo ? (titulo.innerText || '').trim().slice(0, 60) : null, palabrasArriba: (main.innerText || '').split(/\\s+/).length, botones: [...main.querySelectorAll('button')].filter(vis).length, infos: [...main.querySelectorAll('.info')].filter(vis).length }
})()`

async function quieta(app: App, maxMs = 15_000) {
  let antes = '', iguales = 0
  for (const t0 = Date.now(); Date.now() - t0 < maxMs;) {
    const r = await app.js<string>(`(document.querySelector('main')?.innerText ?? '').length + ':' + document.querySelectorAll('img').length`).catch(() => '')
    if (r === antes) { if (++iguales >= 3) return } else { iguales = 0; antes = r }
    await espera(250)
  }
}

async function main() {
  const tamano = arg('--tamano') ?? '1093x574', idioma = arg('--idioma'), modo = arg('--modo') as Modo | undefined // sin --modo: el estilo de fábrica (historieta)
  const escala = arg('--escala')
  const salida = path.resolve(arg('--salida') ?? 'auditoria-diseno')
  const datos = arg('--datos') ?? copiaDeLaBase('paila-auditoria')
  const solo = arg('--pantallas')?.split(','), antes = arg('--antes')
  if (idioma) process.env.PAILA_IDIOMA = idioma
  fs.mkdirSync(salida, { recursive: true })
  const app = await abrirApp(datos, { puerto: Number(arg('--puerto') ?? 9491), soloLectura: true, tamano, argumentos: escala ? [`--force-device-scale-factor=${escala}`] : [] })
  const filas: Record<string, unknown>[] = []
  try {
    await espera(3000)
    if (modo) await ponerModo(app, modo)
    await app.js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); 0`)
    for (const page of TODAS.filter((p) => !solo || solo.includes(p))) {
      await irA(app, page)
      await espera(500)
      await quieta(app)
      if (antes) { await app.js(`${antes}; 0`).catch(() => {}); await espera(400) }
      const m = await Promise.race([app.js<Record<string, any>>(MEDIR), espera(20_000).then(() => ({ congelada: true }))]) as Record<string, any>
      const d = await app.js<Record<string, any>>(MEDIR_DISENO).catch((e): Record<string, any> => ({ error: String(e) }))
      const { texto, ...resto } = m
      const fila = { pantalla: page, ...resto, ...d, ...(idioma === 'en' ? { sinTraducir: sinTraducir(texto ?? '') } : {}) }
      filas.push(fila)
      await app.captura(path.join(salida, `${page}.png`)).catch((e) => console.log(`  sin captura de ${page}: ${String(e).slice(0, 200)}`))
      const bajos = Object.keys(d.bajos ?? {}).length
      console.log(`${page}: llenos ${d.llenos?.length ?? '?'} · contraste bajo ${bajos} · letra <12 px ${d.letras ? Math.round(100 * d.chicas / d.letras) : 0} % · cortados ${m.cortados?.length ?? 0} · encimados ${m.encimados?.length ?? 0}${m.costado ? ' · SE SALE DE COSTADO' : ''}${m.principal && !m.principal.aLaVista ? ` · principal ABAJO «${m.principal.texto}»` : ''}`)
    }
    fs.writeFileSync(path.join(salida, 'medidas.json'), JSON.stringify({ tamano, idioma: idioma ?? 'es', modo: modo ?? 'de fábrica', filas }, null, 1))
  } finally { await app.cerrar().catch(() => app.matar()) }
}

if (process.argv[1] && /auditoria-diseno(-[0-9a-f]+|-\d+)?\.m?[jt]s$/.test(process.argv[1])) await main()
