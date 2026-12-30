// El vistazo rápido de la Bandeja a lo que se arrastra a la ventana (sin analizar la calidad): qué es cada archivo y con qué tema
// de tu música se corresponde. Mira como mucho `TOPE_ARRASTRADO` archivos por vez (cada uno se lee con ffprobe y todo vuelve
// junto a la pantalla): si hay más, lo dice en la lista en vez de callarlo. Lo que vigila la Bandeja no pasa por acá ni tiene tope.
import fs from 'node:fs'
import path from 'node:path'
import type { InboxItem } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'
import { fraseDe } from './causas'
import { SinAvance } from './sinavance'
import { motivoTuyo } from './inbox.textos'
import { probe, type ProbeResult } from './probe'
import { canalesDe, otraMezcla } from './identidad/mezcla'
import { fraseMezcla } from '@paila/shared/canales'
import { ListaIncompleta, type Identified, type Inbox } from './inbox'

const T = textos({
  noLeer: { es: (m: string) => `No se pudo leer: ${m}`, en: (m: string) => `Couldn't read it: ${m}` },
  faltaba: { es: (a: string, t: string) => `Es «${a} - ${t}», un tema que te faltaba`, en: (a: string, t: string) => `It's «${a} - ${t}», a track you were missing` },
})

/** Cuántos archivos se miran de lo arrastrado de una vez. */
export const TOPE_ARRASTRADO = 800
/** Cuántos archivos se comparan por sonido en cada vistazo (~0,3–1 s la primera vez cada uno; después queda guardado). */
const MAX_BY_SOUND = 500

const renglon = (ruta: string, ext: string, note: string): InboxItem => ({
  path: ruta, name: path.basename(ruta), ext, size: fs.statSync(ruta, { throwIfNoEntry: false })?.size ?? 0, kbps: null, sampleRate: null, duration: null, codec: null,
  artist: null, title: null, match: null, looksBetter: null, note,
})

export async function vistazo(b: Inbox, paths: string[], opts: { includeIgnored?: boolean } = {}): Promise<InboxItem[]> {
  const out: InboxItem[] = []
  const lista = await b.expand(paths, { tope: TOPE_ARRASTRADO }).catch((e: unknown) => {
    if (!(e instanceof ListaIncompleta) || !(e.archivos.length || e.cortada)) throw e
    for (const z of e.zips) out.push(renglon(z.ruta, 'zip', z.motivo))
    if (e.cortada && paths[0]) out.push(renglon(paths[0], '', e.cortada)) // el corte se dice: un renglón con la carpeta que se soltó
    return e.archivos
  })
  const files = lista.filter((f) => opts.includeIgnored || !b.ignored(f))
  let sounded = 0
  for (const file of files) {
    const ext = path.extname(file).slice(1).toLowerCase()
    let m: ProbeResult | null = null
    let note: string | null = null
    let id: Identified | null = null
    const tuyo = b.propio(file) // ya es un tema de tu música (o no se pudo comprobar que no lo sea): se muestra y no se le busca pareja
    try {
      m = await probe(b.ffprobe, file)
      if (!tuyo) id = await b.identify(file, m, { bySound: sounded++ < MAX_BY_SOUND })
    } catch (e) {
      if (m && !(e instanceof SinAvance)) throw e // leído bien: lo que falló es otra cosa
      note = T.noLeer(fraseDe(e))
    }
    // lo que no es el mismo audio ni "probable" no se ofrece para reemplazar desde acá: queda la nota
    const match = id?.match && (id.match.kind === 'mismo' || id.match.kind === 'probable') ? id.match : null
    const item: InboxItem = {
      path: file, name: path.basename(file), ext, size: fs.statSync(file).size, kbps: m?.kbps ?? null, sampleRate: m?.sampleRate ?? null, duration: m?.duration ?? null, codec: m?.codec ?? null,
      artist: id?.artist ?? null, title: id?.title ?? null, match, looksBetter: null,
      note: note ?? (tuyo ? motivoTuyo(tuyo) : id?.note ?? (id?.missing ? T.faltaba(id.missing.artist, id.missing.title) : null)),
    }
    if (match) {
      // acá no se mide el sonido: con el tuyo en mono y uno de dos canales no se sabe si es la misma mezcla, y no se dice «mejor»
      const mia = b.canales(match.fileId), otra = otraMezcla(mia, canalesDe(m?.channels, null))
      item.looksBetter = otra || (mia.canales === 'mono' && m?.channels !== 1) ? null : b.better(item, match)
      if (otra) item.note ??= fraseMezcla(otra)
      // le puede ganar a la emparejada, pero ya tenés otra que suena igual y a la que no le gana
      if (item.looksBetter !== false) item.otra = (id?.iguales ?? []).map((x) => b.copia(x)).find((x) => x && !b.better(item, x)) ?? null
    }
    out.push(item)
  }
  // lo que encontró pareja primero, y dentro de eso lo que parece mejora
  return out.sort((a, b) => Number(!!b.match) - Number(!!a.match) || Number(b.looksBetter === true) - Number(a.looksBetter === true) || a.name.localeCompare(b.name))
}
