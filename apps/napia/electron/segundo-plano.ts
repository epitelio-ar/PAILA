// NAPIA compartiendo con la ventana cerrada (la decisión de qué hacer es de core/sockseek/segundo-plano.ts): el ícono de la bandeja de
// Windows («NAPIA compartiendo · Abrir / Dejar de compartir / Salir», con un resumen de lo que se comparte), el arranque con Windows
// («Compartir también al prender la compu», app.setLoginItemSettings, `--bandeja`) y la conexión única que queda prendida (correr.ts).
// Es el mismo proceso de NAPIA, sin ventana: no baja nada. Abrir NAPIA de nuevo usa esta misma conexión (nunca dos: Soulseek echa a la cuenta).
import path from 'node:path'
import { app, Menu, nativeImage, Tray } from 'electron'
import { DEFAULT_LISTEN_PORT } from '@paila/core/sockseek/config'
import { SegundoPlano, arranqueConLaCompu, comparteAhora, llevaIcono, type Conexion } from '@paila/core/sockseek/segundo-plano'
import type { EstadoServidor } from '@paila/core/sockseek/servidor'
import type { SockseekInfo, NapiaOptions, VistaCompartido } from '@paila/shared/napia'
import { velocidadDe } from '@paila/shared/napia'
import { cant, textos } from '@paila/shared/idioma'
import { compartidoAhora, dejarDeCompartirYa, siCambiaCompartir, vistaCompartidoYa } from './compartir'
import { mantenerPrendida, motorDe, servidorSockseek, urlServidor } from './correr'
import { cuentaNoAbrio } from './cuenta'
import { puertoDe } from './puerto'
import { LEASE, RENOVAR, soltarPuerto, usarPuerto } from './puerto-usos'
import type { Apertura } from '@paila/core/sockseek/router'

const T = textos({
  compartiendo: { es: 'NAPIA compartiendo', en: 'NAPIA sharing' },
  sinPuerto: { es: 'NAPIA compartiendo, pero el router no abrió el puerto: abrí NAPIA y probalo en Bajando (Puerto)', en: 'NAPIA sharing, but the router did not open the port: open NAPIA and test it in Downloading (Port)' },
  conectando: { es: 'NAPIA conectando…', en: 'NAPIA connecting…' },
  sin: { es: 'NAPIA: sin conexión a Soulseek', en: 'NAPIA: no connection to Soulseek' },
  abrir: { es: 'Abrir', en: 'Open' },
  dejar: { es: 'Dejar de compartir', en: 'Stop sharing' },
  salir: { es: 'Salir', en: 'Quit' },
  carpeta: { es: (c: string, t: string) => `Compartís «${c}» (${t})`, en: (c: string, t: string) => `Sharing “${c}” (${t})` },
  temas: { es: (x: number | null) => (x == null ? 'contando…' : cant(x, 'tema', 'temas')), en: (x: number | null) => (x == null ? 'counting…' : cant(x, 'track', 'tracks')) },
  ahora: { es: (x: number) => (x ? `Ahora: ${cant(x, 'tema', 'temas')} en cola o subiendo (quién y cuánto va: no disponible)` : 'Ahora: nadie se está bajando nada'), en: (x: number) => (x ? `Now: ${cant(x, 'track', 'tracks')} queued or uploading (who and progress: not available)` : 'Now: nobody is downloading anything') },
  ahoraNo: { es: 'Ahora: no disponible', en: 'Now: not available' },
  hoy: { es: (x: number) => (x ? `Hoy se llevaron ${cant(x, 'tema', 'temas')}` : 'Hoy todavía no se llevaron nada'), en: (x: number) => (x ? `Today ${cant(x, 'track', 'tracks')} were taken` : 'Nothing taken yet today') },
})

const nombreDe = (ruta: string) => ruta.split(/[\\/]/).filter(Boolean).pop() ?? ruta

/** Los renglones del resumen del menú de la bandeja (solo lectura, con lo que sockseek informa). */
export function resumenBandeja(v: VistaCompartido): string[] {
  const c = v.carpetas[0]
  return [c ? T.carpeta(nombreDe(c.ruta), T.temas(c.temas)) : '', v.ahora ? T.ahora(v.ahora.length) : T.ahoraNo, T.hoy(v.hoyTotal.temas)].filter(Boolean)
}

/**
 * Prende la conexión única para compartir con la ventana cerrada. Con la cuenta ya abierta, espere lo que espere el cofre (sin
 * tope: cuando contesta, se prende): si la guardada no abrió, compartir no puede entrar a Soulseek y **no se prende un servidor
 * sin cuenta** (ni con la vieja de la config). Arrancando en la bandeja, main.ts muestra entonces la ventana, que lo dice.
 */
export async function prenderCompartir(info: () => SockseekInfo, opciones: () => NapiaOptions): Promise<boolean> {
  if (await cuentaNoAbrio(info)) return false
  const i = info(), vel = velocidadDe(opciones().velocidad)
  if (!i.exe) return false
  return !!(await urlServidor(motorDe(i.exe, i.config, { listenPort: i.listenPort ?? DEFAULT_LISTEN_PORT, descargas: vel.descargas, busquedas: vel.busquedas, version: i.version })))
}

