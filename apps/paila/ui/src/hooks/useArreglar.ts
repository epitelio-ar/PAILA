// Lo que hay para arreglar, uno solo para el Inicio, Arreglar y cada puerta: por eso dicen el mismo número. Lee la revisión con el lugar de
// hoy de cada tema (ipc/ordenar.ts, `arreglar:leer`) y la reparte (shared/arreglar-partes.ts). Tildar se ve al toque y lo confirma la app;
// después de aplicar, deshacer o proponer algo en otra pantalla se lee de nuevo. Acá no se decide ni se aplica nada.
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { repartir, type Partes } from '@paila/shared/arreglar-partes'
import type { EleccionRevision, EstadoColeccion, LecturaArreglar, OrganizeOptions, RevisionOrdenar, ScanStatus } from '@paila/shared/types'
import { useAlCambiarCambios } from './useChanges'
import { useTrabajando } from './useTrabajando'

export interface Arreglo { lectura: LecturaArreglar | null; partes: Partes | null; /** PAILA está armando la lista o confirmando un cambio: no se aplica todavía. */ ocupado: boolean; error: string | null }

let actual: Arreglo = { lectura: null, partes: null, ocupado: false, error: null }
let armadoUnaVez = false, enCamino = 0
const avisar = new Set<() => void>()
const poner = (x: Partial<Arreglo>) => { actual = { ...actual, ...x }; for (const f of avisar) f() }
const recibir = (lectura: LecturaArreglar) => poner({ lectura, partes: repartir(lectura.revision, lectura.hoy), error: null })
const limpio = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')

// de a uno y en orden: lo que se tilda mientras PAILA arma espera, y lo último que llega es lo último que se pidió
let cola: Promise<unknown> = Promise.resolve()
function enCola(f: () => Promise<LecturaArreglar | void>): Promise<void> {
  enCamino++; poner({ ocupado: true })
  const p = cola.then(async () => {
    // con algo más en la cola, lo leído ya es viejo: no pisa lo que la persona acaba de tildar
    try { const r = await f(); if (r && (enCamino === 1 || !actual.lectura)) recibir(r) } catch (e) { poner({ error: limpio(e) }) }
  }).finally(() => { if (!--enCamino) poner({ ocupado: false }) })
  cola = p
  return p
}
let porLeer = false
/** Leer de nuevo sin armar (dos pedidos seguidos esperan al mismo). */
export function leerArreglar(): Promise<unknown> {
  if (porLeer) return cola
  porLeer = true
  return enCola(() => { porLeer = false; return window.paila.arreglar(false) })
}
export const armarArreglar = () => { armadoUnaVez = true; return enCola(() => window.paila.arreglar(true)) }

function conTildes(r: RevisionOrdenar, claves: string[], on: boolean): RevisionOrdenar {
  const k = new Set(claves)
  return { ...r, grupos: Object.fromEntries(Object.entries(r.grupos).map(([g, fs]) => [g, fs.map((f) => (k.has(f.clave) ? { ...f, on } : f))])) as RevisionOrdenar['grupos'] }
}
const despues = (f: () => Promise<unknown>) => enCola(async () => { await f(); return window.paila.arreglar(false) })
export function tildarArreglar(claves: string[], on: boolean) {
  if (actual.lectura) recibir({ ...actual.lectura, revision: conTildes(actual.lectura.revision, claves, on) })
  return despues(() => window.paila.tildarRevision(claves, on))
}
export const decidirArreglar = (clave: string, e: EleccionRevision) => despues(() => window.paila.decidirRevision(clave, e))
export const carpetasArreglar = (o: OrganizeOptions | null) => despues(() => window.paila.carpetasRevision(o))
/** Entrar a los nombres: arma y, con el sí a internet, busca sola lo nuevo una vez por día, como al entrar a Ordenar. */
export const armarConInternet = () => { armadoUnaVez = true; return despues(() => window.paila.armarRevision()) }
export const internetArreglar = (si: boolean) => despues(() => window.paila.internetRevision(si))

/**
 * `armar`: 'siempre', al entrar a Arreglar PAILA mira de nuevo qué hay (si nada cambió, contesta lo mismo sin trabajo); 'internet',
 * además busca lo que falta si le dijiste que sí; 'una', en el Inicio alcanza con una vez desde que se abrió la app. `onLista`: la barra de arriba se pone al día con lo que se armó.
 */
export function useArreglar(armar: 'siempre' | 'internet' | 'una', onLista: () => void): Arreglo {
  const lista = useRef(onLista); lista.current = onLista
  useEffect(() => {
    if (armar === 'internet') void armarConInternet().then(() => lista.current())
    else if (armar === 'siempre' || !armadoUnaVez) void armarArreglar().then(() => lista.current())
    else void leerArreglar()
  }, [armar])
  useAlCambiarCambios((alPasar) => { if (!alPasar) void leerArreglar() })
  return useSyncExternalStore((f) => { avisar.add(f); return () => { avisar.delete(f) } }, () => actual, () => actual)
}

/**
 * ¿PAILA todavía está escuchando la música o buscando repetidos? Al terminar mira de nuevo qué hay, en el Inicio y en Arreglar por igual:
 * decían «No encontré ninguno», o nada, con repetidos ya encontrados, hasta salir y volver (29 y 30/12).
 */
export function useMirando(scan: ScanStatus | null | undefined, estado: EstadoColeccion | null, onLista: () => void): boolean {
  const { analizando, grupos } = useTrabajando(scan), espera = estado?.grupos.repetidos?.espera
  const mirando = !!scan?.running || !!analizando || !!grupos?.repetidos || espera === 'escuchando' || espera === 'calculando'
  const visto = `${mirando} ${JSON.stringify(estado?.grupos.repetidos ?? null)}`, antes = useRef(visto)
  // al abrir, la lista se arma antes de que terminen los repetidos, y el número de siempre no cambia: ahí avisa el proceso principal
  const dentro = useRef({ mirando, onLista }); dentro.current = { mirando, onLista }
  useEffect(() => window.paila.onEstado(() => { if (!dentro.current.mirando) void armarArreglar().then(() => dentro.current.onLista()) }), [])
  useEffect(() => { if (antes.current === visto) return; antes.current = visto; if (!mirando) void armarArreglar().then(onLista) }, [visto]) // eslint-disable-line react-hooks/exhaustive-deps
  return mirando
}
