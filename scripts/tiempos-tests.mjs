// Cuánto tarda cada archivo de test, con sus preparativos (el `beforeAll` que arma audio o analiza no sale en el informe JSON de
// vitest, que solo suma los tests). Sirve para decidir qué va en tests/pesados.ts:
//
//   npx vitest run --project rapidos --reporter=./scripts/tiempos-tests.mjs    los más lentos de los rápidos
//   npx vitest run --reporter=./scripts/tiempos-tests.mjs                      todos (pesado: mirar `npm run turnos`)
//
// Muestra los que pasan de 2 segundos, del más lento al más rápido, y el total. Medir con la PC quieta: cargada, todo tarda más.
const DESDE = 2000

export default class Tiempos {
  filas = []
  inicio = Date.now()
  onTestModuleEnd(m) {
    const d = m.diagnostic()
    this.filas.push({ archivo: m.relativeModuleId, ms: Math.round(d.duration + d.collectDuration + d.setupDuration), bien: m.ok() })
  }
  onTestRunEnd() {
    const filas = this.filas.sort((a, b) => b.ms - a.ms)
    const seg = (ms) => `${(ms / 1000).toFixed(1).padStart(6)} s`
    for (const f of filas.filter((x) => x.ms >= DESDE)) console.log(`${seg(f.ms)}  ${f.archivo}${f.bien ? '' : '   (FALLÓ)'}`)
    const mal = filas.filter((f) => !f.bien).length
    console.log(`\n${filas.length} archivos en ${seg(Date.now() - this.inicio).trim()} (sumados, ${seg(filas.reduce((s, f) => s + f.ms, 0)).trim()}); ${mal ? `fallaron ${mal}` : 'todos bien'}.`)
  }
}
