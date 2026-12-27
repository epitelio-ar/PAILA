// NAPIA: la duda sobre la mezcla la decide la persona, igual que en la Bandeja (el autor, 26/12). Una copia mejor que la tuya que mide otra
// mezcla (una mono, la otra estéreo) se aparta y se sigue buscando la misma (control.ts). Pero la tuya puede ser mono porque perdió el
// estéreo, y entonces la buena es la otra: si la lista termina sin encontrar la misma mezcla, la mejor de las apartadas SOLO por eso (lo
// demás lo pasó) sale de «descartados» y va a la carpeta de la lista. Una por tema. La Bandeja de PAILA la deja «para mirar», sin tildar y
// con su motivo (inboxflow.ts). No es un bajado ni un reemplazo: se cuenta aparte, «para que escuches». Si la lista se cortó no se entrega
// nada: falta buscar; queda anotada (apartadas.ts) y sale cuando la lista se sigue y termina. Tests: tests/napia-para-escuchar.test.ts.
import type { TrackProgress } from '@paila/shared/napia'
import { fraseMezcla } from '@paila/shared/canales'
import { sinValor } from '@paila/shared/napia-en-curso'
import type { Apartadas } from './apartadas'
import { moverCon } from './mirar-de-nuevo'

type Arreglar = (fila: { artist: string; title: string }, archivo: string) => Promise<string | null>

/** Entrega la mejor de cada tema que terminó sin una copia que sirva. La que no se deja mover queda en «descartados», anotada. Devuelve los temas entregados. */
export async function entregarParaEscuchar(filas: TrackProgress[], apartadas: Apartadas, carpeta: string, arreglar?: Arreglar): Promise<TrackProgress[]> {
  const dados: TrackProgress[] = []
  for (const f of filas) {
    const c = f.calidad, a = c && sinValor(f) && !f.sacado ? apartadas.paraEscuchar(f) : null
    if (!a || !c) continue
    let nombre: string | null = null
    if (!a.entregada) try { nombre = (await arreglar?.(f, a.archivo)) ?? null } catch { nombre = null }
    const llego = a.entregada ? a.archivo : await moverCon(a.archivo, carpeta, nombre) // la que ya se entregó sigue donde está
    if (!llego) continue
    Object.assign(f, { state: 'bajado', percent: 100, detail: null, path: llego, format: a.format, fuente: a.fuente })
    // esa ya no está entre las descartadas
    Object.assign(c, { estado: 'paraEscuchar', nota: a.nota, es: fraseMezcla(a.mezcla), motivo: 'otraMezcla', mezcla: a.mezcla, otra: undefined, muestra: false, descartadas: Math.max(0, c.descartadas - 1) })
    // queda otra sin mirar: el tema no entra al índice (no «ya estaba»), y esta sigue anotada para no bajarla de nuevo del mismo usuario
    if (apartadas.sinMirar(f).length) { apartadas.quitar(a); apartadas.anotar({ ...a, archivo: llego, entregada: true }); continue }
    apartadas.olvidar([f]); dados.push(f)
  }
  return dados
}
