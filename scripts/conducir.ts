// Maneja la app COMPILADA desde afuera, como si alguien apretara los botones: la abre con otra carpeta de datos
// (PAILA_USER_DATA) y el puerto de depuración de Chromium, y por ese puerto aprieta botones, lee la pantalla y saca capturas.
// Lo usan las pruebas de corte real (scripts/corte.ts app|abrir|historial) y de Vaciar papelera (scripts/vaciar.ts).
// `matar()` hace taskkill /F sobre ESE proceso y sus hijos (nunca sobre otros Electron abiertos).
import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { rutaApp, rutaElectron } from './app-ruta.mjs'
import { matarArbol } from './matar.mjs'

/** En Mac, un Llavero de mentira: con el de verdad, cada app que abre un guion pide permiso con un cartel a quien está usando la compu. */
const SIN_LLAVERO = process.platform === 'darwin' ? ['--use-mock-keychain'] : []
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))

export interface App {
  pid: number
  /** Evalúa JavaScript en la ventana (con await) y devuelve el resultado. `ms`: cuánto se espera como mucho (60 s de fábrica). */
  js<T = unknown>(expr: string, ms?: number): Promise<T>
  /** Aprieta el botón (o enlace) cuyo texto es `texto` (o empieza así). Falla si no está. */
  clic(texto: string, opciones?: { dentroDe?: string }): Promise<void>
  /** Escribe en un campo (como si se tipeara: React se entera). */
  escribir(selector: string, texto: string): Promise<void>
  /** Espera a que aparezca un texto en la pantalla. */
  esperarTexto(texto: string | RegExp, ms?: number): Promise<void>
  /** El texto visible de la pantalla. */
  texto(): Promise<string>
  captura(archivo: string): Promise<void>
  /** Aprieta una tecla de verdad (como el teclado: llega a lo que tiene el foco), con Ctrl, Mayús, Alt o Cmd (Mac) si se piden. */
  tecla(key: string, mods?: { ctrl?: boolean; shift?: boolean; alt?: boolean; cmd?: boolean }): Promise<void>
  /** El mouse de verdad (llega a lo que esté ahí en ese momento). `veces`: 2 es un doble clic, con `pausa` ms entre los dos toques; 0, solo pasar por ahí. `ctrl`: en Mac, Cmd (ahí Ctrl + clic es el botón derecho). */
  mouse(x: number, y: number, o?: { veces?: number; pausa?: number; derecho?: boolean; ctrl?: boolean; shift?: boolean }): Promise<void>
  /** Cierra como el usuario (cierra la ventana) y espera a que termine el proceso. */
  cerrar(): Promise<void>
  /** Corte: mata el proceso y sus hijos sin dejarlo hacer nada más. */
  matar(): void
  terminado: Promise<number | null>
  /** Lo que la ventana escribió en la consola, sus errores y si se recargó (para entender una falla). */
  consola: string[]
}

/** Un puerto que nadie está usando: con uno fijo, dos sesiones a la vez terminarían manejando la ventana de la otra. */
export const puertoLibre = () => new Promise<number>((res, rej) => {
  const s = net.createServer()
  s.once('error', rej)
  s.listen(0, '127.0.0.1', () => { const { port } = s.address() as net.AddressInfo; s.close(() => res(port)) })
})

/**
 * `napia`: abre NAPIA (el mismo motor con --napia) en vez de PAILA. `soloLectura`: PAILA_SOLO_LECTURA, para una copia de la base que
 * apunta a la Música de verdad (ningún Aplicar o Deshacer toca archivos). `tamano`: "1600x1000". `argumentos`: de más (NAPIA: una lista).
 * `env`: variables de más. Si la ventana no llega a aparecer, el proceso se mata antes de fallar: nunca queda abierto.
 * `alNacer`: recibe cómo matarla apenas arranca el proceso, antes de que haya ventana (para un Ctrl+C mientras abre).
 */
export async function abrirApp(datos: string, opciones: { puerto?: number; log?: string; napia?: boolean; soloLectura?: boolean; tamano?: string; argumentos?: string[]; env?: Record<string, string>; alNacer?: (matar: () => void) => void } = {}): Promise<App> {
  // se comprueba antes de abrir nada: con una ruta mala Electron muestra una ventana de error
  // PAILA_ARMADA: el programa ya empaquetado (PAILA.exe, o PAILA.app/Contents/MacOS/PAILA) en vez de la copia compilada
  const armada = process.env.PAILA_ARMADA, [ELECTRON, APP] = armada ? [armada, []] : [rutaElectron(), [rutaApp()]]
  const puerto = opciones.puerto ?? 9339
  const salida = opciones.log ? fs.openSync(opciones.log, 'a') : 'ignore'
  const desde = Date.now(), hijo: ChildProcess = spawn(ELECTRON, [`--remote-debugging-port=${puerto}`, '--mute-audio', ...SIN_LLAVERO, ...APP, ...(opciones.napia ? ['--napia'] : []), ...(opciones.argumentos ?? [])], {
    env: {
      ...process.env, PAILA_USER_DATA: datos, PAILA_OCULTA: '1', ELECTRON_RENDERER_URL: '',
      ...(opciones.napia ? { NAPIA_USER_DATA: datos, NAPIA_OCULTA: '1' } : {}), ...(opciones.soloLectura ? { PAILA_SOLO_LECTURA: '1' } : {}), ...(opciones.tamano ? { PAILA_SNAPSHOT_SIZE: opciones.tamano } : {}), ...opciones.env,
    },
    stdio: ['ignore', salida, salida],
  })
  opciones.alNacer?.(() => matarArbol(hijo, desde))
  return conectarOMatar(hijo, puerto, desde)
}

