// `npm run verificar`: todo lo que hay que mirar antes de unir una rama, de una vez y en orden: tipos (con los de tests/), armado,
// tests rápidos, tests pesados (la lista de tests/pesados.ts) y laboratorio. Si los rápidos fallan de verdad, corta ahí: lo
// pesado no se corre hasta arreglarlos.
// Antes que nada busca en lo que sigue git las señas de un programa que arranca solo (scripts/senas.mjs): con una, no corre nada más.
// Antes de arrancar mira si otra sesión está haciendo algo pesado (tests, laboratorio, ffmpeg) y espera avisando qué espera.
// Si un test falla, lo repite una vez solo, para separar los que fallan por la carga de la PC de los que fallan de verdad.
//
// Corre sobre una FOTO FIJA del último commit (scripts/copia-fija.mjs: un worktree aparte en %TEMP%, sin reinstalar nada, ~7 s):
// mientras verifica se puede seguir editando la carpeta de trabajo, y lo que se mide es justo lo que se va a unir. Lo que no está
// commiteado NO entra (lo avisa al empezar y al terminar); con --con-cambios entra tal como está al arrancar.
//
//   npm run verificar                  laboratorio completo (con nota de calidad), sobre la foto del último commit
//   npm run verificar -- --rapido      laboratorio rápido (~1,5 min)
//   npm run verificar -- --con-cambios la foto lleva también lo que no está commiteado
//   npm run verificar -- --aca         en la carpeta de trabajo misma, como antes (si se edita mientras corre, mide otra cosa)
//   npm run verificar -- --sin-esperar no espera a las otras sesiones
//   npm run verificar -- --de-nuevo    la corre aunque este mismo código ya haya pasado
//
// No repite lo que ya pasó (scripts/verificado.mjs): si el árbol de git de la foto (el contenido exacto de lo commiteado) ya pasó
// una verificación completa con el mismo laboratorio y los mismos programas, en los últimos 3 días, lo dice y termina bien. Una
// rápida sirve solo para pedir rápida. Cada verificación de la foto (o con --aca sin nada sin commitear) que termina «Todo bien»
// queda guardada; con --con-cambios y cambios sin commitear, no.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { rutaModulo } from './app-ruta.mjs'
import { electrones, problemaElectron } from './electron-al-dia.mjs'
import { crearCopia, sacarCopia, sinCommitear } from './copia-fija.mjs'
import { asegurarEnlaces } from './enlaces-paquetes.mjs'
import { archivoVerificados, avisoYaPaso, buscarVerificado, claveDe, claveDelEnv, envClave, guardarVerificado, leerVerificados } from './verificado.mjs'
import { controlDeSenas } from './senas.mjs'
import { MEDICION, VERIFICANDO, cargaCpu, duracion, leerAvisos, pesados, procesosAhora, queFrena, quienSoy, tomarAviso, tomarTurnoAjeno } from './turnos.mjs'
import { esElCorrido } from './corrido.mjs'

export { MEDICION, duracion, pesados }
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// en una copia de trabajo, verificar mira SU código y no el de la carpeta principal (scripts/enlaces-paquetes.mjs)
asegurarEnlaces(RAIZ)

