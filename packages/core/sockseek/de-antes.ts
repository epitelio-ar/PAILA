// NAPIA: lo que ya está en la carpeta de la lista y nunca se avisó (E206, 26/12). «Llegado» es eso, no «lo bajó esta pasada»: si se apagó la
// PC en plena lista, esa pasada murió sin avisar; y un archivo que estaba en uso puede pasar recién al pedir la lista de nuevo («ya
// estaba»). En los dos casos el tema está y nadie lo dijo: PAILA no lo contaba ni pedía escanear la carpeta. Lo que hay sale del índice de
// la lista, no solo de las filas: si PAILA ya lo escaneó, NAPIA no lo vuelve a pedir y no tiene fila. Lo que se avisó, del Historial
// (napia-cuantos.ts, `sinAvisar`). De acá salen la entrada del Historial, la barra, el aviso y el escaneo de PAILA (tanda.ts, fines.ts).
// Con el Historial borrado no se sabe qué se avisó: cuenta otra vez, y la frase no nombra el corte. Tests: tests/napia-de-antes.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import type { EntradaHistorial, TandaItem, TrackProgress } from '@paila/shared/napia'
import { buscarPedido, nombresPedidos, type DeLaLista } from '@paila/shared/como-se-pide'
import { sinAvisar } from '@paila/shared/napia-cuantos'
import { paraEscuchar, sinValor } from '@paila/shared/napia-en-curso'
import { claveTema } from './disco-avance'
import { dentro } from './indice-anotar'
import { parseIndex } from './indexcsv'

export interface DeAntes {
  temas: EntradaHistorial['llegaron']
  /** Llegaron en la pasada que se cortó de golpe (se cerró NAPIA o se apagó la PC), seguro. Sin esto, solo se sabe que estaban. */
  porCorte: boolean
}

export interface DondeMirar {
  indice: string
  /** La carpeta de trabajo de sockseek: lo que sigue ahí todavía no llegó. */
  trabajo: string
  /** null: ahora no se deja leer. Sin saber qué se avisó, vale solo lo de un corte. */
  historial: EntradaHistorial[] | null
}

/** Los temas de esta lista que ya están y nunca se avisaron. `tracks`: cómo terminó cada uno en esta pasada (vacío: todavía no empezó). */
export function llegadosSinAvisar(it: Pick<TandaItem, 'list' | 'folder' | 'retomada' | 'yaHabia'>, tracks: TrackProgress[], d: DondeMirar): DeAntes {
  const porCorte = !!it.retomada && !it.yaHabia
  if (!d.historial && !porCorte) return { temas: [], porCorte }
  const enIndice = new Map<string, string>()
  try { for (const r of parseIndex(fs.readFileSync(d.indice, 'utf8'))) if (r.path && (r.state === 'bajado' || r.state === 'yaEstaba')) enIndice.set(claveTema(r), r.path) } catch { /* sin índice: solo lo que dicen las filas */ }
  const pedido = buscarPedido(it.list.tracks), conFila = new Set(tracks.map(claveTema)), pedidos = new Set(tracks.map(pedido))
  /** Con qué nombre está en el índice: el de la lista, o el que se pidió (sin «Remaster», la de estudio). */
  const enElIndice = (t: DeLaLista): DeLaLista | undefined => { const { mismo, estudio } = nombresPedidos(t.title); return [...mismo, ...estudio].map((title) => ({ ...t, title })).find((x) => enIndice.has(claveTema(x))) }
  // con el corte, el índice puede haber quedado diciendo la carpeta de trabajo de algo que ya había pasado a la tuya: se busca ahí por su nombre
  const donde = (f: string | null) => {
    if (!f || !dentro(f, d.trabajo) || fs.existsSync(f)) return f
    const paso = it.folder && path.join(it.folder, path.basename(f.replace(/\\/g, '/')))
    return paso && fs.existsSync(paso) ? paso : null
  }
  const hay: { t: DeLaLista; esta: string | null }[] = [
    ...tracks.filter((t) => t.state === 'yaEstaba' && !t.sinPasar && !t.sacado && !sinValor(t) && !paraEscuchar(t)).map((t) => ({ t, esta: donde(t.path ?? enIndice.get(claveTema(t)) ?? null) })),
    ...it.list.tracks.filter((t) => !conFila.has(claveTema(t)) && !pedidos.has(t)).flatMap((x) => { const t = enElIndice(x); return t && !conFila.has(claveTema(t)) ? [{ t, esta: donde(enIndice.get(claveTema(t))!) }] : [] }),
  ]
  // el que no está donde dice el índice (lo pasaste a tu música, lo borraste) no cuenta, salvo que haya llegado en la pasada del corte
  const temas = hay.filter(({ esta }) => (esta ? !dentro(esta, d.trabajo) && (porCorte || fs.existsSync(esta)) : porCorte))
    .map(({ t, esta }) => { const p = pedido(t), r = t.renglones ?? p?.renglones; return { artist: t.artist, title: t.title, path: esta, ...(p?.origen ? { origen: p.origen } : {}), ...(r ? { renglones: r } : {}) } })
  return { temas: sinAvisar(it.list.name, temas, d.historial ?? []), porCorte }
}
