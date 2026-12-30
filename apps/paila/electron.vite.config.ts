import fs from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

// Clave de aplicación de PAILA (AcoustID) para el instalador: se lee de claves.local.json (en la raíz del repositorio), que
// no se sube (.gitignore). Sin ese archivo PAILA anda igual: cada uno pega sus claves en Configuración.
// Formato: { "acoustid": "…" }. Last.fm salió de PAILA el 14/12/2026 (D213): un "lastfm" en el archivo no entra. Las de Discogs ("discogsKey", "discogsSecret") ya no entran aunque estén en el
// archivo: sus condiciones piden que el secreto de la aplicación no se reparta (13/12/2026; cada uno pone su clave).
const clavesPath = resolve('../../claves.local.json')
const CLAVES_QUE_VAN = ['acoustid']
// Los valores vacíos o que siguen diciendo "PEGAR ACÁ…" (la plantilla) no cuentan como clave.
const leidas: Record<string, unknown> = fs.existsSync(clavesPath) ? JSON.parse(fs.readFileSync(clavesPath, 'utf8')) : {}
const claves = Object.fromEntries(Object.entries(leidas).filter(([k, v]) => CLAVES_QUE_VAN.includes(k) && typeof v === 'string' && v.trim() && !/^PEGAR/i.test(v.trim())))

export default defineConfig({
  main: {
    // Los paquetes de la familia (@paila/…) van como devDependencies: se meten adentro del armado, no se buscan en node_modules.
    plugins: [externalizeDepsPlugin()],
    define: { __PAILA_CLAVES__: JSON.stringify(claves) },
    // El worker de análisis, el hilo de la tabla grande y el de la vista previa de Traer una lista van en archivos aparte
    // (out/main/analysis-worker.js, table-worker.js, request-worker.js y archive-worker.js, el que descomprime ZIP y RAR).
    // El programa arranca por arranque.js: abre PAILA (main.js) o, con --napia, NAPIA (ver electron/arranque.ts).
    build: { lib: { entry: { arranque: resolve('electron/arranque.ts'), main: resolve('electron/main.ts'), 'analysis-worker': resolve('../../packages/core/analysis/worker.ts'), 'table-worker': resolve('../../packages/core/tableworker.ts'), 'grid-worker': resolve('../../packages/core/analysis/gridworker.ts'), 'request-worker': resolve('../../packages/core/requestworker.ts'), 'archive-worker': resolve('../../packages/core/archive/worker.ts'), 'tidy-worker': resolve('../../packages/core/tidyworker.ts'), 'estado-worker': resolve('../../packages/core/estadoworker.ts'), 'plan-worker': resolve('../../packages/core/planworker.ts'), 'mb-worker': resolve('../../packages/core/mbworker.ts'), 'dups-worker': resolve('../../packages/core/dupsworker.ts'), 'huellas-worker': resolve('../../packages/core/huellasworker.ts'), 'papelera-worker': resolve('../../packages/core/papeleraworker.ts'), 'stems-worker': resolve('../../packages/core/stems/worker.ts'), 'sync-worker': resolve('../../packages/core/syncworker.ts'), 'mtp-worker': resolve('../../packages/core/mtpworker.ts'), 'encontrar-worker': resolve('../../packages/core/encontrarworker.ts') } } },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: { lib: { entry: resolve('electron/preload.ts') } },
  },
  renderer: {
    root: 'ui',
    plugins: [react()],
    build: { rollupOptions: { input: resolve('ui/index.html') } },
  },
})
