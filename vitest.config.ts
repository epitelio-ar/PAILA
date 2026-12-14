import { configDefaults, defineConfig } from 'vitest/config'
import { asegurarEnlaces } from './scripts/enlaces-paquetes.mjs'
import { PESADOS } from './tests/pesados'

// en una copia de trabajo, los tests prueban SU código (scripts/enlaces-paquetes.mjs)
asegurarEnlaces(__dirname)

// Las copias del proyecto que dejan los agentes de código en .claude/worktrees: sus tests no son de acá.
// Tiempo por test más generoso: con varias sesiones trabajando a la vez, ffmpeg y el análisis compiten por el procesador.
// Con 20 s fallaban los de audio (análisis, huellas, guardar tags, WAV → FLAC) mientras otras sesiones analizaban: tardan
// 5 a 10 veces más con la PC cargada, sin estar mal. 90 s alcanza y un test trabado igual se corta (ningún test pide menos).
// Los ffmpeg de los tests corren con prioridad normal (core/lowpriority.ts): en prioridad baja, con la PC ocupada por otras
// sesiones, casi no recibían procesador y los tests se cortaban por tiempo (22/10).
//
// Dos grupos (12/12): `rapidos` es todo menos la lista de tests/pesados.ts (los que arman audio con ffmpeg o tardan mucho) y
// `pesados` es esa lista. `npm test` corre los dos; `npm run test:rapido`, solo el primero (menos de un minuto, sin turno).
const fuera = [...configDefaults.exclude, '.claude/**', '**/out/**', '**/dist/**']
export default defineConfig({
  test: {
    exclude: fuera, testTimeout: 90_000, hookTimeout: 90_000, globalSetup: ['tests/esperar-medicion.ts'], env: { PAILA_PRIORIDAD_NORMAL: '1' },
    projects: [
      { extends: true, test: { name: 'rapidos', exclude: [...fuera, ...PESADOS] } },
      { extends: true, test: { name: 'pesados', include: PESADOS } },
    ],
  },
})
