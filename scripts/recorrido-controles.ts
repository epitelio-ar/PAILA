// Los controles automáticos de `npm run recorrido` (scripts/recorrido.ts): lo que se mira adentro de la ventana en cada pantalla
// (qué tiene forma de botón y no hace nada, los textos del programa, qué pantalla está abierta) y las cuentas que se hacen
// afuera con eso: textos sin traducir, el mismo número distinto en dos pantallas y la pantalla que cambia sola. Lo de afuera
// son funciones sin ventana: las prueba tests/recorrido.test.ts.
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

/** Un aviso del recorrido. `clave` lo identifica entre corridas (sin números, que cambian con la música de cada día). */
export interface Aviso { tipo: TipoAviso; pantalla: string; variante: string; tamano: string; detalle: string }
export const TIPOS_AVISO = ['cambia sola', 'número distinto', 'botón que no hace nada', 'se sale o se corta', 'sin traducir', 'error', 'trabajo corriendo', 'no abre'] as const
export type TipoAviso = (typeof TIPOS_AVISO)[number]
export const claveAviso = (a: Aviso) => [a.tipo, a.pantalla, a.variante, a.tamano, a.detalle.replace(/\d[\d.,]*/g, '#')].join(' | ')

/**
 * El vigía de "la pantalla que cambia sola" (corre adentro de la ventana, una vez por apertura): anota cada vez que cambia la
 * pantalla abierta (la solapa de arriba y la parte o el renglón del costado marcados). El recorrido avisa antes de navegar él
 * (`__rec.pedido`); un cambio sin pedido en los segundos anteriores es de la app sola (11/12: al terminar «Buscando nombres
 * oficiales» saltó de Completar desde internet a Arreglar nombres y tags).
 */
export const VIGIA = `(() => {
  if (window.__rec) return 0
  const cual = () => (document.querySelector('.solapa.on')?.dataset.solapa ?? '-') + '/' + (document.querySelector('.columna .parte.on')?.dataset.parte ?? document.querySelector('.side .on')?.dataset.page ?? '-')
  const r = window.__rec = { cambios: [], pedido: 0, ahora: cual(), cual }
  setInterval(() => { const a = cual(); if (a !== r.ahora) { r.cambios.push({ de: r.ahora, a, at: Date.now(), pedido: Date.now() - r.pedido < 5000 }); r.ahora = a } }, 150)
  return 0
})()`

export interface Cambio { de: string; a: string; at: number; pedido: boolean }
/** Los cambios de pantalla que nadie pidió. */
export const cambiosSolos = (cambios: Cambio[]) => cambios.filter((c) => !c.pedido)

export interface Mirada {
  /** qué pantalla está abierta, según el vigía */
  cual: string
  titulo: string
  /** lo que tiene manito o forma de botón y ningún manejador que lo atienda */
  muertos: string[]
  /** los textos del programa (botones, títulos, rótulos, ayudas), sin los de las filas de temas */
  programa: string[]
  /** los trabajos que corren (el cartelito de arriba) */
  trabajos: string[]
  texto: string
  /** cuánto se puede bajar en la pantalla */
  desplazable: number
}

/**
 * Lo que se mira en la pantalla abierta (corre adentro de la ventana). "No hace nada" se decide sin tocar: un elemento con manito
 * (cursor: pointer) o forma de botón sirve si él o algo que lo contiene tiene un manejador de React (clic, tecla, cambio) o es un
 * control de por sí (enlace, campo, rótulo de un campo, resumen de un desplegable). No ve un manejador que existe y no hace nada.
 */
