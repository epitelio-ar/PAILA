// Reglas de estilo mínimas, revisadas en cada `npm test` (y en GitHub): que el código siga fácil de leer y de cambiar.
// 1) cada archivo empieza diciendo qué hace; 2) ningún archivo crece sin control (y juntar sentencias en una línea no lo achica); 3) el núcleo (packages/core) no escribe en la consola;
// 4) ningún texto suelto en las pantallas: van en pares castellano/inglés (@paila/shared/idioma), salvo las que se están pasando.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { archivosDePantalla, textosSueltos } from '../scripts/textos-sueltos'
import { NO_SE_TRADUCEN, SIN_PASAR_TODAVIA } from './idioma-pendientes'
import { renglones } from '../scripts/renglones'
import { PASADOS_DE_RENGLONES } from './renglones-pendientes'

const ROOT = path.join(__dirname, '..')
const DIRS = ['packages', 'apps/paila/electron', 'apps/paila/ui/src', 'apps/napia/electron', 'apps/napia/ui/src', 'scripts', 'tests']
const CORE = 'packages/core/'
/**
 * Tope de renglones por archivo: líneas más sentencias que comparten línea con la anterior (`a(); b()` cuenta 2). La meta es
 * menos de 300: el que se acerca al tope se parte por tarea, no se aprieta.
 */
const MAX_LINES = 350

const files = DIRS.flatMap((d) => fs.readdirSync(path.join(ROOT, d), { recursive: true }).map(String)
  .filter((f) => /\.(ts|tsx|mjs)$/.test(f) && !f.split(path.sep).includes('node_modules')).map((f) => path.join(d, f).split(path.sep).join('/')))
const read = (f: string) => fs.readFileSync(path.join(ROOT, f), 'utf8')

/** Los de NAPIA que escriben archivos por su cuenta: cuántas veces y por qué no pierden nada (ninguno lee, cambia y pisa un dato que no pudo leer). */
const ESCRIBEN_SOLOS: Record<string, [number, string]> = {
  'apps/napia/electron/compartir.ts': [1, 'la pausa de las subidas: un archivo vacío, vale que exista'],
  'apps/napia/electron/cuenta.ts': [3, 'la cuenta: ya distingue no poder leer de no tener, y guarda con temporal, fsync y renombrado (tres: escribir el temporal, ponerlo en su lugar y apartar la vieja)'],
  'apps/napia/electron/faltan.ts': [1, 'el texto que la persona pide guardar'],
  'apps/napia/electron/fuentes.ts': [1, 'las notas para sockseek: se rehacen enteras de fuentes.json'],
  'apps/napia/electron/main.ts': [1, 'la captura de pantalla de las pruebas'],
  'apps/napia/electron/privadas.ts': [1, 'lo que no se comparte: se rehace de la base de PAILA'],
  'apps/napia/electron/red.ts': [1, 'la respuesta grabada para las pruebas'],
  'apps/napia/electron/tapas.ts': [1, 'la tapa achicada de lo que llegó: se vuelve a sacar del archivo'],
  'packages/core/sockseek/apuntes.ts': [1, 'suma renglones al final'],
  'packages/core/sockseek/apuntes-carpeta.ts': [3, 'suma renglones al final y acorta los viejos; si no puede leer, tira'],
  'packages/core/sockseek/cgnat.ts': [1, 'lo último que se midió de la conexión: se mide de nuevo'],
  'packages/core/sockseek/disco-correr.ts': [1, 'el pedido de una corrida'],
  'packages/core/sockseek/enlace.ts': [2, 'en qué anda NAPIA ahora, para PAILA: se rehace cada 2 s'],
  'packages/core/sockseek/entrada.ts': [4, 'el pedido de una corrida; el índice, solo si lo pudo leer'],
  'packages/core/sockseek/nombres.ts': [2, 'el tema que llegó, con sus datos puestos: trabaja sobre una copia'],
  'packages/core/sockseek/registro-flujo.ts': [1, 'suma renglones al final'],
  'packages/core/sockseek/servidor.ts': [2, 'el número de proceso y el registro de esta vez'],
}

