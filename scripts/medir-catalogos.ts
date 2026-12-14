// Mide qué catálogos abiertos (sin clave ni cuenta) tienen la música que no está publicada como siempre: edits, remixes de DJ,
// bootlegs. Usa los mismos 34 casos de scripts/medir-tal-cual.ts (DECISIONES 12/12 M y 13/12) y pregunta por la forma documentada
// de cada servicio, despacio: iTunes (Apple), Audius, hearthis.at y Mixcloud. Un caso cuenta como hallado si algún resultado trae
// el título y todas las palabras de la versión («Soulwax Remix»), y el artista aparece en el resultado.
//   node scripts/run-ts.mjs scripts/medir-catalogos.ts [--json salida.json] [--solo itunes,audius]
import fs from 'node:fs'
import { loose } from '@paila/core/names'
import { CASOS } from './medir-tal-cual'

const UA = 'PAILA-medicion/1.0'
const palabras = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).map(loose).filter((w) => w.length > 1)
const trae = (texto: string, pedido: string) => { const t = new Set(palabras(texto)); return palabras(pedido).every((w) => t.has(w)) }
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function json(url: string): Promise<unknown> {
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(20_000) })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.json()
}
type Hallado = { titulo: string; quien: string }
/** Cada servicio: cada cuánto se le pregunta (ms) y cómo se le busca un texto. */
const SERVICIOS: Record<string, { cada: number; buscar: (q: string) => Promise<Hallado[]> }> = {
  itunes: { cada: 3200, buscar: async (q) => ((await json(`https://itunes.apple.com/search?media=music&entity=song&limit=25&term=${encodeURIComponent(q)}`)) as { results?: { trackName?: string; artistName?: string }[] }).results?.map((x) => ({ titulo: x.trackName ?? '', quien: x.artistName ?? '' })) ?? [] },
  audius: { cada: 1200, buscar: async (q) => ((await json(`https://api.audius.co/v1/tracks/search?app_name=PAILA-medicion&query=${encodeURIComponent(q)}`)) as { data?: { title?: string; user?: { name?: string } }[] }).data?.map((x) => ({ titulo: x.title ?? '', quien: x.user?.name ?? '' })) ?? [] },
  hearthis: { cada: 1500, buscar: async (q) => { const r = await json(`https://api-v2.hearthis.at/search?t=${encodeURIComponent(q)}&page=1&count=20`); return (Array.isArray(r) ? r as { title?: string; user?: { username?: string } }[] : []).map((x) => ({ titulo: x.title ?? '', quien: x.user?.username ?? '' })) } },
  mixcloud: { cada: 1200, buscar: async (q) => ((await json(`https://api.mixcloud.com/search/?type=cloudcast&limit=20&q=${encodeURIComponent(q)}`)) as { data?: { name?: string; user?: { name?: string } }[] }).data?.map((x) => ({ titulo: x.name ?? '', quien: x.user?.name ?? '' })) ?? [] },
}

async function main() {
  const j = process.argv.indexOf('--json'), s = process.argv.indexOf('--solo')
  const cuales = s > 0 ? process.argv[s + 1].split(',') : Object.keys(SERVICIOS)
  const filas: Record<string, string>[] = CASOS.map(([a, t, v]) => ({ pedido: `${a} - ${t} (${v})` }))
  for (const nombre of cuales) {
    const sv = SERVICIOS[nombre]
    let tardo = 0, pedidos = 0
    for (const [i, [artista, titulo, version]] of CASOS.entries()) {
      const principal = palabras(artista)[0] ?? ''
      let hallado = ''
      try {
        for (const q of [`${artista} ${titulo} ${version}`, `${titulo} ${version}`]) {
          await dormir(sv.cada)
          const a = Date.now(), rs = await sv.buscar(q.replace(/[()&]/g, ' ').replace(/\s+/g, ' ').trim())
          tardo += Date.now() - a; pedidos++
          // en los sitios donde sube cualquiera, el artista suele ir en el título
          const h = rs.find((x) => trae(x.titulo, version) && loose(x.titulo).includes(loose(titulo)) && palabras(`${x.titulo} ${x.quien}`).includes(principal))
          if (h) { hallado = `${h.quien} · ${h.titulo}`; break }
        }
      } catch (e) { hallado = `error: ${(e as Error).message.slice(0, 40)}` }
      filas[i][nombre] = hallado
    }
    const n = filas.filter((f) => f[nombre] && !f[nombre].startsWith('error')).length, err = filas.filter((f) => f[nombre]?.startsWith('error')).length
    console.log(`${nombre}: ${n} de ${CASOS.length} · errores ${err} · ${pedidos ? Math.round(tardo / pedidos) : 0} ms por pedido`)
  }
  if (j > 0) fs.writeFileSync(process.argv[j + 1], JSON.stringify(filas, null, 1))
}
void main()
