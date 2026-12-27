// Mide qué pone arriba la caja de búsqueda con temas que casi seguro no están en los catálogos (edits, remixes de DJ, refix,
// rework, dubs): lo pedido, el original del catálogo (mal) o «tal como lo escribiste». Los casos salen de nombres de archivo
// reales (12/12, docs/pruebas/2026-12-12-napia-buscar-diseno/). Pregunta a Deezer de verdad y, con --mb, también a MusicBrainz.
//   node scripts/run-ts.mjs scripts/medir-tal-cual.ts [--mb] [--json salida.json]
// Con --discogs (13/12, DECISIONES 12/12 M) pregunta solo a Discogs si tiene cada caso: busca discos del artista con un tema de
// ese título y mira la lista de temas de los tres primeros. Necesita una clave de Discogs en la variable PAILA_MEDIR_DISCOGS
// (como la guarda PAILA: {"token":"…"} o {"key":"…","secret":"…"}); la clave no se escribe ni se muestra en ningún lado.
import fs from 'node:fs'
import { buscar } from '@paila/core/buscar'
import { pedirJson } from '@paila/core/online/pedir'
import { loose } from '@paila/core/names'
import { arribaDe } from '@paila/shared/buscar'
import { discogsAuth, type DiscogsKey } from '@paila/core/online/sources'
import { esElCorrido } from './corrido.mjs'

/** Artista, título y lo que lo hace otra versión (lo que el catálogo no puede perder). */
export const CASOS: [string, string, string][] = [
  ['Gustavo Santaolalla', 'The Journey', 'Cufa Edit'], ['Babasónicos', 'Los Calientes', 'Romina Cohn Remix'], ['Babasónicos', 'Deléctrico', 'Claudio Ferrante Remix'],
  ['Babasónicos', 'La Pregunta', 'Nicolas Ming Edit'], ['Lunar Disco', 'Berbere', 'SIS Remix'], ['Aaron Smith', 'Dancin', 'Krono Remix'],
  ['Kaleb Di Masi', 'Turraka', 'Remix'], ['Kase.O', 'Mitad y Mitad', 'Boxinbox Remix'], ['Snow Tha Product', 'Bzrp Music Session Vol. 39', 'Omar Varela Remix'],
  ['Gustavo Cerati', 'Karaoke', 'Capri Remix'], ['Gustavo Cerati', 'Cosas Imposibles', 'Digi & Gabo Remix'], ['Gustavo Cerati', 'Deja Vu', 'Leandro Fresco Remix'],
  ['Gustavo Cerati', 'Cozumel', 'Agus Garcia & Diego M Dub Remix'], ["Ol' Dirty Bastard", 'Shimmy Shimmy Ya', 'Uproot Andy Brooklyn Cumbia Refix'], ['New Order', 'Blue Monday', 'Optical Dub Mix'],
  ['Depeche Mode', 'Enjoy the Silence', 'Timo Maas Extended Remix'], ['Pink Floyd', 'Shine On You Crazy Diamond', 'Billka Edit'], ['Loco Mia', 'Rumba Samba Mambo', 'DJ Mhark 90s Club Rework'],
  ['Daft Punk', 'Robot Rock', 'Soulwax Remix'], ['Cerrone', 'Supernature', 'Instrumental Climax Edit'], ['Dr. Alban', "It's My Life", 'DJ Savin & Alex Pushkarev Remix'],
  ['The Weeknd', 'Blinding Lights', 'Asi-C Dancehall Remix'], ['Katy Perry', 'Dark Horse', "S.I.R.'s House Remix"], ['Barbatuques', 'Baianá', 'Pablo Fierro Edit'],
  ["Pedro D'Alessandro", 'Mallmann', 'She Teiks Remix'], ['Thurman', 'You Drank', 'F.eht Remix'], ['Energy 52', 'Café del Mar', 'Tale Of Us Renaissance Remix'],
  ['Billie Eilish', 'ilomilo', 'Henry Saiz Remix'], ['Ale Ceberio', "Guitarras Blancas 22'", 'Cristem DJ Remix'], ['Damian Lazarus & The Ancient Moons', 'All I Need to Get High', 'Ae_ther Dreaming Dub Remix'],
  ['Fluxx & Lola', 'Romance', 'Max Moroldo vs Paul & Luke Reloaded Edit'], ['Rei', 'Tu Turrito', 'Braian Leiva Remix'], ['Juanes', 'Yerbatero', 'Reggaeton Remix'], ['Tame Impala', 'Let It Happen', 'Soulwax Remix'],
]

const PALABRA = /\b(?:extended |dub |club |house |dancehall |reggaeton |instrumental |reloaded )?(?:remix|edit|refix|rework|mix)\b/gi
const pedir = pedirJson(() => 'PAILA-medicion/1.0 ( https://github.com/epitelio-ar/PAILA )')
const palabras = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).map(loose).filter((w) => w.length > 1)
/** ¿Ese título del catálogo trae la versión pedida? (todas sus palabras) */
const trae = (titulo: string, version: string) => { const t = new Set(palabras(titulo)); return palabras(version).every((w) => t.has(w)) }

