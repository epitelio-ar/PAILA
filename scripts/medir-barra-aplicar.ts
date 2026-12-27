// La tira de cambios (apps/paila/ui/src/TiraCambios.tsx), medida en la app de verdad: la barra de arriba siempre del mismo alto y lo que
// dice la tira entero, diga lo que diga y tenga el ancho que tenga. Y si un aviso se ve sin mover el mouse.
// Lo usa scripts/probar-doble-clic-app.ts, con su música inventada.
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { App } from './conducir'

/** Una ventana oculta dibuja un cuadro por segundo: el ancho nuevo recién se puede medir después de esto. */
const CUADRO = 1500
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Lo que dice eso, ¿se ve? Entero adentro de la ventana y sin nada encima (en sus dos puntas y en el medio). */
export const seVe = (app: App, dice: RegExp, donde: string) => app.js<{ dice: string; ve: boolean } | null>(`(() => {
  const el = [...document.querySelectorAll('${donde} *')].filter((e) => ${dice}.test(e.textContent) && ![...e.children].some((h) => ${dice}.test(h.textContent)))[0]
  if (!el) return null
  const q = document.createRange(); q.selectNodeContents(el); const r = q.getBoundingClientRect()
  const toca = (x, y) => { const t = document.elementFromPoint(x, y); return !!t && (el.contains(t) || t.contains(el)) }
  return { dice: el.innerText.slice(0, 120), ve: r.height > 0 && toca(r.left + 2, r.top + 3) && toca(r.left + r.width / 2, r.top + r.height / 2) && toca(r.left + 2, r.bottom - 3) }
})()`)
/** Espera a que se vea (hasta 10 s) y dice cuánto tardó. No mueve el mouse. */
export async function esperaVer(app: App, dice: RegExp, donde: string) {
  const t0 = Date.now()
  let v = await seVe(app, dice, donde)
  while (!v?.ve && Date.now() - t0 < 10_000) { await espera(100); v = await seVe(app, dice, donde) }
  return { ...v, ms: Date.now() - t0 }
}

/** Lo que muestra la tira de cambios: el alto de la barra de arriba, lo que se lee, si avisa de una falla, y lo que quedó mal (cortado, tapado o fuera). */
export const medirBarra = (app: App) => app.js<{ alto: number; ancho: number; lee: string; falla: boolean; numeros: string[]; mal: string[] }>(`(() => {
  const l = document.querySelector('.tira-cambios > .tira-boton'), top = document.querySelector('.top'); if (!l) return { alto: top.offsetHeight, ancho: 0, lee: '', falla: false, numeros: [], mal: ['no está'] }
  const mal = [], r = l.getBoundingClientRect(), c = top.getBoundingClientRect(), y = r.top + r.height / 2, que = l.querySelector('.tira-que'), lee = que.innerText.trim()
  if (r.left < c.left || r.right > c.right + 1 || r.top < c.top || r.bottom > c.bottom + 1) mal.push('se sale')
  if (que.scrollWidth > que.clientWidth + 1) mal.push('cortado: ' + lee)
  if (![r.left + 14, (r.left + r.right) / 2, r.right - 14].every((x) => l.contains(document.elementFromPoint(x, y)))) mal.push('tapado')
  for (const e of document.querySelectorAll('.solapa')) if (e.getBoundingClientRect().right > r.left) mal.push('encima de ' + e.innerText)
  return { alto: top.offsetHeight, ancho: l.offsetWidth, lee, falla: l.classList.contains('aviso'), numeros: lee.match(/\\d[\\d.,]*/g) ?? [], mal } })()`)

