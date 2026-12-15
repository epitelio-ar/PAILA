// Actualizaciones automáticas (Fase H) desde GitHub Releases, con aviso y opción de no actualizar. APAGADAS hasta que
// exista la primera versión publicada: se prenden con `pailaActualizaciones.activas` en apps/paila/package.json.
// Para probar sin GitHub: PAILA_UPDATE_FEED=http://127.0.0.1:<puerto>/ (un servidor con latest.yml y el instalador).
// Buscar, bajar e instalar: packages/core/actualizador.ts (lo usa también NAPIA, que viene en el mismo instalador: las dos se
// coordinan por la carpeta de datos de PAILA, core/actualizar-compartido.ts). La portable no se reemplaza sola: avisa y abre la página de descargas.
import { spawn } from 'node:child_process'
import path from 'node:path'
import { app, shell } from 'electron'
import { pedido } from './pedidos'
import { crearActualizador } from '@paila/core/actualizador'
import { configActualizaciones, firmante } from '@paila/core/actualizar-sistema'
import { guardarAjustes, vigilar } from '@paila/core/actualizar-compartido'
import type { Ctx } from './context'
import { idioma, textos } from '@paila/shared/idioma'

// Lo que se ve en Configuración → Actualizaciones (el porqué de apagadas se lee cada vez: sigue al idioma elegido).
const T = textos({
  sinVersiones: {
    es: 'Todavía no hay versiones publicadas de PAILA: las actualizaciones se prenden con la primera.',
    en: "There are no published versions of PAILA yet: updates turn on with the first one.",
  },
  desarrollo: { es: 'En desarrollo no se buscan versiones nuevas.', en: "New versions aren't checked for in development." },
  sinDireccion: { es: 'Falta la dirección de las versiones.', en: 'The address for the versions is missing.' },
})

export function registerUpdates(ctx: Ctx) {
  const cfg = configActualizaciones(app.getAppPath())
  const testFeed = process.env.PAILA_UPDATE_FEED
  const feed = testFeed || cfg.feed || ''
  const whyNow = () => testFeed ? null
    : !cfg.activas ? T.sinVersiones
      : !app.isPackaged ? T.desarrollo
        : !feed ? T.sinDireccion : null
  const compartida = ctx.userData
  const act = crearActualizador({
    quien: 'PAILA', feed, current: app.getVersion(), dir: path.join(compartida, 'actualizaciones'), compartida,
    why: whyNow, portable: !!process.env.PORTABLE_EXECUTABLE_DIR,
    // en Mac, sin la firma de Apple, PAILA no se puede reemplazar sola: como la portable, abre la página para bajar el .dmg
    mac: process.platform === 'darwin',
    idioma,
    ajustes: {
      auto: () => ctx.setting('updates.auto') !== '0', skip: () => ctx.setting('updates.skip'), ultima: () => ctx.setting('updates.last'),
      ponerUltima: (at) => ctx.setSetting('updates.last', at),
      // lo que decide PAILA, también en un archivo al lado de su base: NAPIA lo respeta sin abrir la base
      ponerSkip: (v) => { ctx.setSetting('updates.skip', v); guardarAjustes(compartida, { skip: v }) },
      ponerAuto: (on) => { ctx.setSetting('updates.auto', on ? '1' : '0'); guardarAjustes(compartida, { auto: on }) },
    },
    enviar: (s) => ctx.send('updates:state', s),
    ocupada: () => ctx.lib.ops.busy,
    // `--updated` respeta lo elegido la primera vez (por ejemplo sin NAPIA)
    instalador: (file, reabrir) => { spawn(file, ['--updated', '/S', ...(reabrir ? ['--force-run'] : [])], { detached: true, stdio: 'ignore', windowsHide: true }).unref() },
    salir: () => app.quit(),
    abrirPagina: (u) => { void shell.openExternal(u) },
    firma: firmante, miFirma: () => (app.isPackaged ? firmante(process.execPath) : Promise.resolve(null)),
  })

  pedido('updates:state', () => act.estado())
  pedido('updates:check', () => act.check())
  pedido('updates:download', () => act.download())
  pedido('updates:actualizar', () => act.actualizar())
  pedido('updates:install', (_e, when: 'ahora' | 'al-cerrar') => act.instalar(when))
  pedido('updates:skip', () => act.saltear())
  pedido('updates:auto', (_e, on: boolean) => act.auto(on))

  app.on('will-quit', () => act.alCerrar())
  if (!whyNow()) {
    // lo que decidió PAILA queda también en el archivo compartido (NAPIA lo respeta) y se avisa a NAPIA si está abierta
    guardarAjustes(compartida, { auto: ctx.setting('updates.auto') !== '0', skip: ctx.setting('updates.skip') })
    // si NAPIA avisa que instala, PAILA se cierra con ella (y qué anda haciendo se publica para que NAPIA no la corte a la mitad)
    vigilar(compartida, 'PAILA', { ocupada: () => ctx.lib.ops.busy, cerrar: () => app.quit() })
  }
  // lo bajado la vez anterior ya se instaló (o se dejó): no se guarda un instalador de 140 MB para siempre (salvo que NAPIA lo esté bajando)
  act.limpiarViejos()
  // Sola, una vez al abrir, después de que arranque lo demás (el reintento y el turno compartido: core/actualizador.ts).
  setTimeout(() => { void act.sola('ventana') }, testFeed ? 3000 : 15_000)
}