/** Espera a que nadie más esté haciendo algo pesado (avisos de turno y procesos) y deja el aviso propio: así las otras sesiones ven que se está verificando. */
async function esperarTurno(rapido) {
  const inicio = Date.now()
  let antes = ''
  for (;;) {
    const { esperar, avisar } = pesados(procesosAhora(), new Set([process.pid, process.ppid]))
    const { activos } = leerAvisos()
    // la copia de la Música en uso no frena a verificar (no la toca): solo se muestra. Lo demás frena solo si la CPU está ocupada (08/12)
    const carga = await cargaCpu()
    const todo = queFrena({ activos, esperar, carga })
    if (!todo.length) {
      const soltar = await tomarAviso(VERIFICANDO, 'verificar', JSON.stringify({ pid: process.pid, quien: quienSoy(), que: `verificación ${rapido ? 'rápida' : 'completa'}`, desde: new Date().toISOString() }), { esperar: 0 })
      if (!soltar) {
        // otra verificación tiene el aviso (dos a la vez, no): se espera como con lo demás. Antes volvía a mirar sin pausa y repetía
        // "La PC está al N %: arranco…" unas 100 veces (12/12)
        if (antes !== 'verificar') { console.log('Otra sesión está verificando: espero a que termine para no pisarnos…'); antes = 'verificar' }
        await new Promise((r) => setTimeout(r, 30_000))
        continue
      }
      const otros = [...activos.filter((a) => a.tipo !== 'copia').map((a) => a.texto), ...esperar]
      if (otros.length) console.log(`La PC está al ${carga} % de CPU: arranco aunque haya otras cosas andando (${otros.join(', ')}).`)
      // y se anota en el turno del otro proyecto (se suelta al salir), sin exclusividad: desde el 08/12 el otro proyecto puede correr
      // algo en paralelo si la CPU está por debajo de CPU_LIBRE. Un test que falle por la carga, verificar lo repite solo.
      tomarTurnoAjeno(`verificación ${rapido ? 'rápida' : 'completa'}`)
      const copia = activos.find((a) => a.tipo === 'copia')
      if (copia) console.log(`Aviso: ${copia.texto}. No nos pisamos: verificar no toca la copia.`)
      if (avisar.length) console.log(`Aviso: ${avisar.join(', ')}. Los tests de audio pueden tardar más; si alguno falla, se repite solo.`)
      return Date.now() - inicio
    }
    if (Date.now() - inicio > 60 * 60_000) { console.log('Esperé una hora y sigue habiendo trabajo pesado: arranco igual.'); return Date.now() - inicio }
    const ahora = todo.join(', ')
    if (ahora !== antes) { console.log(`Otra sesión está corriendo algo pesado (${ahora}): espero a que termine para no pisarnos…`); antes = ahora }
    await new Promise((r) => setTimeout(r, 30_000))
  }
}

/** Corre un comando mostrando lo que dice y guardándolo, para leerlo después. vitest y tsc van con node, sin consola de por
 *  medio, así los nombres de los tests llegan tal cual (cmd.exe se come comillas y signos). */
const VITEST = rutaModulo('vitest/vitest.mjs', RAIZ) // una copia de trabajo (git worktree) puede no tener node_modules propio
const TSC = rutaModulo('typescript/bin/tsc', RAIZ)
function correr(cmd, args) {
  return new Promise((ok) => {
    const t0 = Date.now()
    let salida = ''
    const node = cmd === VITEST || cmd === TSC
    const p = node ? spawn(process.execPath, [cmd, ...args], { cwd: RAIZ, env: process.env }) : spawn(cmd, args, { cwd: RAIZ, shell: true, env: process.env })
    const tee = (dest) => (c) => { salida += c; dest.write(c) }
    p.stdout.setEncoding('utf8').on('data', tee(process.stdout)); p.stderr.setEncoding('utf8').on('data', tee(process.stderr))
    p.on('close', (code) => ok({ code: code ?? 1, salida, ms: Date.now() - t0 }))
  })
}

/** Los tests que fallaron, del informe JSON de vitest: [{ archivo, nombre }] (nombre null = falló el archivo entero). */
export function fallas(informe) {
  const out = []
  for (const f of informe.testResults ?? []) {
    const archivo = path.relative(RAIZ, f.name).split(path.sep).join('/')
    const malos = (f.assertionResults ?? []).filter((a) => a.status === 'failed')
    if (malos.length) for (const a of malos) out.push({ archivo, nombre: a.fullName ?? [...(a.ancestorTitles ?? []), a.title].join(' ') })
    else if (f.status === 'failed') out.push({ archivo, nombre: null })
  }
  return out
}

/** El nombre de un test como patrón para `vitest -t` (expresión regular contra "archivo describe test": por eso solo el $). */
export const patron = (nombre) => `${nombre.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`

