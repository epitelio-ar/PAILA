// Abrir PAILA desde NAPIA: instalada o portable es el mismo programa sin `--napia` (si ya está abierta, la que hay recibe el pedido y
// se trae adelante); en desarrollo, la carpeta apps/paila. Lo usan los botones de NAPIA (ajustes.ts) y, en Mac, el ícono del Dock:
// para la Mac, PAILA y NAPIA son la misma app, y con NAPIA abierta tocar PAILA le llega a NAPIA y PAILA no se abría (26/12/2026).
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { app, Menu, type BrowserWindow } from 'electron'
import { menuDock } from './menu'
import { alTocarElDock } from '@paila/core/sockseek/segundo-plano'

/** Abre PAILA (o le pasa el pedido a la que está). 'noEsta': en desarrollo, sin apps/paila. */
export function abrirPaila(args: string[] = []): 'abierto' | 'noEsta' {
  const dir = path.join(__dirname, '../../../paila')
  if (!app.isPackaged && !fs.existsSync(path.join(dir, 'package.json'))) return 'noEsta'
  const programa = app.isPackaged ? process.env.PORTABLE_EXECUTABLE_FILE ?? process.execPath : process.execPath
  spawn(programa, [...(app.isPackaged ? [] : [dir]), ...args], { detached: true, stdio: 'ignore' }).unref()
  return 'abierto'
}

/** En Mac, el ícono con NAPIA abierta: tocarlo (Dock, Finder, Spotlight) y su clic derecho. Los demás sistemas no mandan `activate` ni tienen Dock. */
export function atenderElDock(ventana: () => BrowserWindow | null) {
  app.on('activate', () => {
    const w = ventana()
    if (alTocarElDock(!!w) === 'paila') { abrirPaila(); return }
    if (w) { if (w.isMinimized()) w.restore(); if (!process.env.NAPIA_OCULTA) w.show() }
  })
}
/** «Abrir PAILA» en el clic derecho del ícono. Con el idioma ya puesto (main.ts). */
export const ponerMenuDock = () => { app.dock?.setMenu(Menu.buildFromTemplate(menuDock(() => { abrirPaila() }) as never)) }
