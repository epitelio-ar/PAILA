// PAILA junto al reloj mientras termina un trabajo largo con la ventana cerrada (el autor, 14/12). Lo decide cerrar.ts al
// preguntar; acá está el ícono: dice qué hace y cuánto va, se abre con un clic, y al terminar avisa y cierra PAILA (salvo que haya
// problemas: entonces queda, para poder verlos). Es su propio ícono: NAPIA tiene el suyo (apps/napia/electron/segundo-plano.ts).
// La lógica (qué es largo, los textos, cuándo cerrarse) está en core/cerrar-largo.ts, con tests.
import path from 'node:path'
import { Menu, Notification, Tray, nativeImage, type BrowserWindow } from 'electron'
import type { Library } from '@paila/core/library'
import type { JobState, Jobs } from '@paila/core/jobs'
import { alTerminar, renglonesMenu, textoIcono, trabajosLargos } from '@paila/core/cerrar-largo'
import { textos } from '@paila/shared/idioma'

const T = textos({
  abrir: { es: 'Abrir PAILA', en: 'Open PAILA' },
  frenar: { es: 'Frenar y cerrar', en: 'Stop and close' },
})

/** Cada cuánto se mira cómo va (y se actualiza el texto del ícono). */
const CADA_MS = 2000

/** Pasa PAILA a la bandeja: esconde la ventana y deja el ícono hasta que termine lo largo. Volver a mostrar la ventana lo saca. */
export function seguirEnBandeja(win: BrowserWindow, lib: Library, jobs: Jobs, frenarYCerrar: () => Promise<void>): void {
  const nombres = [...new Set(trabajosLargos(lib.status, jobs.list()).map((t) => t.nombre))]
  const antes = new Set(jobs.list().filter((j) => j.running).map((j) => j.kind))
  const icono = nativeImage.createFromPath(path.join(__dirname, '../../build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'))
  let tray: Tray | null = new Tray(process.platform === 'win32' ? icono : icono.resize({ width: 16, height: 16 }))
  let cada: ReturnType<typeof setInterval> | null = null
  const salir = () => { if (cada) clearInterval(cada); cada = null; tray?.destroy(); tray = null }
  const abrir = () => { salir(); if (!win.isDestroyed()) { win.show(); win.focus() } }
  const menu = () => tray?.setContextMenu(Menu.buildFromTemplate([
    ...renglonesMenu(trabajosLargos(lib.status, jobs.list())).map((label) => ({ label, enabled: false })),
    { type: 'separator' },
    { label: T.abrir, click: abrir },
    { label: T.frenar, click: () => { salir(); void frenarYCerrar() } },
  ]))
  const mirar = () => {
    const ts = trabajosLargos(lib.status, jobs.list())
    if (ts.length) { tray?.setToolTip(textoIcono(ts)); menu(); return }
    if (cada) clearInterval(cada)
    cada = null
    const terminados: JobState[] = jobs.list().filter((j) => antes.has(j.kind))
    const fin = alTerminar(nombres, terminados)
    if (Notification.isSupported()) {
      const n = new Notification({ title: fin.titulo, body: fin.cuerpo })
      n.on('click', abrir)
      n.show()
    }
    // sin problemas: se cierra como al cerrar la ventana (main.ts, window-all-closed cierra la base y sale)
    if (fin.cerrar) { salir(); if (!win.isDestroyed()) win.destroy() } else tray?.setToolTip(fin.titulo)
  }
  tray.on('click', abrir)
  tray.on('double-click', abrir)
  win.once('show', salir) // la abrió otra vez (el ícono, el acceso directo, «Ver en PAILA» desde NAPIA)
  win.hide()
  mirar()
  cada = setInterval(mirar, CADA_MS)
}