/** Espera la ventana del proceso recién abierto y se conecta (`desde`: cuándo se lo abrió); si no aparece en `ventanaMs`, lo mata y falla. */
export async function conectarOMatar(hijo: ChildProcess, puerto: number, desde: number, ventanaMs = 60_000): Promise<App> {
  try { return await conectar(hijo, puerto, desde, ventanaMs) } catch (e) { matarArbol(hijo, desde); throw e }
}

/** Espera la ventana de la app recién abierta y se conecta a ella por el puerto de depuración. */
async function conectar(hijo: ChildProcess, puerto: number, desde: number, ventanaMs: number): Promise<App> {
  const terminado = new Promise<number | null>((r) => hijo.on('exit', (c) => r(c)))
  let vivo = true
  void terminado.then(() => { vivo = false })
  // la ventana aparece en la lista del puerto de depuración cuando cargó la interfaz
  let ws: WebSocket | null = null
  for (const t0 = Date.now(); !ws && Date.now() - t0 < ventanaMs;) {
    if (!vivo) throw new Error('La app se cerró al abrir')
    try {
      const pages = await (await fetch(`http://127.0.0.1:${puerto}/json/list`)).json() as { type: string; url: string; webSocketDebuggerUrl: string }[]
      const p = pages.find((x) => x.type === 'page' && /index\.html/.test(x.url))
      if (p) {
        const s = new WebSocket(p.webSocketDebuggerUrl)
        await new Promise((res, rej) => { s.onopen = res; s.onerror = rej })
        ws = s
      }
    } catch { /* todavía no */ }
    if (!ws) await espera(200)
  }
  if (!ws) throw new Error('No apareció la ventana de PAILA')
  let id = 0
  const pend = new Map<number, (m: { result?: unknown; error?: { message: string } }) => void>()
  const consola: string[] = []
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data))
    if (m.method === 'Runtime.consoleAPICalled') consola.push(`${m.params.type}: ${m.params.args.map((a: { value?: unknown; description?: string }) => a.value ?? a.description).join(' ')}`.slice(0, 500))
    else if (m.method === 'Runtime.exceptionThrown') consola.push(`ERROR: ${m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text}`.slice(0, 800))
    else if (m.method === 'Page.frameNavigated' && !m.params.frame.parentId) consola.push(`(la ventana cargó de nuevo: ${m.params.frame.url})`)
    pend.get(m.id)?.(m); pend.delete(m.id)
  }
  // la ventana se cerró con un pedido sin contestar: falla ya. Esperando su minuto, el comando no terminaba aunque la app ya no estuviera
  ws.onclose = () => { for (const p of [...pend.values()]) p({ error: { message: 'La ventana se cerró' } }); pend.clear() }
  const cdp = (method: string, params: object = {}, ms = 60_000) => new Promise<any>((res, rej) => {
    // después del cierre, mandar por la conexión no da error y la respuesta no llega nunca: cada pedido esperaba su minuto
    if (ws!.readyState !== WebSocket.OPEN) { rej(new Error('La ventana se cerró')); return }
    const n = ++id
    // un pedido que nunca vuelve (ventana que no dibuja, app colgada) falla en vez de dejar todo esperando
    const t = setTimeout(() => { pend.delete(n); rej(new Error(`La ventana no contestó ${method} en ${ms / 1000} s`)) }, ms)
    pend.set(n, (m) => { clearTimeout(t); m.error ? rej(new Error(m.error.message)) : res(m.result) })
    ws!.send(JSON.stringify({ id: n, method, params }))
  })
  const js = async <T>(expr: string, ms?: number): Promise<T> => {
    const r = await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, ms)
    if (r.exceptionDetails) throw new Error(`En la ventana: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`)
    return r.result.value as T
  }
  const texto = () => js<string>('document.body.innerText')
  const esperarTexto = async (t: string | RegExp, ms = 30_000) => {
    const t0 = Date.now()
    while (Date.now() - t0 < ms && ws!.readyState === WebSocket.OPEN) {
      const s = await texto().catch(() => '')
      if (typeof t === 'string' ? s.toLowerCase().includes(t.toLowerCase()) : t.test(s)) return
      await espera(150)
    }
    throw new Error(`No apareció "${t}" en ${ms / 1000} s`)
  }
  await cdp('Runtime.enable'); await cdp('Page.enable')
  // oculta, la ventana no tiene el foco y el teclado no le llega (ni se ve el contorno del foco): se le hace creer que sí
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => { /* Electron viejo */ })
  // la interfaz tiene que haber arrancado (React montado)
  for (let i = 0; i < 100 && vivo; i++) { if ((await texto().catch(() => '')).length > 20) break; await espera(200) }
  // sin animaciones: las capturas salen enteras
  await js(`document.head.insertAdjacentHTML('beforeend','<style>*{animation:none!important;transition:none!important}</style>')`)
  return {
    pid: hijo.pid!,
    js,
    texto,
    esperarTexto,
    async clic(t, o = {}) {
      const ok = await js<boolean>(`(() => {
        const t = ${JSON.stringify(t)}, root = ${o.dentroDe ? `document.querySelector(${JSON.stringify(o.dentroDe)})` : 'document'}
        if (!root) return false
        const els = [...root.querySelectorAll('button, a, [role=button], [role=tab]')].filter((e) => !e.disabled && e.offsetParent !== null)
        const el = els.find((e) => e.textContent.trim() === t) ?? els.find((e) => e.textContent.trim().startsWith(t))
        if (!el) return false
        el.scrollIntoView({ block: 'center' }); el.click(); return true
      })()`)
      if (!ok) throw new Error(`No encontré el botón "${t}"`)
    },
    async escribir(selector, t) {
      const ok = await js<boolean>(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)})
        if (!el) return false
        const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set
        set.call(el, ${JSON.stringify(t)}); el.dispatchEvent(new Event('input', { bubbles: true })); return true
      })()`)
      if (!ok) throw new Error(`No encontré el campo ${selector}`)
    },
    async tecla(key, mods = {}) {
      const especiales: Record<string, [string, number]> = { Tab: ['Tab', 9], Enter: ['Enter', 13], Escape: ['Escape', 27], ' ': ['Space', 32], ArrowDown: ['ArrowDown', 40], ArrowUp: ['ArrowUp', 38], ArrowLeft: ['ArrowLeft', 37], ArrowRight: ['ArrowRight', 39], Delete: ['Delete', 46], Home: ['Home', 36], End: ['End', 35] }
      const [code, vk] = especiales[key] ?? [/^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : '', key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0]
      const modifiers = (mods.alt ? 1 : 0) | (mods.ctrl ? 2 : 0) | (mods.cmd ? 4 : 0) | (mods.shift ? 8 : 0)
      const texto = key === 'Enter' ? '\r' : key.length === 1 && !mods.ctrl && !mods.cmd && !mods.alt ? key : undefined
      await cdp('Input.dispatchKeyEvent', { type: texto ? 'keyDown' : 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, modifiers, ...(texto ? { text: texto } : {}) })
      await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, modifiers })
    },
    async mouse(x, y, o = {}) {
      const modifiers = (o.ctrl ? (process.platform === 'darwin' ? 4 : 2) : 0) | (o.shift ? 8 : 0), button = o.derecho ? 'right' : 'left'
      const manda = (type: string, mas: object = {}) => cdp('Input.dispatchMouseEvent', { type, x, y, modifiers, ...mas })
      await manda('mouseMoved')
      for (let k = 1; k <= (o.veces ?? 1); k++) {
        if (k > 1) await espera(o.pausa ?? 120)
        await manda('mousePressed', { button, buttons: o.derecho ? 2 : 1, clickCount: k })
        await manda('mouseReleased', { button, clickCount: k })
      }
    },
    async captura(archivo) {
      // una ventana oculta que no cambia no dibuja cuadros nuevos y la captura se queda esperando: antes de cada intento se le fuerza uno.
      // Igual, uno de cada dos o tres pedidos no vuelve nunca y el siguiente sí (medido el 23/12): los primeros se cortan rápido (con 4 s
      // fijos, cada foto perdía 4 s) y los demás esperan cada vez más, por si la PC está cargada
      let r: { data: string } | null = null
      for (let intento = 0; !r; intento++) {
        await js(`document.documentElement.style.outlineOffset = '${intento % 2}px'; document.documentElement.getBoundingClientRect(); 0`)
        try { r = await cdp('Page.captureScreenshot', { format: 'png' }, Math.min(1_500 + intento * 1_000, 6_000)) } catch (e) { if (intento >= 8) throw e }
      }
      fs.mkdirSync(path.dirname(archivo), { recursive: true })
      fs.writeFileSync(archivo, Buffer.from(r.data, 'base64'))
    },
    async cerrar() {
      // sin esperar la respuesta: la ventana se cierra antes de contestar, y una promesa que nunca vuelve dejaba a Node
      // terminar callado (sin correr lo que seguía)
      void js('window.close()').catch(() => { /* ya se cerró */ })
      // el reloj se apaga al terminar: prendido, dejaba el comando esperando un minuto de más después de cerrar
      let reloj: NodeJS.Timeout | undefined
      const t = await Promise.race([terminado, new Promise<string>((r) => { reloj = setTimeout(() => r('tarde'), 60_000) })])
      clearTimeout(reloj)
      if (t === 'tarde') throw new Error('La app no se cerró en 60 s')
    },
    matar: () => matarArbol(hijo, desde),
    terminado,
    consola,
  }
}
