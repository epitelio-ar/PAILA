// NAPIA: guardar en un texto lo que no se bajó de la última lista (o los temas que mande la pantalla, desde el historial), un
// "Artista - Tema" por renglón. Lo llama ipc.ts (aparte por su tope de renglones).
import fs from 'node:fs'
import path from 'node:path'
import { app, dialog, type BrowserWindow } from 'electron'
import { listFileName } from '@paila/core/sockseek/args'
import { carpetaDe } from '@paila/shared/appdata'
import type { Busqueda, TrackProgress } from '@paila/shared/napia'
import { T } from './ipc.textos'
import { pedido } from './pedidos'

/** `ultima`: la última lista que bajó, con su nombre. */
export function registrarFaltan(win: () => BrowserWindow | null, ultima: () => { nombre: string; tracks: TrackProgress[] }) {
  pedido('napia:saveMissing', async (_e, temas?: Busqueda[], nombre?: string) => {
    const missing = temas ?? ultima().tracks.filter((t) => t.state === 'noEncontrado' || t.state === 'fallo' || t.calidad?.estado === 'soloFalsa')
    const w = win()
    if (!missing.length || !w) return null
    const r = await dialog.showSaveDialog(w, { title: T.guardarFaltan, defaultPath: path.join(carpetaDe(app, 'documents'), `${listFileName(nombre ?? ultima().nombre)} - no se encontraron.txt`), filters: [{ name: T.texto, extensions: ['txt'] }] })
    if (r.canceled || !r.filePath) return null
    fs.writeFileSync(r.filePath, missing.map((t) => (t.artist ? `${t.artist} - ${t.title}` : t.title)).join('\r\n') + '\r\n')
    return r.filePath
  })
}
