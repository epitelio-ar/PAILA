// NAPIA avisa de una versión nueva de PAILA y NAPIA (vienen en el mismo instalador: antes solo PAILA buscaba, y quien usaba solo NAPIA
// nunca se enteraba). Es el mismo actualizador de PAILA (core/actualizador.ts), coordinado por la carpeta de datos de PAILA
// (core/actualizar-compartido.ts): no buscan a la vez, no bajan dos veces el instalador, respeta si en PAILA apagaste «buscar al abrir»,
// e instalar cierra los dos programas (también NAPIA en la bandeja). Busca sola solo al abrir la ventana (`alAbrirVentana`): ni
// arrancando oculta en la bandeja ni bajando sola desde PAILA.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { app, shell, type BrowserWindow } from 'electron'
import { pedido } from './pedidos'
import { crearActualizador } from '@paila/core/actualizador'
import { configActualizaciones, firmante } from '@paila/core/actualizar-sistema'
import { leerAjustes, guardarAjustes, vigilar } from '@paila/core/actualizar-compartido'
import { pailaDbCandidates } from '@paila/core/sockseek/paila'
import { appDataDe } from '@paila/shared/appdata'
import { idioma, textos } from '@paila/shared/idioma'

const T = textos({
  sinVersiones: { es: 'Todavía no hay versiones publicadas.', en: 'There are no published versions yet.' },
  desarrollo: { es: 'En desarrollo no se buscan versiones nuevas.', en: "New versions aren't checked for in development." },
  bajando: { es: 'bajando música', en: 'downloading music' },
})

/** La carpeta de datos de PAILA: ahí se coordinan los dos programas y ahí queda el instalador bajado (el mismo para los dos). */
export function carpetaCompartida(): string {
  const dirs = pailaDbCandidates(appDataDe(app), process.env.PORTABLE_EXECUTABLE_DIR, process.env.PAILA_USER_DATA).map((f) => path.dirname(f))
  return dirs.find((d) => fs.existsSync(d)) ?? dirs[0] ?? path.join(app.getPath('userData'), 'compartida')
}

/** Cuándo empezar a buscar después de abrir la ventana (que no compita con lo que NAPIA mira al arrancar). */
export const BUSCAR_AL_ABRIR_MS = 8000

export function registrarActualizaciones({ win, ocupada, cerrar }: { win: () => BrowserWindow | null; ocupada: () => boolean; cerrar: () => void }) {
  const cfg = configActualizaciones(app.getAppPath())
  const testFeed = process.env.PAILA_UPDATE_FEED
  const feed = testFeed || cfg.feed || ''
  const why = () => (testFeed ? null : !cfg.activas || !feed ? T.sinVersiones : !app.isPackaged ? T.desarrollo : null)
  const compartida = carpetaCompartida()
  let ultima: string | null = null
  const act = crearActualizador({
    quien: 'NAPIA', feed, current: app.getVersion(), dir: path.join(compartida, 'actualizaciones'), compartida,
    why, portable: !!process.env.PORTABLE_EXECUTABLE_DIR, mac: process.platform === 'darwin', idioma,
    // lo decide PAILA (Configuración → Actualizaciones): NAPIA lo lee cada vez
    ajustes: { auto: () => leerAjustes(compartida).auto, skip: () => leerAjustes(compartida).skip, ponerSkip: (v) => guardarAjustes(compartida, { skip: v }), ponerAuto: (on) => guardarAjustes(compartida, { auto: on }), ultima: () => ultima, ponerUltima: (at) => { ultima = at } },
    enviar: (s) => win()?.webContents.send('napia:updates', s),
    ocupada: () => (ocupada() ? T.bajando : null),
    instalador: (file, reabrir) => { spawn(file, ['--updated', '/S', ...(reabrir ? ['--force-run'] : [])], { detached: true, stdio: 'ignore', windowsHide: true }).unref() },
    salir: cerrar,
    abrirPagina: (u) => { void shell.openExternal(u) },
    firma: firmante, miFirma: () => (app.isPackaged ? firmante(process.execPath) : Promise.resolve(null)),
  })
  pedido('napia:updates', () => act.estado())
  pedido('napia:updatesActualizar', () => act.actualizar())
  pedido('napia:updatesInstalar', () => act.instalar('ahora'))
  // si PAILA avisa que instala, NAPIA se cierra con ella; y publica qué anda haciendo para que PAILA no la corte bajando música
  if (!why()) vigilar(compartida, 'NAPIA', { ocupada: () => (ocupada() ? T.bajando : null), cerrar })
  return {
    /** Se abrió la ventana a la vista de la persona: busca (una vez; no si se arrancó en la bandeja o bajando sola). */
    alAbrirVentana: () => { setTimeout(() => { void act.sola('ventana') }, testFeed ? 3000 : BUSCAR_AL_ABRIR_MS).unref() },
  }
}
