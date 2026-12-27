// Dónde quedó lo que bajó una lista de NAPIA, para decirlo en el aviso y en Sonido sin mentir. Sale de dónde están esos archivos
// y de si tienen fila, no de la carpeta de NAPIA de ahora ni de «no hay un escaneo pendiente» (revisión del 25/12: tras cambiar la
// Bandeja decía «Está en la Bandeja» de algo que ya era de Tu música, y «Ya está en Tu música» de algo que nunca se escaneó):
// - algún audio de la lista sin fila, en la carpeta que vigila la Bandeja: espera en la Bandeja;
// - si no, alguno sin fila adentro de tu música: se suma al escanear. `sumando` si PAILA lo está por hacer sola; si no (lo frenaste,
//   viene fallando), `faltaEscanear`;
// - si no, alguno sin fila afuera: quedó en su carpeta;
// - todos con fila: ya están en Tu música (`sumando: false`);
// - no queda ninguno ahí (pasaron a tu Música, se usaron): no se dice dónde.
// La carpeta de la lista la manda NAPIA con el fin; si es una NAPIA de antes, es la de NAPIA de cuando PAILA anotó ese fin más el
// nombre de la lista. Si esa carpeta no está, no se pueden mirar los archivos: vale la regla de la carpeta de NAPIA, y «ya está»
// solo si un escaneo que empezó después del fin terminó entero (core/escaneo-pedido.ts). Tests: tests/escaneo-debido.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import type { DestinoLlegada } from '@paila/shared/types'
import type { Db } from './db'
import { AUDIO_EXT } from './files'
import { carpetaDeLista } from './carpeta-lista'
import { temaDeEsteArchivo } from './mismo-archivo'
import { clave, dentro, destinoDe, estaApartado, ladoSinFila, type Foto, type Vista } from './llegada'
import { rutaReal } from './ruta-real'

export interface QuedoFin {
  /** La carpeta de esa lista, si está. */
  carpeta: string | null
  donde?: DestinoLlegada
  sumando?: boolean
  faltaEscanear?: boolean
  /** Quedó en una carpeta de tu música cuyo disco ahora no está conectado: se suma sola cuando vuelve (el escaneo queda pedido). Con `donde: 'bandeja'`: en la Bandeja, que está en un disco que no está. */
  discoAfuera?: boolean
}
/** Lo que hace falta saber del escaneo pedido (core/escaneo-pedido.ts). */
export interface EscaneoVisto { activo: boolean; corriendo: boolean; enteroDesde: (hora: number) => boolean; /** Cuántos escaneos terminaron (cada uno puede cambiar las filas). */ vez?: number }

/** Los audios de una carpeta, sin lo apartado (`usados`, `descartados`…) ni lo de PAILA. */
function audiosDe(foto: Foto, dir: string, out: string[] = []): string[] {
  let hijos: fs.Dirent[]
  try { hijos = fs.readdirSync(dir, { withFileTypes: true }) } catch { return out }
  for (const h of hijos) {
    const p = path.join(dir, h.name)
    if (h.isDirectory()) { if (clave(h.name) !== '_paila' && !h.name.startsWith('.') && !estaApartado(foto, p, true)) audiosDe(foto, p, out) }
    else if (AUDIO_EXT.has(path.extname(h.name).slice(1).toLowerCase())) out.push(p)
  }
  return out
}

const enMusica = (e: EscaneoVisto): Pick<QuedoFin, 'donde' | 'sumando' | 'faltaEscanear'> => e.activo || e.corriendo ? { donde: 'musica', sumando: true } : { donde: 'musica', faltaEscanear: true }

