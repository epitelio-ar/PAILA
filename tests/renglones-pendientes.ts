// Los archivos que pasaban del tope de renglones el 12/12/2026, cuando el tope de tests/estilo.test.ts empezó a contar también
// las sentencias juntadas en una línea (antes se cumplía apretando: `a(); b()` en un renglón). Cada uno con lo que medía ese
// día: no puede crecer. Para sacar uno de acá se lo parte por tarea (como se hizo con main.ts, preload.ts, History.tsx y
// changes.ts; bitácora: docs/pruebas/2026-12-12-pedidos.md), no se lo aprieta. Un archivo NUEVO no entra acá.
// Para ver cuánto mide uno: `node scripts/run-ts.mjs scripts/renglones.ts <archivo o carpeta>`.
export const PASADOS_DE_RENGLONES: Record<string, number> = {
  'apps/paila/ui/src/App.tsx': 420,
  'apps/napia/electron/ipc.ts': 414,
  'apps/paila/ui/src/Player.tsx': 390,
  'packages/core/tagio.ts': 370,
  'packages/core/tidy-filename.ts': 364,
  'packages/core/soundindex.ts': 364,
  'tests/bandeja-vigilada.test.ts': 358,
  'scripts/corpus.ts': 358,
  'scripts/motor-corrida.ts': 356,
  'scripts/corte.ts': 355,
  'packages/core/analysis/chromaprint.ts': 353,
  'packages/core/sockseek/control.ts': 352,
  'packages/shared/types/api.ts': 351,
  'packages/core/official-run.ts': 351,
}
