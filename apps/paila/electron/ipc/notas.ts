// IPC de las Notas de uso (core/notasdeuso.ts): saca la captura de la ventana, guarda la nota en la carpeta de datos y
// muestra la lista. La captura se saca al apretar "Anotar" (antes de que la cajita tape la pantalla) y espera acá hasta guardar.
import fs from 'node:fs'
import path from 'node:path'
import { app, ipcMain, shell } from 'electron'
import type { Ctx } from '../context'
import type { NotaNueva } from '@paila/shared/types'
import { CARPETA_NOTAS, guardarNota, listarNotas } from '@paila/core/notasdeuso'

export function registerNotas(c: Ctx) {
  const carpeta = path.join(c.userData, CARPETA_NOTAS)
  let captura: Buffer | null = null
  ipcMain.handle('notas:capturar', async () => {
    captura = null
    try { captura = (await c.win()?.webContents.capturePage())?.toPNG() ?? null } catch { /* sin captura: la nota vale igual */ }
  })
  ipcMain.handle('notas:guardar', (_e, n: NotaNueva) => {
    if (!fs.existsSync(carpeta)) throw new Error('notas-de-uso') // Opinar apagado en esta PC (la pantalla dice "no se pudo guardar")
    const png = captura; captura = null; return guardarNota(carpeta, n, png, new Date(), app.getVersion()) })
  ipcMain.handle('notas:lista', () => listarNotas(carpeta))
  // Opinar es solo para quien prueba PAILA (el autor, 05/12: a otra persona le dejaría archivos de más): aparece solo si en
  // esta PC ya existe la carpeta de notas. PAILA nunca la crea sola; para prenderlo en otra PC, crear la carpeta a mano.
  ipcMain.handle('notas:habilitado', () => fs.existsSync(carpeta))
  ipcMain.handle('notas:carpeta', async () => { fs.mkdirSync(carpeta, { recursive: true }); await shell.openPath(carpeta) })
}