export const MIRAR = `(() => {
  const main = document.querySelector('main') || document.body
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0' }
  const txt = (el) => (el.innerText || el.getAttribute('aria-label') || el.title || '').trim().replace(/\\s+/g, ' ').slice(0, 90)
  const props = (el) => { const k = Object.keys(el).find((x) => x.startsWith('__reactProps$')); return k ? el[k] : null }
  const MANEJA = ['onClick', 'onMouseDown', 'onMouseUp', 'onPointerDown', 'onPointerUp', 'onDoubleClick', 'onChange', 'onInput', 'onToggle', 'onContextMenu', 'onDragStart', 'onSubmit']
  const hace = (el) => {
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const pr = props(p)
      if (pr && MANEJA.some((m) => typeof pr[m] === 'function')) return true
      if (p.matches('a[href], input, select, textarea, summary, label, [draggable=true], [contenteditable=true]')) return true
      if (p.tagName === 'BUTTON' && (p.type === 'submit' || p.type === 'reset') && p.closest('form')) return true
    }
    return false
  }
  const formaDeBoton = (el) => el.matches('button, [role=button], [role=tab], .btn, .link, .clickable, .tab')
  const muertos = []
  for (const el of document.body.querySelectorAll('*')) {
    if (muertos.length >= 15) break
    if (el.closest('[aria-hidden=true]') || el.disabled || el.getAttribute('aria-disabled') === 'true' || el.closest('[disabled], fieldset[disabled]')) continue
    const manito = getComputedStyle(el).cursor === 'pointer' && (!el.parentElement || getComputedStyle(el.parentElement).cursor !== 'pointer')
    if (!(manito || formaDeBoton(el)) || !vis(el) || hace(el)) continue
    const nom = (e) => e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\\s+/)[0] : '')
    muertos.push(nom(el) + ' «' + txt(el) + '»' + (txt(el) ? '' : ' (adentro de ' + nom(el.parentElement) + ')'))
  }
  // los textos que escribe el programa: lo que no está adentro de una fila de temas o de una lista de datos
  const programa = new Set()
  const deDatos = (el) => !!el.closest('.tbody, .tr, [data-id], .job-now, .job-tema, .np-title, .np-artist, .palette')
  for (const el of document.body.querySelectorAll('button, [role=tab], h1, h2, h3, h4, label, th, .th, legend, summary, .tab, .solapa, .side-label, .side-rotulo, .parte-nombre, p, .small, .muted, .hint')) {
    if (!vis(el) || deDatos(el)) continue
    // el texto propio y el de sus hijos sin datos (un <b> con un nombre de tema adentro de una frase no cuenta aparte)
    const t = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').replace(/\\s+/g, ' ').trim()
    if (t.length > 3) programa.add(t.slice(0, 200))
  }
  for (const el of document.body.querySelectorAll('[title], [placeholder], [aria-label]')) {
    if (!vis(el) || deDatos(el)) continue
    for (const a of ['title', 'placeholder', 'aria-label']) { const t = (el.getAttribute(a) || '').trim(); if (t.length > 3 && !el.classList.contains('ellipsis')) programa.add(t.slice(0, 200)) }
  }
  const trabajos = [...document.querySelectorAll('.tira-parte:not(.tira-cambios) > .tira-boton')].map((e) => (e.title || e.innerText).trim().slice(0, 80))
  return { cual: window.__rec ? window.__rec.cual() : '', titulo: txt(main.querySelector('h1, h2') || main), muertos, programa: [...programa], trabajos, texto: main.innerText.slice(0, 40000), desplazable: Math.round(main.scrollHeight - main.clientHeight) }
})()`

/** Lo que se puede abrir en la pantalla sin cambiar nada: secciones plegadas y pestañas de adentro. Devuelve sus rótulos, en orden. */
export const ABRIBLES = `(() => {
  const main = document.querySelector('main') || document.body
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
  const txt = (el) => (el.innerText || el.getAttribute('aria-label') || el.title || '').trim().replace(/\\s+/g, ' ').slice(0, 50)
  const plegables = [...main.querySelectorAll('[aria-expanded], details > summary')].filter(vis)
  const tabs = [...main.querySelectorAll('.tabs .tab')].filter(vis)
  window.__recAbribles = { plegables, tabs }
  return {
    plegables: plegables.map((e, i) => ({ i, texto: txt(e), abierto: e.tagName === 'SUMMARY' ? e.parentElement.open : e.getAttribute('aria-expanded') === 'true' })),
    tabs: tabs.map((e, i) => ({ i, texto: txt(e), on: e.classList.contains('on'), lleva: /→\\s*$/.test(txt(e)) })),
  }
})()`
/** Toca el plegable o la pestaña número `i` de la última lista de ABRIBLES (si sigue en la pantalla). */
export const tocar = (cual: 'plegables' | 'tabs', i: number) => `(() => { const e = window.__recAbribles?.${cual}[${i}]; if (!e || !e.isConnected) return false; window.__rec && (window.__rec.pedido = Date.now()); e.scrollIntoView({ block: 'center' }); e.click(); return true })()`

// ── Textos sin traducir ──────────────────────────────────────────────────────────────────────────────────────────────────────
const CASTELLANO = /\b(que|los|las|del|una|para|con|por|tus|temas?|carpetas?|todavía|también|después|ningún|ninguna|cambios|buscar|abrir|elegir|tenés|podés|está|están|música|calidad|papelera|nada|todo|desde|hasta|cuando|falta|faltan)\b|[áéíóúñ¿¡]/i
const INGLES = /\b(the|your|you|with|from|this|that|these|those|are|not|files?|tracks?|folders?|every|when|what|which|there|nothing|before|after|without|click|choose)\b/i
/** Nombres propios, marcas y formatos: están igual en los dos idiomas a propósito. */
const NO_SE_TRADUCE = /^(PAILA|NAPIA|BPM|MP3|FLAC|WAV|AAC|OK|DJ|ZIP y RAR|Rekordbox|Serato|Traktor|VirtualDJ|Engine DJ|MusicBrainz|Deezer|Discogs|AcoustID|Last\.fm|Soulseek|sockseek|Beat This!|ReplayGain)$/i

