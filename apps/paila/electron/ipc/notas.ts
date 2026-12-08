// IPC de las Notas de uso (core/notasdeuso.ts): saca la captura de la ventana, guarda la nota en la carpeta de datos y
// muestra la lista. La captura se saca al apretar "Anotar" (antes de que la cajita tape la pantalla) y espera acá hasta guardar.
import fs from 'node:fs'
import path from 'node:path'
import { app, ipcMain, shell } from 'electron'
import type { Ctx } from '../context'
import type { NotaNueva } from '@paila/shared/types'
import { CARPETA_NOTAS, guardarNota, listarNotas } from '@paila/core/notasdeuso'
import { creadorActivo } from '@paila/core/creador'
import { registerCreador } from '../creador'

export function registerNotas(c: Ctx) {
  registerCreador(c) // el modo creador (la clave) y el registro de tropiezos
  const carpeta = path.join(c.userData, CARPETA_NOTAS)
  let captura: Buffer | null = null
  ipcMain.handle('notas:capturar', async () => {
    captura = null
    try { captura = (await c.win()?.webContents.capturePage())?.toPNG() ?? null } catch { /* sin captura: la nota vale igual */ }
  })
  ipcMain.handle('notas:guardar', (_e, n: NotaNueva) => {
    if (!creadorActivo(c.userData)) throw new Error('notas-de-uso') // Opinar apagado en esta PC (la pantalla dice "no se pudo guardar")
    fs.mkdirSync(carpeta, { recursive: true })
    const png = captura; captura = null; return guardarNota(carpeta, n, png, new Date(), app.getVersion()) })
  ipcMain.handle('notas:lista', () => listarNotas(carpeta))
  // Opinar es solo para quien hace PAILA (el autor, 05/12: a otra persona le dejaría archivos de más; 06/12: con una clave, no
  // mirando carpetas): aparece solo con el modo creador prendido (core/creador.ts, Configuración → Si algo anda mal).
  ipcMain.handle('notas:habilitado', () => creadorActivo(c.userData))
  ipcMain.handle('notas:carpeta', async () => { fs.mkdirSync(carpeta, { recursive: true }); await shell.openPath(carpeta) })
}