export function quedoFin(db: Db, v: Vista, fin: { lista: string; hora: number; carpeta?: string }, carpetaNapia: string | null, escaneo: EscaneoVisto): QuedoFin {
  const esCarpeta = (d: string | undefined) => { try { return !!d && fs.statSync(d).isDirectory() } catch { return false } }
  const carpeta = esCarpeta(fin.carpeta) ? fin.carpeta! : carpetaDeLista(carpetaNapia, fin.lista)
  if (!carpeta) { // no se pueden mirar los archivos
    // la Bandeja guardada cubre esa carpeta y su disco no está: al volver queda en la Bandeja, no en tu música (no se pide escaneo)
    if (!v.foto.vigilada && v.foto.elegida && (fin.carpeta || carpetaNapia) && destinoDe({ ...v.foto, vigilada: v.foto.elegida }, [], fin.carpeta ?? carpetaNapia) === 'bandeja') return { carpeta, donde: 'bandeja', discoAfuera: true }
    const donde = fin.carpeta || carpetaNapia ? destinoDe(v.foto, v.carpetas, fin.carpeta ?? carpetaNapia) : undefined
    if (donde === 'musica') return { carpeta, ...(escaneo.enteroDesde(fin.hora) ? { donde, sumando: false } : enMusica(escaneo)) }
    // el disco de tu música se sacó con lo bajado adentro (y antes de que PAILA viera el fin): no se pierde de vista. Sin esto era
    // «afuera»: no quedaba pedido el escaneo, el tema no aparecía al volver el disco y la franja no decía dónde (la Mac, 26/12).
    if (donde === 'afuera' && destinoDe(v.foto, v.ausentes ?? [], fin.carpeta ?? carpetaNapia) === 'musica') return { carpeta, donde: 'musica', discoAfuera: true }
    return { carpeta } // en la Bandeja o afuera, y su carpeta no está: ahí no espera nada
  }
  let conFila = 0, sueltos = 0, afuera = 0
  for (const f of audiosDe(v.foto, rutaReal(carpeta))) { // por la ruta de verdad, como la foto y las carpetas de música: escrita por un enlace parecía «afuera»
    // una fila desaparecida no es «ya está»: el tema que faltaba volvió a bajar con su nombre y todavía no se escaneó
    const suyo = temaDeEsteArchivo(db, f, { carpetas: v.carpetas })
    if (suyo && db.prepare('SELECT 1 FROM files WHERE id = ? AND missing_at IS NULL').get(suyo.id)) { conFila++; continue }
    if (ladoSinFila(v.foto, f) === 'llegada') return { carpeta, donde: 'bandeja' }
    if (v.carpetas.some((c) => dentro(c.real, f))) sueltos++; else afuera++
  }
  if (sueltos) return { carpeta, ...enMusica(escaneo) }
  if (afuera) return { carpeta, donde: 'afuera' }
  return conFila ? { carpeta, donde: 'musica', sumando: false } : { carpeta }
}

/** Cuántas veces lo que costó mirar se espera antes de mirar de nuevo sin que nada haya cambiado: mirar no pasa del 5 % del tiempo. */
const DESCANSO = 20

/**
 * Lo mismo, guardado: Sonido lo pregunta cada 3 s y mirar es leer la carpeta de la lista entera en el proceso principal (1,7 a
 * 2,2 s con miles de temas). Se mira de nuevo cuando cambia algo de lo que PAILA ya se entera (la Bandeja, un escaneo que arranca
 * o termina, lo pedido, otro fin) y, sin cambios, cada tanto mientras alguien pregunta: `cuanto` ms o 20 veces lo que costó la
 * última mirada, lo que sea más (una carpeta de 2 s se mira cada 40 s). No vigila la carpeta con el sistema: en Windows eso la
 * dejaba tomada (no se podía renombrar la de arriba ni expulsar el disco) y, si se cortaba, la respuesta quedaba congelada.
 */
export function quedoFinGuardado(mirar: typeof quedoFin, cuanto = 10_000, reloj: () => number = () => performance.now()) {
  let ultimo: { clave: string; hasta: number; valor: QuedoFin } | null = null
  return (...a: Parameters<typeof quedoFin>): QuedoFin => {
    const [, v, fin, carpetaNapia, e] = a
    const k = JSON.stringify([fin.hora, fin.lista, fin.carpeta, carpetaNapia, v.foto.vigilada, e.activo, e.corriendo, e.enteroDesde(fin.hora), e.vez, v.ausentes?.length ?? 0])
    if (ultimo && ultimo.clave === k && reloj() <= ultimo.hasta) return ultimo.valor
    const antes = reloj(), valor = mirar(...a), costo = reloj() - antes
    ultimo = { clave: k, hasta: reloj() + Math.max(cuanto, costo * DESCANSO), valor }
    return valor
  }
}
