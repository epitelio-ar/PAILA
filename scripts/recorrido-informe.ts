// El informe de `npm run recorrido` (scripts/recorrido.ts): arma `informe.html` con los avisos, los números de cada pantalla y las
// capturas, y dice qué cambió contra el recorrido anterior (avisos nuevos y resueltos, capturas y textos que cambiaron). Las
// cuentas (`comparar`) no abren nada: las prueba tests/recorrido.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import { comparar as compararPng, leerPng } from './png'
import { TIPOS_AVISO, claveAviso, type Aviso, type Lectura } from './recorrido-controles'

export interface Vista {
  pantalla: string; variante: string; tamano: string; idioma: 'es' | 'en'; titulo: string; cual: string
  captura?: string; capturaAbajo?: string; texto: string; ms: number; programa: string[]; desplazable: number
}
export interface Recorrido { fecha: string; tamanos: string[]; vistas: Vista[]; avisos: Aviso[]; lecturas: Lectura[]; segundos: number; conInternet: boolean }

/** La carpeta del recorrido anterior a `fecha` en `raiz` (el más nuevo que tenga su recorrido.json), o null. */
export function recorridoAnterior(raiz: string, fecha: string): string | null {
  if (!fs.existsSync(raiz)) return null
  const otros = fs.readdirSync(raiz).filter((d) => d < fecha && fs.existsSync(path.join(raiz, d, 'recorrido.json'))).sort()
  return otros.length ? path.join(raiz, otros[otros.length - 1]) : null
}

export interface Cambios {
  contra: string
  avisosNuevos: Aviso[]
  avisosResueltos: Aviso[]
  /** medidas que dan otro número que la vez anterior (la música cambia: es un dato, no un aviso) */
  numeros: { cual: string; pantalla: string; antes: number; ahora: number }[]
  vistasNuevas: string[]
  vistasQueFaltan: string[]
}
const claveVista = (v: Vista) => `${v.tamano}${v.idioma === 'en' ? ' en inglés' : ''} · ${v.pantalla}${v.variante ? ` · ${v.variante.replace(/\d[\d.,]*/g, '#')}` : ''}`

/** Qué cambió entre dos recorridos, sin mirar las capturas. */
export function comparar(antes: Recorrido, ahora: Recorrido): Cambios {
  const a = new Map(antes.avisos.map((x) => [claveAviso(x), x])), d = new Map(ahora.avisos.map((x) => [claveAviso(x), x]))
  const la = new Map(antes.lecturas.map((l) => [`${l.cual}|${l.pantalla}|${l.variante}|${l.tamano}`, l]))
  const va = new Set(antes.vistas.map(claveVista)), vd = new Set(ahora.vistas.map(claveVista))
  const numeros: Cambios['numeros'] = []
  const visto = new Set<string>()
  for (const l of ahora.lecturas) {
    const x = la.get(`${l.cual}|${l.pantalla}|${l.variante}|${l.tamano}`), k = `${l.cual}|${l.pantalla}`
    if (x && x.valor !== l.valor && !visto.has(k)) { visto.add(k); numeros.push({ cual: l.cual, pantalla: l.pantalla, antes: x.valor, ahora: l.valor }) }
  }
  return {
    contra: antes.fecha,
    avisosNuevos: [...d].filter(([k]) => !a.has(k)).map(([, x]) => x),
    avisosResueltos: [...a].filter(([k]) => !d.has(k)).map(([, x]) => x),
    numeros,
    vistasNuevas: [...vd].filter((k) => !va.has(k)), vistasQueFaltan: [...va].filter((k) => !vd.has(k)),
  }
}