/** ¿Pasó ese test (o todos los del archivo) en este informe? */
export function paso(informe, falla) {
  const f = (informe.testResults ?? []).find((t) => path.relative(RAIZ, t.name).split(path.sep).join('/') === falla.archivo)
  if (!f) return false
  const xs = (f.assertionResults ?? []).filter((a) => falla.nombre === null || (a.fullName ?? [...(a.ancestorTitles ?? []), a.title].join(' ')) === falla.nombre)
  return xs.length > 0 && xs.every((a) => a.status === 'passed' || a.status === 'pending' || a.status === 'skipped') && xs.some((a) => a.status === 'passed')
}

const tmpJson = (n) => path.join(os.tmpdir(), `paila-verificar-${process.pid}-${n}.json`)
function leerInforme(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return null } finally { fs.rmSync(f, { force: true }) } }

/** Los archivos de los rápidos que tardaron mucho (solo sus tests, sin los preparativos): candidatos a tests/pesados.ts. */
export const LENTO = 20_000
export function lentos(informe, tope = LENTO) {
  return (informe.testResults ?? []).map((f) => ({ archivo: path.relative(RAIZ, f.name).split(path.sep).join('/'), ms: (f.endTime ?? 0) - (f.startTime ?? 0) }))
    .filter((f) => f.ms >= tope).sort((a, b) => b.ms - a.ms)
}

/**
 * ¿Falla de verdad, o era la carga de la PC? Repite el test solo; si tampoco pasa, el archivo entero: hay tests que siguen a los
 * anteriores de su archivo y solos no pasan nunca (19/12/2026: «después de vaciar la papelera…», tests/history.test.ts, frenó una
 * unión sana). Solo es carga si el archivo entero pasa, no ese test nada más. `correrlo(nombre | null)` da el informe de vitest.
 */
export async function repetir(falla, correrlo) {
  const solo = await correrlo(falla.nombre)
  if (solo && paso(solo, falla)) return 'solo'
  if (falla.nombre === null) return null
  const entero = await correrlo(null)
  return entero && !fallas(entero).length && paso(entero, falla) ? 'archivo' : null
}

/** Corre un grupo de tests (`rapidos` o `pesados`, vitest.config.ts) y repite solos los que fallan. */
async function tests(grupo) {
  const f = tmpJson(grupo)
  const r = await correr(VITEST, ['run', `--project=${grupo}`, '--reporter=default', '--reporter=json', `--outputFile.json=${f}`])
  const informe = leerInforme(f)
  if (!informe) return { ...r, bien: r.code === 0, total: 0, detalle: r.code === 0 ? [] : ['vitest no dejó su informe: mirá la salida de arriba'] }
  const malos = fallas(informe)
  const total = informe.numTotalTests ?? 0
  // un rápido que tarda mucho se avisa (no frena): o va a la lista de pesados o hay que ver por qué tarda
  const aviso = grupo === 'rapidos' ? lentos(informe).map((l) => `${l.archivo} tardó ${duracion(l.ms)}: ¿va en tests/pesados.ts?`) : []
  if (!malos.length) return { ...r, bien: r.code === 0, total, resumen: `${informe.numPassedTests ?? total} pasan`, detalle: r.code === 0 ? aviso : ['vitest terminó mal sin decir qué test: mirá arriba'] }
  const MAX = 15
  const detalle = [...aviso], deVerdad = []
  console.log(`\nFallaron ${malos.length}. Los repito de a uno, solos, para ver si era la carga de la PC…`)
  for (const [i, m] of malos.entries()) {
    const quien = `${m.archivo}${m.nombre ? ` › ${m.nombre}` : ''}`
    if (i >= MAX) { deVerdad.push(m); detalle.push(`${quien}: no lo repetí (son muchos)`); continue }
    const como = await repetir(m, async (nombre) => {
      const g = tmpJson(`solo-${i}${nombre ? '' : '-archivo'}`)
      await correr(VITEST, ['run', m.archivo, ...(nombre ? ['-t', patron(nombre)] : []), '--reporter=json', `--outputFile.json=${g}`])
      return leerInforme(g)
    })
    if (como === 'solo') detalle.push(`${quien}: pasó solo (falló por la carga de la PC)`)
    else if (como) detalle.push(`${quien}: pasó con su archivo entero (depende de los tests anteriores; falló por la carga de la PC)`)
    else { deVerdad.push(m); detalle.push(`${quien}: FALLA DE VERDAD (también solo${m.nombre ? ' y con su archivo entero' : ''})`) }
  }
  const porCarga = malos.length - deVerdad.length
  const resumen = `${total - malos.length} de ${total} pasan${porCarga ? `; ${porCarga} fallaron por carga y pasaron al repetirlos` : ''}${deVerdad.length ? `; ${deVerdad.length} fallan de verdad` : ''}`
  return { ...r, bien: !deVerdad.length, total, resumen, detalle }
}