/** Discogs: ¿hay un disco de ese artista con un tema de ese título y esa versión? Devuelve el tema hallado, o ''. */
async function enDiscogs(clave: DiscogsKey, artista: string, titulo: string, version: string): Promise<string> {
  const h = { Authorization: discogsAuth(clave), 'User-Agent': 'PAILA-medicion/1.0' }
  const pedirDg = async (url: string) => { await new Promise((r) => setTimeout(r, 1200)); const r = await fetch(url, { headers: h, signal: AbortSignal.timeout(20_000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() as Promise<{ results?: { id: number }[]; tracklist?: { title: string }[] }> }
  const vistos = new Set<number>()
  // dos formas: el tema con su versión, y todo junto como lo escribiría una persona
  for (const q of [`type=release&artist=${encodeURIComponent(artista)}&track=${encodeURIComponent(`${titulo} ${version}`)}`, `type=release&q=${encodeURIComponent(`${artista} ${titulo} ${version}`)}`]) {
    const r = await pedirDg(`https://api.discogs.com/database/search?${q}&per_page=3`)
    for (const d of r.results ?? []) {
      if (vistos.has(d.id)) continue
      vistos.add(d.id)
      const disco = await pedirDg(`https://api.discogs.com/releases/${d.id}`)
      const t = (disco.tracklist ?? []).find((x) => trae(x.title, version) && loose(x.title).includes(loose(titulo)))
      if (t) return t.title
    }
  }
  return ''
}

async function soloDiscogs(salida: string | null) {
  let clave: DiscogsKey
  try { clave = JSON.parse(process.env.PAILA_MEDIR_DISCOGS ?? '') as DiscogsKey } catch { console.log('Falta la clave de Discogs (PAILA_MEDIR_DISCOGS).'); return }
  const filas: Record<string, string>[] = []
  for (const [artista, titulo, version] of CASOS) {
    const fila: Record<string, string> = { pedido: `${artista} - ${titulo} (${version})` }
    // el mensaje de error de fetch no lleva la clave (va en un encabezado), y acá solo se anota el código
    try { fila.discogs = await enDiscogs(clave, artista, titulo, version) } catch (e) { fila.discogs = `error: ${/^HTTP \d+$/.test((e as Error).message) ? (e as Error).message : 'sin respuesta'}` }
    filas.push(fila)
    console.log(JSON.stringify(fila))
  }
  console.log('en Discogs', filas.filter((x) => x.discogs && !x.discogs.startsWith('error')).length, 'de', filas.length, '· errores', filas.filter((x) => x.discogs.startsWith('error')).length)
  if (salida) fs.writeFileSync(salida, JSON.stringify(filas, null, 1))
}

async function main() {
  const conMb = process.argv.includes('--mb'), j = process.argv.indexOf('--json')
  if (process.argv.includes('--discogs')) { await soloDiscogs(j > 0 ? process.argv[j + 1] : null); return }
  const filas: Record<string, string>[] = []
  for (const [artista, titulo, version] of CASOS) {
    const fila: Record<string, string> = { pedido: `${artista} - ${titulo} (${version})` }
    const suelto = (x: string) => x.replace(/[()&]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
    // cuatro formas de escribirlo: todo suelto, pegado del nombre del archivo, sin el artista, y sin la palabra (remix, edit…)
    const formas = [['suelto', suelto(`${artista} ${titulo} ${version}`)], ['pegado', `${artista} - ${titulo} (${version})`], ['sinArtista', suelto(`${titulo} ${version}`)], ['sinPalabra', suelto(`${artista} ${titulo} ${version.replace(PALABRA, '')}`)]] as const
    for (const [forma, q] of formas) {
      const h = await buscar(q, pedir)
      const a = arribaDe(h, q, 10)
      const hay = h.tipo === 'resultados' ? [...h.temas, ...h.versiones].find((t) => trae(t.title, version) && loose(t.title).includes(loose(titulo))) : null
      fila[forma] = a?.tipo === 'tema' ? (trae(a.tema.title, version) ? 'pedido' : `ORIGINAL (${a.tema.artist} - ${a.tema.title})`) : a?.tipo === 'artista' ? `ARTISTA (${a.artista.nombre})` : a?.tipo === 'literal' ? 'tal cual' : String(a?.tipo ?? h.tipo)
      if (h.tipo === 'resultados' && h.corregido) fila[forma] += ` [corregido a: ${h.corregido}]`
      fila[`${forma}Deezer`] = hay ? `${hay.artist} - ${hay.title}` : ''
      await new Promise((r) => setTimeout(r, 500))
    }
    if (conMb) {
      const lucene = (s: string) => s.replace(/[+\-!(){}[\]^"~*?:\\/&|]/g, ' ')
      try {
        const r = await pedir(`https://musicbrainz.org/ws/2/recording?query=${encodeURIComponent(`recording:(${lucene(`${titulo} ${version}`)}) AND artist:(${lucene(artista)})`)}&limit=10&fmt=json`) as { recordings?: { title: string; disambiguation?: string }[] }
        const m = (r.recordings ?? []).find((x) => trae(`${x.title} ${x.disambiguation ?? ''}`, version))
        fila.musicbrainz = m ? m.title : ''
      } catch (e) { fila.musicbrainz = `error: ${(e as Error).message}` }
    }
    filas.push(fila)
    console.log(JSON.stringify(fila))
  }
  const cuenta = (forma: string) => { const c: Record<string, number> = {}; for (const f of filas) { const k = f[forma].split(' ')[0] === 'tal' ? 'tal cual' : f[forma].split(' ')[0]; c[k] = (c[k] ?? 0) + 1 } return c }
  console.log('suelto', cuenta('suelto'), 'pegado', cuenta('pegado'), 'sin artista', cuenta('sinArtista'), 'sin la palabra', cuenta('sinPalabra'), 'en Deezer', filas.filter((f) => f.sueltoDeezer || f.pegadoDeezer).length, conMb ? `en MusicBrainz ${filas.filter((f) => f.musicbrainz && !f.musicbrainz.startsWith('error')).length}` : '', 'de', filas.length)
  if (j > 0) fs.writeFileSync(process.argv[j + 1], JSON.stringify(filas, null, 1))
}
// medir-catalogos.ts usa los mismos casos: al importarlo no se corre la medición
if (esElCorrido(import.meta.filename, 'medir-tal-cual.ts')) void main()