/** Cuánto cambió cada captura contra la anterior (de 0 a 1), por su ruta. Las que no se pueden comparar no figuran. */
function capturasQueCambiaron(dirAntes: string, dir: string, rec: Recorrido): Map<string, number> {
  const out = new Map<string, number>()
  for (const v of rec.vistas) for (const c of [v.captura, v.capturaAbajo]) {
    if (!c) continue
    const fa = path.join(dirAntes, c), fd = path.join(dir, c)
    if (!fs.existsSync(fa) || !fs.existsSync(fd)) continue
    try {
      const ba = fs.readFileSync(fa), bd = fs.readFileSync(fd)
      const n = ba.equals(bd) ? 0 : compararPng(leerPng(ba), leerPng(bd), 12).cambiado
      if (n > 0.002) out.set(c, n)
    } catch { /* una captura rota no frena el informe */ }
  }
  return out
}
/** Cuántos renglones de texto cambiaron en cada vista contra la anterior (sin contar los números, que cambian con la música). */
function textosQueCambiaron(dirAntes: string, dir: string, rec: Recorrido): Map<string, { mas: string[]; menos: string[] }> {
  const out = new Map<string, { mas: string[]; menos: string[] }>()
  const renglones = (f: string) => new Set(fs.readFileSync(f, 'utf8').split('\n').map((l) => l.trim().replace(/\d[\d.,:]*/g, '#')).filter((l) => l.length > 2))
  for (const v of rec.vistas.filter((x) => x.idioma === 'es')) {
    const fa = path.join(dirAntes, v.texto), fd = path.join(dir, v.texto)
    if (!fs.existsSync(fa) || !fs.existsSync(fd)) continue
    const a = renglones(fa), d = renglones(fd)
    const mas = [...d].filter((l) => !a.has(l)), menos = [...a].filter((l) => !d.has(l))
    if (mas.length || menos.length) out.set(v.texto, { mas, menos })
  }
  return out
}

const h = (s: unknown) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const ESTILO = `body{font:14px/1.45 "Segoe UI",system-ui,sans-serif;margin:24px auto;max-width:1500px;padding:0 20px;background:#16171b;color:#e7e7ea}
h1{font-size:24px;margin:0 0 4px}h2{font-size:18px;margin:34px 0 8px;border-bottom:1px solid #33353d;padding-bottom:4px}h3{font-size:15px;margin:22px 0 6px}
a{color:#ff9a3c}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #2b2d34;padding:4px 8px;text-align:left;vertical-align:top}th{color:#a9abb6;font-weight:600}
.muted{color:#a9abb6}.n{font-variant-numeric:tabular-nums}.nuevo{background:#ff9a3c;color:#16171b;border-radius:4px;padding:0 6px;font-size:12px;font-weight:700}
.tipo{display:inline-block;border-radius:4px;padding:0 6px;background:#2b2d34;white-space:nowrap}.grave{background:#b3261e;color:#fff}
.caps{display:flex;gap:10px;flex-wrap:wrap;align-items:flex-start}.caps figure{margin:0}.caps img{max-width:440px;border:1px solid #33353d;display:block}
.caps figcaption{font-size:12px;color:#a9abb6}.cambio{color:#f5d84a}details{margin:4px 0}summary{cursor:pointer}
.resumen{display:flex;gap:10px;flex-wrap:wrap;margin:12px 0}.resumen div{background:#1f2026;border:1px solid #33353d;border-radius:8px;padding:8px 14px}.resumen b{font-size:22px;display:block}`
const GRAVES = new Set(['cambia sola', 'número distinto', 'no abre', 'error'])
const filaAviso = (a: Aviso, nuevos: Set<string>) => `<tr><td><span class="tipo${GRAVES.has(a.tipo) ? ' grave' : ''}">${h(a.tipo)}</span></td><td><a href="#p-${h(a.pantalla)}">${h(a.pantalla)}</a>${a.variante ? `<br><span class="muted">${h(a.variante)}</span>` : ''}</td><td class="muted">${h(a.tamano)}</td><td>${h(a.detalle)} ${nuevos.has(claveAviso(a)) ? '<span class="nuevo">nuevo</span>' : ''}</td></tr>`