/** Lo que importa de la salida del laboratorio: cuántos no cumplen y cuántos cambios hubo. */
export function leerLaboratorio(salida) {
  const no = /NO CUMPLEN lo esperado \((\d+)\)/.exec(salida)
  const cambios = /Cambios respecto de la corrida [^(\n]*\((\d+)\)/.exec(salida)
  const partes = []
  if (/Todo cumple lo esperado/.test(salida)) partes.push('todo cumple lo esperado')
  if (no) partes.push(`${no[1]} no cumplen lo esperado`)
  if (/Faltan \d+ archivos|Cambiaron \d+ archivos/.test(salida)) partes.push('faltan o cambiaron archivos del laboratorio')
  if (cambios) partes.push(`${cambios[1]} cambios respecto de la anterior`)
  else if (/Sin cambios respecto/.test(salida)) partes.push('sin cambios respecto de la anterior')
  return partes.join('; ')
}

/** El resumen de una pantalla. `pasos`: [{ nombre, bien, ms, resumen?, detalle? }]. */
export function resumen(pasos, { espera = 0, rapido = false, foto = '' } = {}) {
  const ancho = Math.max(...pasos.map((p) => p.nombre.length))
  const lineas = ['', `──── Verificación ${rapido ? '(laboratorio rápido)' : '(completa)'}${foto ? ` de la foto fija ${foto}` : ''} ${'─'.repeat(30)}`]
  if (espera >= 1000) lineas.push(`  ${'Espera'.padEnd(ancho)}  ${duracion(espera)} esperando a otras sesiones`)
  for (const p of pasos) {
    if (p.salteado) { lineas.push(`  ${p.nombre.padEnd(ancho)}  —     ${'no corrió'.padStart(10)}${p.resumen ? `   ${p.resumen}` : ''}`); continue }
    lineas.push(`  ${p.nombre.padEnd(ancho)}  ${p.bien ? 'bien' : 'MAL '}  ${duracion(p.ms).padStart(10)}${p.resumen ? `   ${p.resumen}` : ''}`)
    for (const d of p.detalle ?? []) lineas.push(`  ${''.padEnd(ancho)}    · ${d}`)
  }
  const total = pasos.reduce((s, p) => s + p.ms, 0) + espera
  const nombres = (xs) => xs.map((p) => p.nombre.toLowerCase()).join(', ')
  const malos = pasos.filter((p) => !p.bien && !p.salteado), sinMirar = pasos.filter((p) => !p.bien && p.salteado)
  const final = malos.length ? `Falló: ${nombres(malos)}. El detalle está más arriba.` : sinMirar.length ? `No alcanza para unir: no se pudo mirar ${nombres(sinMirar)}.` : 'Todo bien: se puede unir.'
  lineas.push(`  Total ${duracion(total)}. ${final}`)
  return lineas.join('\n')
}

/** El aviso de lo que no entra en la foto: los archivos sin commitear (hasta 8) y qué hacer. */
export function avisoSinCommitear(cambios) {
  if (!cambios.length) return ''
  const lista = cambios.slice(0, 8).map((c) => `    ${c.trim()}`).join('\n')
  return `OJO: ${cambios.length === 1 ? 'hay un archivo' : `hay ${cambios.length} archivos`} sin commitear que NO entran en esta verificación:\n${lista}${cambios.length > 8 ? `\n    … y ${cambios.length - 8} más` : ''}\n  Para que entren: commitealos y volvé a verificar, o npm run verificar -- --con-cambios.`
}

/** La verificación guardada que ya cubre esta clave, o null. */
function yaPaso(clave, rapido) {
  try { return buscarVerificado(leerVerificados(archivoVerificados(RAIZ)), { ...clave, modo: rapido ? 'rapida' : 'completa' }) } catch { return null }
}

/** Arma la foto fija, corre verificar adentro (con --aca) y la borra al terminar, también si se corta con Ctrl+C. */
async function enFotoFija(args) {
  const conCambios = args.includes('--con-cambios')
  let cambios
  try { cambios = sinCommitear(RAIZ) } catch {
    console.log('Esta carpeta no es un repositorio de git: verifico acá mismo.')
    return false
  }
  const quien = quienSoy()
  const foto = crearCopia({ repo: RAIZ, conCambios })
  const corto = `${foto.sha.slice(0, 8)}${conCambios && cambios.length ? ' + cambios sin commitear' : ''}`
  console.log(`Foto fija de ${corto} (${quien}) armada en ${duracion(foto.ms)}: ${foto.dir}\nPodés seguir editando: la verificación no mira la carpeta de trabajo.`)
  const aviso = conCambios ? '' : avisoSinCommitear(cambios)
  if (aviso) console.log(`\n${aviso}`)
  const borrar = () => sacarCopia(foto.dir, RAIZ)
  process.on('exit', borrar)
  // ¿este mismo código ya pasó? Solo si la foto es exactamente un commit (sin cambios sin commitear sumados)
  const yaGuardable = !(conCambios && cambios.length)
  const clave = yaGuardable ? claveDe(foto.dir) : null
  const ya = clave && !args.includes('--de-nuevo') ? yaPaso(clave, args.includes('--rapido')) : null
  if (ya) {
    console.log(`\n${avisoYaPaso(ya)}`)
    if (aviso) console.log(`\n${aviso}`)
    borrar()
    process.off('exit', borrar)
    process.exitCode = 0
    return true
  }
  // Ctrl+C le llega también a la verificación de adentro: se espera a que termine y después se borra la foto
  const ignorar = () => {}
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, ignorar)
  const hijo = spawn(process.execPath, [path.join(foto.dir, 'scripts', 'verificar.mjs'), '--aca', ...args.filter((a) => a !== '--con-cambios')], {
    cwd: foto.dir, stdio: 'inherit', env: { ...process.env, PAILA_FOTO: corto, PAILA_SESION: quien, ...envClave(clave) },
  })
  const code = await new Promise((ok) => hijo.on('close', (c) => ok(c ?? 1)))
  borrar()
  process.off('exit', borrar)
  if (aviso) console.log(`\n${aviso}`)
  process.exitCode = code
  return true
}

