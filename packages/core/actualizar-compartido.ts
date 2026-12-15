// Lo que PAILA y NAPIA comparten para actualizarse sin pisarse (viene en el mismo instalador, y las dos buscan versiones nuevas): una
// carpeta común (la de datos de PAILA) con los ajustes de las actualizaciones, un turno para buscar o bajar de a una, qué anda
// haciendo cada programa y el aviso «voy a instalar: cerrate». Sin Electron: lo conectan apps/paila/electron/updates.ts y
// apps/napia/electron/actualizar.ts, y se prueba sin reloj (el tiempo y los procesos vivos entran por parámetro).
import fs from 'node:fs'
import path from 'node:path'

export type Quien = 'PAILA' | 'NAPIA'
export type Fase = 'buscando' | 'bajando'

/** Cuánto vale un turno si el programa que lo tomó se colgó sin soltarlo (buscar es cosa de segundos; bajar son ~140 MB). */
export const DURA_TURNO: Record<Fase, number> = { buscando: 2 * 60_000, bajando: 30 * 60_000 }
/** Cuánto vale un «voy a instalar»: el instalador cierra todo en segundos. */
export const DURA_AVISO = 3 * 60_000

const leerJson = <T>(f: string): T | null => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) as T } catch { return null } }
const escribir = (f: string, v: unknown) => { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v)) } catch { /* sin disco: vale solo en este programa */ } }

/** ¿Está vivo ese proceso? (señal 0: no hace nada, solo pregunta). */
export function pidVivo(pid: number): boolean {
  try { process.kill(pid, 0); return true } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM' }
}

// --- Ajustes: lo que PAILA decide en Configuración y NAPIA respeta ---
export interface AjustesActualizar { auto: boolean; skip: string | null }
const ARCHIVO_AJUSTES = 'actualizaciones.json'

/** Buscar sola está prendida si nadie la apagó (sin archivo todavía = prendida, como en PAILA). */
export function leerAjustes(dir: string): AjustesActualizar {
  const j = leerJson<Partial<AjustesActualizar>>(path.join(dir, ARCHIVO_AJUSTES))
  return { auto: j?.auto !== false, skip: typeof j?.skip === 'string' ? j.skip : null }
}
export function guardarAjustes(dir: string, p: Partial<AjustesActualizar>) {
  const hoy = leerAjustes(dir)
  const nuevo = { ...hoy, ...p }
  if (nuevo.auto !== hoy.auto || nuevo.skip !== hoy.skip || !fs.existsSync(path.join(dir, ARCHIVO_AJUSTES))) escribir(path.join(dir, ARCHIVO_AJUSTES), nuevo)
}

// --- El turno: buscar o bajar, de a un programa ---
export interface Turno { quien: Quien; pid: number; fase: Fase; hasta: number }
export interface Reloj { ahora?: number; pid?: number; vivo?: (pid: number) => boolean }
const archivoTurno = (dir: string) => path.join(dir, 'actualizando.lock')
export const turnoActual = (dir: string): Turno | null => leerJson<Turno>(archivoTurno(dir))

/** Toma el turno de buscar o bajar. Si lo tiene el otro programa (vivo y a tiempo), no: devuelve de quién es. */
export function tomarTurno(dir: string, quien: Quien, fase: Fase, r: Reloj = {}): { ok: true } | { ok: false; de: Turno } {
  const ahora = r.ahora ?? Date.now(), pid = r.pid ?? process.pid, vivo = r.vivo ?? pidVivo
  const mio: Turno = { quien, pid, fase, hasta: ahora + DURA_TURNO[fase] }
  fs.mkdirSync(dir, { recursive: true })
  for (let intento = 0; intento < 2; intento++) {
    try { fs.writeFileSync(archivoTurno(dir), JSON.stringify(mio), { flag: 'wx' }); return { ok: true } } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') return { ok: true } /* sin disco: no se frena a nadie */ }
    const t = turnoActual(dir)
    if (t && t.pid !== pid && t.hasta > ahora && vivo(t.pid)) return { ok: false, de: t }
    fs.rmSync(archivoTurno(dir), { force: true }) // vencido, de un proceso que ya no está, o mío (cambio de fase)
  }
  return { ok: true }
}
/** Suelta el turno, si es de este proceso. */
export function soltarTurno(dir: string, pid = process.pid) {
  const t = turnoActual(dir)
  if (t && t.pid === pid) fs.rmSync(archivoTurno(dir), { force: true })
}
/** ¿Hay alguien bajando la versión nueva (otro programa, vivo y a tiempo)? */
export function bajandoOtro(dir: string, r: Reloj = {}): Turno | null {
  const t = turnoActual(dir), ahora = r.ahora ?? Date.now(), pid = r.pid ?? process.pid
  return t && t.fase === 'bajando' && t.pid !== pid && t.hasta > ahora && (r.vivo ?? pidVivo)(t.pid) ? t : null
}