/** Escribe informe.html (y cambios.json si hay con qué comparar). Devuelve la ruta del informe. */
export function armarInforme(dir: string, rec: Recorrido, dirAntes: string | null): string {
  let cambios: Cambios | null = null, capturas = new Map<string, number>(), textos = new Map<string, { mas: string[]; menos: string[] }>()
  if (dirAntes && fs.existsSync(path.join(dirAntes, 'recorrido.json'))) {
    cambios = comparar(JSON.parse(fs.readFileSync(path.join(dirAntes, 'recorrido.json'), 'utf8')) as Recorrido, rec)
    capturas = capturasQueCambiaron(dirAntes, dir, rec); textos = textosQueCambiaron(dirAntes, dir, rec)
    fs.writeFileSync(path.join(dir, 'cambios.json'), JSON.stringify({ ...cambios, capturas: [...capturas], textos: [...textos] }, null, 1))
  }
  const nuevos = new Set((cambios?.avisosNuevos ?? []).map(claveAviso))
  const orden = (a: Aviso) => TIPOS_AVISO.indexOf(a.tipo)
  const avisos = [...rec.avisos].sort((a, b) => orden(a) - orden(b) || a.pantalla.localeCompare(b.pantalla))
  const es = rec.vistas.filter((v) => v.idioma === 'es')
  const pantallas = [...new Set(es.map((v) => v.pantalla))]
  const o: string[] = [`<!doctype html><html lang="es"><meta charset="utf-8"><title>Recorrido de PAILA · ${h(rec.fecha)}</title><style>${ESTILO}</style>`]
  o.push(`<h1>Recorrido de PAILA · ${h(rec.fecha)}</h1><p class="muted">${pantallas.length} pantallas, ${es.length} vistas en ${rec.tamanos.map(h).join(' y ')}, en ${Math.round(rec.segundos / 60)} min. La app armada, oculta y solo para mirar, con una copia de la base. ${rec.conInternet ? 'Con la búsqueda en internet corriendo.' : 'Sin disparar la búsqueda en internet.'}</p>`)
  o.push(`<div class="resumen">${TIPOS_AVISO.map((t) => `<div><b class="n">${rec.avisos.filter((a) => a.tipo === t).length}</b>${h(t)}</div>`).join('')}</div>`)
  if (cambios) {
    o.push(`<h2>Qué cambió contra el recorrido anterior (${h(cambios.contra)})</h2>`)
    o.push(`<p><b>${cambios.avisosNuevos.length}</b> avisos nuevos · <b>${cambios.avisosResueltos.length}</b> que ya no están · <b>${capturas.size}</b> capturas distintas · <b>${textos.size}</b> vistas con otro texto · ${cambios.vistasNuevas.length} vistas nuevas y ${cambios.vistasQueFaltan.length} que ya no están</p>`)
    if (cambios.avisosNuevos.length) o.push(`<h3>Avisos nuevos</h3><table>${cambios.avisosNuevos.map((a) => filaAviso(a, nuevos)).join('')}</table>`)
    if (cambios.avisosResueltos.length) o.push(`<details><summary>Avisos que ya no están (${cambios.avisosResueltos.length})</summary><table>${cambios.avisosResueltos.map((a) => filaAviso(a, new Set())).join('')}</table></details>`)
    if (cambios.numeros.length) o.push(`<details><summary>Números que cambiaron (${cambios.numeros.length}; la música cambia: es un dato)</summary><table>${cambios.numeros.map((n) => `<tr><td>${h(n.cual)}</td><td>${h(n.pantalla)}</td><td class="n">${n.antes.toLocaleString('es-AR')} → ${n.ahora.toLocaleString('es-AR')}</td></tr>`).join('')}</table></details>`)
    if (cambios.vistasNuevas.length || cambios.vistasQueFaltan.length) o.push(`<details><summary>Vistas nuevas y que ya no están</summary><p>Nuevas: ${cambios.vistasNuevas.map(h).join(' · ') || '—'}</p><p>Ya no están: ${cambios.vistasQueFaltan.map(h).join(' · ') || '—'}</p></details>`)
    if (textos.size) o.push(`<details><summary>Textos que cambiaron (${textos.size} vistas)</summary>${[...textos].map(([f, t]) => `<p><b>${h(f)}</b><br>${t.mas.slice(0, 12).map((l) => `<span class="cambio">+ ${h(l.slice(0, 160))}</span>`).join('<br>')}${t.mas.length && t.menos.length ? '<br>' : ''}${t.menos.slice(0, 12).map((l) => `<span class="muted">− ${h(l.slice(0, 160))}</span>`).join('<br>')}</p>`).join('')}</details>`)
  } else o.push('<p class="muted">Es el primer recorrido en esta carpeta: no hay con qué comparar.</p>')
  o.push(`<h2>Avisos (${avisos.length})</h2>${avisos.length ? `<table><tr><th>Qué</th><th>Pantalla</th><th>Tamaño</th><th>Detalle</th></tr>${avisos.map((a) => filaAviso(a, nuevos)).join('')}</table>` : '<p>Ninguno.</p>'}`)
  const medidas = [...new Set(rec.lecturas.map((l) => l.cual))]
  o.push(`<h2>El mismo número en cada pantalla</h2>${medidas.length ? `<table><tr><th>Número</th><th>Tamaño</th><th>Lo que dice cada pantalla</th></tr>${medidas.flatMap((m) => rec.tamanos.map((t) => {
    const ls = rec.lecturas.filter((l) => l.cual === m && l.tamano === t)
    const valores = new Map<number, string[]>()
    for (const l of ls) valores.set(l.valor, [...new Set([...(valores.get(l.valor) ?? []), l.pantalla])])
    return ls.length ? `<tr><td>${h(m)}</td><td class="muted">${h(t)}</td><td class="n">${[...valores].map(([v, ps]) => `<b>${v.toLocaleString('es-AR')}</b> <span class="muted">(${ps.length > 6 ? `${ps.length} pantallas` : ps.map(h).join(', ')})</span>`).join(' · ')}${valores.size > 1 ? ' <span class="tipo grave">no coinciden</span>' : ''}</td></tr>` : ''
  })).join('')}</table>` : '<p class="muted">Ninguna pantalla mostró los números que se comparan.</p>'}`)
  o.push('<h2>Pantallas</h2>')
  for (const p of pantallas) {
    const vs = es.filter((v) => v.pantalla === p), suyos = avisos.filter((a) => a.pantalla === p)
    o.push(`<h3 id="p-${h(p)}">${h(p)} <span class="muted">· ${h(vs[0]?.titulo.slice(0, 70) ?? '')}</span></h3>`)
    if (suyos.length) o.push(`<table>${suyos.map((a) => filaAviso(a, nuevos)).join('')}</table>`)
    const fig = (v: Vista, c: string | undefined, que: string) => (c ? `<figure><a href="${h(c)}"><img loading="lazy" src="${h(c)}" alt=""></a><figcaption>${h(v.tamano)}${que ? ` · ${h(que)}` : ''}${capturas.has(c) ? ` · <span class="cambio">cambió ${(capturas.get(c)! * 100).toFixed(1)} %</span>` : ''} · <a href="${h(v.texto)}">texto</a></figcaption></figure>` : '')
    o.push(`<div class="caps">${vs.filter((v) => !v.variante).map((v) => fig(v, v.captura, '') + fig(v, v.capturaAbajo, 'abajo')).join('')}</div>`)
    const variantes = vs.filter((v) => v.variante)
    if (variantes.length) o.push(`<details><summary>Secciones plegables y pestañas (${variantes.length} vistas)</summary><div class="caps">${variantes.map((v) => fig(v, v.captura, v.variante)).join('')}</div></details>`)
  }
  const f = path.join(dir, 'informe.html')
  fs.writeFileSync(f, o.join('\n'))
  return f
}