/** Prepara el segundo plano; `abrir`: muestra la ventana (la crea si no está). */
export function prepararSegundoPlano({ abrir, info, opciones }: { abrir: () => void; info: () => SockseekInfo; opciones: () => NapiaOptions }): SegundoPlano {
  let tray: Tray | null = null
  /** Qué contestó el router la última vez que se pidió el puerto para compartir. */
  let puertoRouter: 'abierto' | 'no' | null = null
  let conexion: Conexion = 'conectando'
  const sp: SegundoPlano = new SegundoPlano({
    comparte: () => { const { c, existe, datos } = compartidoAhora(), i = info(); return comparteAhora(c, { existe, exe: i.exe, version: i.version, datos }) },
    prender: () => prenderCompartir(info, opciones),
    apagar: () => servidorSockseek().apagar(),
    salir: () => app.quit(),
    conIcono: llevaIcono(process.env), // las ocultas y las de capturas, sin ícono ni bandeja
    bandeja: (visible, c) => {
      conexion = c
      if (!visible) { tray?.destroy(); tray = null; return }
      if (!tray) {
        const icono = nativeImage.createFromPath(path.join(__dirname, '../../build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'))
        tray = new Tray(process.platform === 'win32' ? icono : icono.resize({ width: 16, height: 16 }))
        tray.on('click', abrir)
        tray.on('double-click', abrir)
        // el resumen se arma al abrir el menú (con lo que sockseek informa en ese momento)
        tray.on('right-click', () => { void vistaCompartidoYa().then((v) => menu(resumenBandeja(v))).catch(() => menu([])) })
      }
      tray.setToolTip(c === 'ok' ? (puertoRouter === 'no' ? T.sinPuerto : T.compartiendo) : c === 'sin' ? T.sin : T.conectando)
    },
  })
  const menu = (resumen: string[]) => tray?.popUpContextMenu(Menu.buildFromTemplate([
    { label: conexion === 'ok' ? T.compartiendo : conexion === 'sin' ? T.sin : T.conectando, enabled: false },
    ...resumen.map((label) => ({ label, enabled: false })),
    { type: 'separator' },
    { label: T.abrir, click: abrir },
    { label: T.dejar, click: () => { dejarDeCompartirYa(); void sp.dejarDeCompartir() } },
    { label: T.salir, click: () => { void sp.salir() } },
  ]))
  // mientras se comparta, la conexión no se apaga por quieta (servidor.ts, `fijo`)
  mantenerPrendida(() => sp.quedaPrendida)
  // el ícono sigue a la conexión: la echaron (la misma cuenta en otro programa) o se cayó
  // con la ventana abierta o cerrada: el ícono está mientras se comparte (iconoVisible) y dice cómo está la conexión
  servidorSockseek((e: EstadoServidor) => { sp.alCambiarConexion(e === 'listo' ? 'ok' : e === 'arrancando' ? 'conectando' : 'sin'); void sostenerPuerto() })
  // E39: compartiendo (con la ventana abierta o cerrada), el puerto se le pide al router mientras la conexión está lista, y se
  // renueva; sin eso, solo se abría al bajar una lista y a lo mejor nadie llegaba a bajarte
  let abierto: { a: Extract<Apertura, { ok: true }>; reloj: NodeJS.Timeout } | null = null, pidiendo = false
  const sostenerPuerto = async () => {
    const quiere = sp.quedaPrendida && servidorSockseek().estado === 'listo'
    if (quiere && !abierto && !pidiendo) {
      pidiendo = true
      try {
        const { a } = await puertoDe(app.getPath('userData')).abrir(info().listenPort ?? DEFAULT_LISTEN_PORT, LEASE)
        puertoRouter = a.ok ? 'abierto' : 'no'
        if (!a.ok) return
        if (!(sp.quedaPrendida && servidorSockseek().estado === 'listo')) { await a.cerrar(); return }
        usarPuerto('compartir')
        abierto = { a, reloj: setInterval(() => { void a.renovar() }, RENOVAR) }
      } catch { /* sin router que conteste: sigue igual, como al bajar */ } finally { pidiendo = false }
    } else if (!quiere && abierto) {
      const x = abierto
      abierto = null
      clearInterval(x.reloj)
      if (soltarPuerto('compartir')) await x.a.cerrar().catch(() => {})
    }
  }
  app.on('will-quit', () => { if (abierto && soltarPuerto('compartir')) void abierto.a.cerrar().catch(() => {}) })
  const arranque = () => {
    // en la instalada con --napia, el mismo motor abre PAILA: hay que pasarle también --napia; la portable no se registra (su carpeta es temporal)
    if (!app.isPackaged || process.env.PORTABLE_EXECUTABLE_DIR) return
    const quiere = compartidoAhora().c.alPrender && sp.quedaPrendida
    try {
      const openAtLogin = arranqueConLaCompu(process.platform, quiere, () => app.getLoginItemSettings().openAtLogin)
      if (openAtLogin === null) return
      app.setLoginItemSettings({ openAtLogin, name: 'NAPIA', args: [...(process.argv.includes('--napia') ? ['--napia'] : []), '--bandeja'] })
    } catch { /* sin permiso: sigue sin arrancar con Windows */ }
  }
  arranque()
  // cambió lo que se comparte con la ventana abierta: el arranque con Windows, y si se dejó de compartir se suelta la conexión
  siCambiaCompartir(() => {
    arranque()
    sp.alCambiarCompartir()
    if (!sp.quedaPrendida) servidorSockseek().programarQuieto()
    void sostenerPuerto()
  })
  return sp
}