// --- Qué anda haciendo cada uno, y el aviso de instalación ---
export interface EstadoPrograma { pid: number; ocupada: string | null }
const archivoEstado = (dir: string, q: Quien) => path.join(dir, `estado-${q}.json`)
export const publicarEstado = (dir: string, q: Quien, e: EstadoPrograma) => escribir(archivoEstado(dir, q), e)
export const borrarEstado = (dir: string, q: Quien, pid = process.pid) => { if (leerJson<EstadoPrograma>(archivoEstado(dir, q))?.pid === pid) fs.rmSync(archivoEstado(dir, q), { force: true }) }
/** Lo que dice `ocupada` el otro programa, si está abierto (vivo) y haciendo algo que no se puede cortar; si no, null. */
export function ocupacionDe(dir: string, q: Quien, vivo: (pid: number) => boolean = pidVivo): string | null {
  const e = leerJson<EstadoPrograma>(archivoEstado(dir, q))
  return e && e.pid !== process.pid && vivo(e.pid) ? e.ocupada : null
}

interface AvisoInstalar { quien: Quien; pid: number; at: number }
const archivoAviso = (dir: string) => path.join(dir, 'instalando.json')
/** «Voy a instalar»: el otro programa, si está abierto, se cierra solo. */
export const avisarInstalacion = (dir: string, quien: Quien, r: Reloj = {}) => escribir(archivoAviso(dir), { quien, pid: r.pid ?? process.pid, at: r.ahora ?? Date.now() } satisfies AvisoInstalar)
/** ¿Otro programa avisó que instala, desde que arrancó este (`desde`) y hace poco? (Un aviso de antes del arranque es de la instalación anterior). */
export function instalacionPedida(dir: string, desde: number, r: Reloj = {}): boolean {
  const a = leerJson<AvisoInstalar>(archivoAviso(dir)), ahora = r.ahora ?? Date.now()
  return !!a && a.pid !== (r.pid ?? process.pid) && a.at >= desde && ahora - a.at < DURA_AVISO
}

/**
 * Mientras el programa está abierto: publica qué anda haciendo (solo cuando cambia) y, si el otro avisa que instala, llama a `cerrar`.
 * Cada 2 s; `sinReloj` (las pruebas) no arma el reloj y se llama a `tic` a mano.
 */
export function vigilar(dir: string, quien: Quien, o: { ocupada: () => string | null; cerrar: () => void; ahora?: () => number; sinReloj?: boolean }): { parar: () => void; tic: () => void } {
  const ahora = o.ahora ?? Date.now, desde = ahora()
  let ultimo: string | null | undefined
  const tic = () => {
    const oc = o.ocupada()
    if (oc !== ultimo) { ultimo = oc; publicarEstado(dir, quien, { pid: process.pid, ocupada: oc }) }
    if (instalacionPedida(dir, desde, { ahora: ahora() })) o.cerrar()
  }
  const h = o.sinReloj ? null : setInterval(tic, 2000)
  h?.unref()
  tic()
  return { tic, parar: () => { if (h) clearInterval(h); borrarEstado(dir, quien) } }
}
