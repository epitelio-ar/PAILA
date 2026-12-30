// IPC de la primera pantalla (D239): buscar música en la carpeta Música y en los discos enchufados (core/encontrar-hilos.ts, un hilo por disco:
// la ventana no se traba), y cómo quedaron separadas las carpetas, que el Inicio muestra hasta que la persona lo da por bueno.
import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import { carpetasRecien, contestarDuda, recienAgregada, recienVisto } from '@paila/core/carpetas-recien'
import { encontrarMusica, enHilo } from '@paila/core/encontrar-hilos'
import { carpetaDe } from '@paila/shared/appdata'
import type { DiscoVisto, MusicaEncontrada } from '@paila/shared/musica-encontrada'
import type { CollectionKind, FolderDuda } from '@paila/shared/types'
import type { Ctx } from '../context'
import { pedido } from '../pedidos'

/** Los discos de mentira de PAILA_MUSICA (para probar y sacar capturas con música inventada): las carpetas de `discos`. */
function discosInventados(carpeta: string): DiscoVisto[] {
  const dir = path.join(carpeta, 'discos')
  try { return fs.readdirSync(dir).map((nombre) => ({ ruta: path.join(dir, nombre), nombre, externo: true })) } catch { return [] }
}

export function registerPrimera({ lib, send }: Ctx) {
  let buscando: Promise<MusicaEncontrada> | null = null // dos pedidos juntos (la ventana recargada) son la misma búsqueda
  pedido('primera:encontrar', () => {
    const prueba = process.env.PAILA_PRUEBA, inventada = process.env.PAILA_MUSICA
    buscando ??= encontrarMusica({
      musica: prueba ? path.join(prueba, 'Música') : carpetaDe(app, 'music'),
      discos: inventada ? discosInventados(inventada) : !prueba,
      yaEstan: lib.roots().map((r) => r.path),
      sistema: app.getPath('home'),
    }, enHilo(path.join(__dirname, 'encontrar-worker.js'))).finally(() => { buscando = null })
    return buscando
  })
  pedido('primera:agregada', (_e, rootId: number, dudas: FolderDuda[]) => recienAgregada(lib, rootId, dudas))
  pedido('primera:recien', () => carpetasRecien(lib))
  pedido('primera:duda', (_e, rootId: number, rel: string, kind: CollectionKind) => {
    contestarDuda(lib, rootId, rel, kind)
    send('estado:cambio', null) // cambió qué es música: el Inicio, Arreglar y Duplicados cuentan de nuevo (core/estado.ts)
    return carpetasRecien(lib)
  })
  pedido('primera:visto', () => recienVisto(lib))
}