async function main() {
  const args = process.argv.slice(2)
  const rapido = args.includes('--rapido')
  // una seña de un programa plantado frena acá, antes de armar la foto o correr nada del proyecto (y de nuevo adentro de la foto)
  const s = controlDeSenas(RAIZ)
  if (s.frena) { console.error(s.texto); process.exitCode = 1; return }
  if (!args.includes('--aca') && !process.env.PAILA_FOTO && (await enFotoFija(args))) return
  // la clave para guardar el resultado: la que pasó la foto (verificar o unir), o, con --aca, la de esta carpeta si no tiene nada
  // sin commitear (y entonces también se mira si ya pasó)
  const limpia = () => { try { return !sinCommitear(RAIZ).length } catch { return false } }
  const enFoto = !!process.env.PAILA_FOTO
  const clave = enFoto ? claveDelEnv() : limpia() ? claveDe(RAIZ) : null
  if (clave && !enFoto && !args.includes('--de-nuevo')) {
    const ya = yaPaso(clave, rapido)
    if (ya) { console.log(avisoYaPaso(ya)); process.exitCode = 0; return }
  }
  // con otro Electron en node_modules, los tests y el armado prueban otra cosa (revisión 1.1, M4)
  const el = problemaElectron(electrones(RAIZ))
  if (el) { console.error(el); process.exitCode = 1; return }
  const espera = args.includes('--sin-esperar') ? 0 : await esperarTurno(rapido)
  const pasos = [{ nombre: 'Señas', bien: !s.error, salteado: !!s.error, ms: 0, resumen: s.texto, detalle: s.avisos }]
  const titulo = (t) => console.log(`\n━━ ${t} ━━`)

  titulo('Tipos')
  const t = await correr(TSC, ['--noEmit', '-p', 'tsconfig.json'])
  const errores = (t.salida.match(/error TS\d+/g) ?? []).length
  pasos.push({ nombre: 'Tipos', bien: t.code === 0, ms: t.ms, resumen: t.code === 0 ? '' : `${errores || 'hay'} errores` })

  titulo('Armado (npm run build)')
  const b = await correr('npm', ['run', 'build'])
  pasos.push({ nombre: 'Armado', bien: b.code === 0, ms: b.ms, resumen: b.code === 0 ? '' : 'no se armó: el test de una sola instancia va a fallar' })

  // primero los rápidos (npm run test:rapido); si fallan de verdad, lo pesado no se corre: se arregla eso y se vuelve a verificar
  titulo('Tests rápidos (npm run test:rapido)')
  const rapidos = await tests('rapidos')
  pasos.push({ nombre: 'Tests rápidos', ...rapidos })
  if (!rapidos.bien) {
    const porque = 'antes hay que arreglar los tests rápidos'
    pasos.push({ nombre: 'Tests pesados', salteado: true, bien: false, ms: 0, resumen: porque }, { nombre: 'Laboratorio', salteado: true, bien: false, ms: 0, resumen: porque })
  } else {
    titulo('Tests pesados (los de tests/pesados.ts)')
    pasos.push({ nombre: 'Tests pesados', ...(await tests('pesados')) })

    titulo(`Laboratorio ${rapido ? 'rápido' : 'completo'}`)
    const l = await correr('npm', ['run', 'corpus', ...(rapido ? ['--', '--rapido'] : [])])
    pasos.push({ nombre: 'Laboratorio', bien: l.code === 0, ms: l.ms, resumen: leerLaboratorio(l.salida) })
  }

  console.log(resumen(pasos, { espera, rapido, foto: process.env.PAILA_FOTO ?? '' }))
  const bien = pasos.every((p) => p.bien)
  process.exitCode = bien ? 0 : 1
  // con --aca, si mientras corría se commiteó o se editó algo, lo verificado ya no es ese árbol: no se guarda
  if (clave && (enFoto || (limpia() && claveDe(RAIZ)?.arbol === clave.arbol))) {
    try {
      const entrada = entradaDe(pasos, { clave, rapido })
      guardarVerificado(archivoVerificados(RAIZ), { bien, entrada })
      if (bien) console.log('  Quedó anotada: si se une este mismo código, no se vuelve a verificar (npm run verificar -- --de-nuevo la fuerza).')
    } catch (e) { console.log(`  (No pude anotar el resultado para no repetirlo: ${e.message})`) }
  }
}

/** Lo que se guarda de una verificación (scripts/verificado.mjs). */
export function entradaDe(pasos, { clave, rapido, ms = pasos.reduce((s, p) => s + (p.ms ?? 0), 0), ahora = new Date(), quien = quienSoy(), foto = process.env.PAILA_FOTO ?? '' }) {
  const tests = pasos.reduce((s, p) => s + (p.total ?? 0), 0)
  const resumenCorto = pasos.filter((p) => p.resumen && !p.salteado).map((p) => `${p.nombre}: ${p.resumen}`).join(' · ')
  return { arbol: clave.arbol, modo: rapido ? 'rapida' : 'completa', huellas: clave.huellas, fecha: ahora.toISOString(), quien, foto, tests, resumen: resumenCorto, ms }
}

if (esElCorrido(import.meta.filename, 'verificar.mjs')) await main()