/** Deja en la lista `van` cambios para aplicar, `no` que fallaron la vez anterior y `sueltos` archivos sin tildar, escritos en la base inventada. */
export async function proponer(app: App, datos: string, van: number, no = 0, sueltos = 0) {
  const db = new DatabaseSync(path.join(datos, 'paila.db')); db.exec('PRAGMA busy_timeout = 8000; BEGIN IMMEDIATE; DELETE FROM pending_changes; DELETE FROM pending_meta; DELETE FROM propuestas_rutas')
  const ids = (db.prepare('SELECT id FROM files LIMIT 40').all() as { id: number }[]).map((x) => x.id)
  const uno = db.prepare("INSERT INTO pending_changes (file_id, field, before, after, created_at) VALUES (?, ?, 'a', 'b', ?)"), mal = db.prepare("INSERT INTO pending_meta (file_id, field, error, error_at) VALUES (?, ?, 'El archivo ya no está', ?)"), hoy = new Date().toISOString()
  for (let k = 0; k < van + no; k++) { const f = ids[k % ids.length], campo = `prueba${Math.floor(k / ids.length)}`; uno.run(f, campo, hoy); if (k >= van) mal.run(f, campo, hoy) }
  const suelto = db.prepare(`INSERT INTO propuestas_rutas (tipo, root_id, rel, dato, size, mtime, creada) SELECT 'limpieza', id, ?, '{"origen":"organizar","que":"video","sinTildar":true}', 1, 1, ? FROM roots LIMIT 1`)
  for (let k = 0; k < sueltos; k++) suelto.run(`suelto ${k}.avi`, hoy)
  db.exec('INSERT INTO elegido_a_mano (cambio, valor, at) SELECT id, after, created_at FROM pending_changes; COMMIT'); db.close() // sin eso cuentan como de Ordenar
  await app.js("window.dispatchEvent(new Event('paila:papelera')); 0"); await espera(van + no > 5000 ? 3000 : CUADRO)
}

/** La barra de arriba mide lo mismo con y sin la ficha y con cualquier cuenta, y lo que dice la tira se lee entero. */
export async function laBarra(app: App, datos: string, o: { ver: (que: string, ok: boolean, dato?: unknown) => void; idioma: string; foto: (n: string) => Promise<void>; abrirFicha: () => Promise<void>; cerrarFicha: () => Promise<void> }) {
  const { ver, idioma, foto } = o, cifra = (k: number) => k.toLocaleString(idioma === 'es' ? 'es-AR' : 'en-US'), altos = new Set<number>()
  for (const ficha of [false, true]) {
    await proponer(app, datos, 0); await o.cerrarFicha(); await espera(CUADRO)
    if (ficha) { await o.abrirFicha(); await espera(CUADRO) }
    const con = ficha ? 'con la ficha' : 'sin la ficha', u = await medirBarra(app); altos.add(u.alto)
    ver(`barra ${con}, lo último que se hizo: Deshacer a mano`, !u.mal.length && /Deshacer|Undo/.test(u.lee), u); if (ficha) await foto('barra-lo-ultimo')
    for (const no of [false, true]) for (const k of [5, 1234, 12345]) {
      await proponer(app, datos, k, no ? k : 0, no ? 1234 : 0)
      const m = await medirBarra(app); altos.add(m.alto)
      ver(`barra ${con}, ${k}${no ? ` y ${k} que fallaron, con 1234 sueltos` : ''}: se lee entera`, !m.mal.length && m.numeros[0] === cifra(k) && m.falla === no && /(para aplicar|to apply)$/.test(m.lee), m)
      if (ficha) await foto(`barra-${k}${no ? '-fallas' : ''}`)
    }
    await proponer(app, datos, 0, 1234, 1234); const s = await medirBarra(app); altos.add(s.alto)
    ver(`barra ${con}, solo 1234 que fallaron y 1234 sueltos: avisa cuántos`, !s.mal.length && s.numeros[0] === cifra(1234) && s.falla, s)
  }
  ver('la barra midió siempre lo mismo', altos.size === 1, [...altos])
  await proponer(app, datos, 0); await o.cerrarFicha(); await espera(CUADRO)
}