/**
 * Los textos del programa que quedaron en el otro idioma. Con las dos pasadas (la misma pantalla en castellano y en inglés) la
 * señal fuerte es un texto que sale IGUAL en las dos y tiene palabras de un idioma solo; con una sola pasada, las palabras.
 * `datos`: textos que salen de la música (nombres de carpetas, de temas) y no del programa.
 */
export function sinTraducir(es: string[], en: string[], datos: (t: string) => boolean = () => false): { enIngles: string[]; enCastellano: string[] } {
  const limpio = (l: string[]) => [...new Set(l.map((t) => t.trim()).filter((t) => t.length > 3 && !NO_SE_TRADUCE.test(t) && !datos(t)))]
  const E = limpio(es), N = limpio(en), enEs = new Set(E), enEn = new Set(N)
  return {
    // en la pantalla en inglés: castellano (y más si también está igual en la de castellano)
    enIngles: N.filter((t) => CASTELLANO.test(t) && !INGLES.test(t) && (enEs.has(t) || !E.length)),
    // en la pantalla en castellano: inglés que está igual en la de inglés
    enCastellano: E.filter((t) => INGLES.test(t) && !CASTELLANO.test(t) && enEn.has(t)),
  }
}

// ── El mismo número en dos pantallas ─────────────────────────────────────────────────────────────────────────────────────────
/** Un número de la música que se muestra en más de una pantalla: de qué pantalla se lee, con qué texto, y cómo se llama. */
export interface Medida { cual: string; pantalla: string; variante?: string; de: RegExp }
const N = String.raw`(\d{1,3}(?:[.,]\d{3})*|\d+)`
/** Dónde dice cada pantalla el total de temas, el tamaño de la música y lo que hay para aplicar. Las pantallas que no lo dicen no cuentan. */
export const MEDIDAS: Medida[] = [
  { cual: 'total de temas', pantalla: 'home', de: new RegExp(String.raw`(?:cómo está tu música|la calidad de tu música)\s*·\s*${N} temas`, 'i') },
  { cual: 'total de temas', pantalla: 'library', de: new RegExp(String.raw`${N} temas\s*·\s*[\d.,]+\s*[GM]B`, 'i') },
  { cual: 'total de temas', pantalla: 'stats', de: new RegExp(String.raw`carpeta de música:\s*${N} temas`, 'i') },
  { cual: 'tamaño de la música (GB)', pantalla: 'library', de: /temas\s*·\s*(\d[\d.,]*)\s*GB/i },
  { cual: 'tamaño de la música (GB)', pantalla: 'stats', de: /temas,\s*(\d[\d.,]*)\s*GB/i },
  { cual: 'para aplicar', pantalla: '*', de: new RegExp(String.raw`Para aplicar:?\s*${N}`, 'i') },
]
export const aNumero = (s: string) => Number(s.replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.'))

export interface Lectura { cual: string; pantalla: string; variante: string; tamano: string; valor: number; texto: string }
/** Lo que una pantalla dice de cada medida. `arriba`: el texto de la barra de arriba (igual en todas: se lee con pantalla '*'). */
export function leerMedidas(pantalla: string, variante: string, tamano: string, texto: string, arriba = '', medidas = MEDIDAS): Lectura[] {
  const out: Lectura[] = []
  for (const m of medidas) {
    if (m.pantalla !== '*' && m.pantalla !== pantalla) continue
    if (m.variante != null && m.variante !== variante) continue
    const r = m.de.exec(m.pantalla === '*' ? arriba : texto)
    if (r) out.push({ cual: m.cual, pantalla, variante, tamano, valor: aNumero(r[1]), texto: r[0].replace(/\s+/g, ' ') })
  }
  return out
}
/** Las medidas que no dan lo mismo en todas las pantallas de una pasada (un tamaño), como avisos. */
export function numerosDistintos(lecturas: Lectura[]): Aviso[] {
  const out: Aviso[] = []
  const grupos = new Map<string, Lectura[]>()
  for (const l of lecturas) { const k = `${l.cual} | ${l.tamano}`; grupos.set(k, [...(grupos.get(k) ?? []), l]) }
  for (const [, ls] of grupos) {
    const porValor = new Map<number, Lectura[]>()
    for (const l of ls) porValor.set(l.valor, [...(porValor.get(l.valor) ?? []), l])
    if (porValor.size < 2) continue
    const partes = [...porValor].sort((a, b) => b[1].length - a[1].length).map(([v, x]) => `${v.toLocaleString('es-AR')} en ${[...new Set(x.map((l) => l.pantalla))].join(', ')}`)
    out.push({ tipo: 'número distinto', pantalla: ls[0].pantalla, variante: '', tamano: ls[0].tamano, detalle: `${ls[0].cual}: ${partes.join(' · ')}` })
  }
  return out
}

// ── Lo demás ───────────────────────────────────────────────────────────────────────────────────────────
/** En la copia de la base: PAILA ya buscó en internet hoy (así entrar a Ordenar no dispara la búsqueda sola). */
export function frenarInternet(datos: string) {
  const db = new DatabaseSync(path.join(datos, 'paila.db'))
  try { db.prepare("INSERT INTO settings (key, value) VALUES ('ordenar.internet.at', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").run(String(Date.now())) } finally { db.close() }
}

/** Un texto cortado cuenta si lo escribió el programa (un botón, un rótulo): el nombre de un tema o de un artista se corta a propósito. */
export const esDelPrograma = (cortado: string, programa: string[]) => { const c = cortado.replace(/[ⓘⒾ]/g, '').trim().toLowerCase().slice(0, 14); return c.length > 1 && programa.some((p) => p.toLowerCase().startsWith(c)) }

/** Los trozos de un texto de pantalla: «Artista – Tema · Carpeta/Disco/archivo.mp3» son cinco. */
const trozos = (t: string) => t.trim().replace(/^[—–·-]\s*|\s*[—–·-]$/g, '').split(/\s[·–—|]\s|\s-\s|[\\/\n]/).map((x) => x.trim().toLowerCase().replace(/\.(mp3|flac|wav|m4a|aiff?|ogg|opus|wma|zip|rar)$/, '').replace(/…$/, '')).filter((x) => x.length >= 3)
const DE_LA_BASE: [string, string[]][] = [
  ['files', ['artist', 'album_artist', 'title', 'album', 'genre', 'rel_path']], ['playlists', ['name']], ['wanted', ['artist', 'title', 'album']],
  ['requests', ['name']], ['request_items', ['artist', 'title', 'album']], ['list_imports', ['label']], ['volumes', ['label']],
  ['roots', ['rel_path']], ['artist_dict', ['from_name', 'to_name']], ['archive_entries', ['name', 'artist', 'title', 'album']],
]
/**
 * Dice si un texto de pantalla sale de la música (un tema, un artista, un disco, una carpeta, una playlist) y no del programa:
 * alguno de sus trozos está en la copia de la base, entero o cortado por la pantalla (desde 16 letras). Sin esto, «Los Piojos ·
 * 1999» en la pantalla en inglés contaba como texto sin traducir.
 */
export function datosDeLaBase(datos: string): (t: string) => boolean {
  const enteros = new Set<string>(), comienzos = new Set<string>()
  const db = new DatabaseSync(path.join(datos, 'paila.db'), { readOnly: true })
  try {
    for (const [tabla, columnas] of DE_LA_BASE) for (const col of columnas) {
      // una base vieja puede no tener la tabla o la columna: se saltea
      try { for (const r of db.prepare(`SELECT DISTINCT ${col} AS v FROM ${tabla} WHERE ${col} IS NOT NULL`).iterate()) for (const x of [String((r as { v: unknown }).v).trim().toLowerCase(), ...trozos(String((r as { v: unknown }).v))]) { enteros.add(x); for (let n = 16; n <= Math.min(x.length, 60); n++) comienzos.add(x.slice(0, n)) } } catch { /* no está */ }
    }
  } finally { db.close() }
  // una ayuda con varios renglones cortos y sin punto final es una lista de nombres (los temas que faltan de un disco)
  const lista = (t: string) => { const l = t.split('\n').map((x) => x.trim()).filter(Boolean); return l.length >= 2 && l.every((x) => x.length < 70 && !/[.:;]$/.test(x)) }
  // «título artista» pegados en un renglón: el trozo empieza con algo entero de la base (desde 16 letras)
  const empieza = (x: string) => { for (let n = 16; n < x.length; n++) if (enteros.has(x.slice(0, n).trimEnd())) return true; return false }
  return (t) => { const e = t.trim().toLowerCase(); return enteros.has(e) || lista(t) || /^[a-z]:\\/i.test(t.trim()) || trozos(t).some((x) => enteros.has(x) || (x.length >= 16 && (comienzos.has(x) || empieza(x)))) }
}