describe('estilo', () => {
  it('cada archivo de código empieza con un comentario que dice qué hace', () => {
    expect(files.filter((f) => !/^\/\/ \S/.test(read(f)))).toEqual([])
  })

  it(`ningún archivo pasa de ${MAX_LINES} renglones: sus líneas más las sentencias juntadas en una línea (scripts/renglones.ts)`, () => {
    const cuenta = new Map(files.map((f) => [f, renglones(read(f), f).total]))
    // los que ya pasaban cuando el tope empezó a contar las sentencias juntadas (12/12): no pueden crecer
    const pasados = [...cuenta].filter(([f, n]) => n > (PASADOS_DE_RENGLONES[f] ?? MAX_LINES)).map(([f, n]) => `${f}: ${n} (tope ${PASADOS_DE_RENGLONES[f] ?? MAX_LINES})`)
    expect(pasados).toEqual([])
    // la lista solo se achica: el que ya entra en el tope (o ya no existe) se saca
    expect(Object.keys(PASADOS_DE_RENGLONES).filter((f) => (cuenta.get(f) ?? 0) <= MAX_LINES).map((f) => `${f}: ${cuenta.get(f) ?? 'no está'}`)).toEqual([])
  })

  it('la cuenta de renglones: juntar sentencias en una línea no achica el archivo; un `for (;;)`, un texto con «;» o un bloque de una sola no cuentan', () => {
    expect(renglones("import a from 'a'; import b from 'b'\na(); b(); c()\n", 'x.ts')).toEqual({ lineas: 3, juntadas: 3, total: 6 })
    expect(renglones('const f = () => { g(); return 1 }\nswitch (x) { case 1: h(); break }', 'x.ts').juntadas).toBe(2)
    expect(renglones("for (let i = 0; i < 3; i++) { f(i) }\nconst s = 'a; b; c'\nif (x) { return }\nconst y = <b>{s}</b>", 'x.tsx').juntadas).toBe(0)
  })

  it('App.tsx elige la pantalla de una tabla, no de una cadena de "page === …" en una línea gigante', () => {
    expect(read('apps/paila/ui/src/App.tsx').split('\n').filter((l) => l.length > 500 || (l.match(/page === '/g) ?? []).length > 3)).toEqual([])
  })

  it('la interfaz usa el juego de íconos de @paila/diseno, no emoji ni símbolos sueltos (alerta, tilde, cruz, flechas)', () => {
    const SUELTOS = /[\u{1F300}-\u{1FAFF}☀-➿■-◿⏸⬀-⯿]/u
    const ui = files.filter((f) => /^(apps\/(paila|napia)\/ui\/src|packages\/diseno\/src)\//.test(f))
    const lineas = (f: string) => read(f).split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    expect(ui.filter((f) => lineas(f).some((l) => SUELTOS.test(l)))).toEqual([])
  })

  it('packages/core/ no escribe en la consola (avisa con onProgress, onWarn o un error en castellano)', () => {
    expect(files.filter((f) => f.startsWith(CORE) && /\bconsole\.(log|warn|error|info)\(/.test(read(f)))).toEqual([])
  })

  it('ninguna consulta repite a mano el filtro de tema visible (va con visible() o listed() de packages/core/db.ts)', () => {
    expect(files.filter((f) => f.startsWith(CORE) && f !== `${CORE}db.ts` && /trashed_at IS NULL AND (\w+\.)?missing_at IS NULL/.test(read(f)))).toEqual([])
  })

  it('la tabla de ajustes (settings) solo se consulta desde packages/core/datos/ajustes.ts (leerAjuste, guardarAjuste, borrarAjuste…)', () => {
    // la excepción: la firma del tablero, que mira todo lo que lo cambia en una sola consulta (son subconsultas, no se pueden sacar)
    const EXCEPCIONES = [`${CORE}estado.ts`]
    const consulta = /\b(FROM|INTO|UPDATE)\s+settings\b/
    const fuera = files.filter((f) => /^(packages|apps)\//.test(f) && f !== `${CORE}datos/ajustes.ts` && consulta.test(read(f)))
    expect(fuera.filter((f) => !EXCEPCIONES.includes(f))).toEqual([])
    expect(EXCEPCIONES.filter((f) => !fuera.includes(f))).toEqual([]) // la lista solo se achica
  })

  it('los datos de NAPIA se guardan con datos/archivo-cuidado.ts: nadie los escribe por su cuenta (un archivo tomado un instante se tomaba por vacío y el guardado siguiente lo pisaba: E211)', () => {
    const escribe = /\bfs\.(promises\.)?(writeFile|appendFile|rename|copyFile|createWriteStream)(Sync)?\(/g
    const cuenta = files.filter((f) => /^(apps\/napia\/electron|packages\/core\/sockseek)\//.test(f)).map((f) => [f, read(f).match(escribe)?.length ?? 0] as const).filter(([, n]) => n)
    // una escritura nueva: si es un dato que tiene que durar, va por ArchivoCuidado; si no, se suma acá con el motivo
    expect(Object.fromEntries(cuenta)).toEqual(Object.fromEntries(Object.entries(ESCRIBEN_SOLOS).map(([f, [n]]) => [f, n])))
  })

  it('ningún texto suelto en las pantallas: cada uno va en un par castellano/inglés con textos() (npm run textos -- <archivo>)', () => {
    const pantallas = archivosDePantalla(ROOT)
    const sueltos = (f: string) => textosSueltos(read(f), f)
    const revisadas = pantallas.filter((f) => !SIN_PASAR_TODAVIA.includes(f) && !(f in NO_SE_TRADUCEN))
    expect(revisadas.flatMap((f) => sueltos(f).map((x) => `${f}:${x.linea} ${x.texto}`))).toEqual([])
    // la lista solo se achica: la que ya quedó en pares (o ya no existe) se saca
    expect(SIN_PASAR_TODAVIA.filter((f) => !pantallas.includes(f) || !sueltos(f).length)).toEqual([])
  })
})
