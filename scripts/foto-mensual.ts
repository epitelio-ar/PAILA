// `npm run foto-mensual`: la foto del mes de la colección (D214), solo números, sacada de una COPIA de la base (mientras no salgan
// versiones nuevas, la app no la saca sola). Copia la base a una carpeta temporal, la abre en solo lectura, saca la foto
// (core/foto-mensual.ts), la guarda como AAAA-MM.json en la carpeta de fotos y borra la copia. No pisa una foto que ya está.
//
//   npm run foto-mensual -- --destino <carpeta>   la base de esta PC (o PAILA_USER_DATA) → <carpeta>\AAAA-MM.json
//   npm run foto-mensual                          lo mismo, en la carpeta de la variable PAILA_FOTOS (sin ninguna de las dos, no corre)
//   npm run foto-mensual -- --base <paila.db>     otra base
//   npm run foto-mensual -- --de-nuevo            pisa la foto del mes si ya estaba
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fotoMensual, type FotoMensual } from '@paila/core/foto-mensual'
import { abrirCopia, guardarFoto, FotoYaEsta } from '@paila/core/foto-mensual-guardar'

const arg = (nombre: string) => { const i = process.argv.indexOf(nombre); return i > 0 ? process.argv[i + 1] : undefined }
const datos = process.env.PAILA_USER_DATA ?? path.join(process.env.APPDATA ?? os.homedir(), 'PAILA')
const base = arg('--base') ?? path.join(datos, 'paila.db')
const destino = arg('--destino') ?? process.env.PAILA_FOTOS
if (!destino) { console.error('¿Dónde guardo la foto? Pasá --destino <carpeta> o poné la carpeta en la variable PAILA_FOTOS.'); process.exit(2) }
const deNuevo = process.argv.includes('--de-nuevo')

const mil = (x: number) => Math.round(x).toLocaleString('es-AR')
const gb = (b: number) => `${(b / 1e9).toLocaleString('es-AR', { maximumFractionDigits: 1 })} GB`

/** Diez renglones en castellano simple. */
function resumen(f: FotoMensual, archivo: string): string[] {
  const c = f.coleccion, m = f.cambios.mes, t = f.cambios.total
  const formatos = Object.entries(c.porFormato).sort((a, b) => b[1].temas - a[1].temas).slice(0, 4).map(([k, v]) => `${k} ${mil(v.temas)}`).join(', ')
  const nota = (k: string) => mil(c.porNota[k]?.temas ?? 0)
  return [
    `Foto de ${f.mes} guardada en ${archivo}`,
    `Tu Música: ${mil(c.temas)} temas, ${mil(c.segundos / 3600)} horas, ${gb(c.bytes)}. Formatos: ${formatos}.`,
    `Calidad: A+ ${nota('A+')} · A ${nota('A')} · B ${nota('B')} · C ${nota('C')} · D ${nota('D')} · F ${nota('F')} · sin nota ${nota('sinNota')}.`,
    `Les falta: artista ${mil(c.sinArtista)}, título ${mil(c.sinTitulo)}, año ${mil(c.sinAnio)}, género ${mil(c.sinGenero)}. Géneros distintos: ${mil(c.generos.distintos)}.`,
    `Internet: ${mil(f.internet.conNombreOficial)} con nombre oficial (${mil(f.internet.sospechosos)} de disco sospechoso), ${mil(f.internet.porSonido)} reconocidos por el sonido.`,
    f.repetidos ? `Repetidos: ${mil(f.repetidos.copias)} copias de más (${gb(f.repetidos.bytes)}) y ${mil(f.repetidos.aDecidir)} grupos para decidir vos; buscados el ${f.repetidos.buscadosEl.slice(0, 10)}.` : 'Repetidos: nunca se buscaron.',
    `Este mes: tags en ${mil(m.tags.hechos)} temas, ${mil(m.carpetas.movidos)} a su carpeta, ${mil(m.reemplazos.hechos)} copias mejores, ${mil(m.papelera.hechos)} a la papelera, ${mil(m.bandeja.hechos)} desde la Bandeja.`,
    `Desde siempre: tags en ${mil(t.tags.hechos)} temas, ${mil(t.carpetas.movidos)} a su carpeta, ${mil(t.reemplazos.hechos)} copias mejores, ${mil(t.papelera.hechos)} a la papelera, ${mil(t.bandeja.hechos)} desde la Bandeja.`,
    `Lo deshecho (desde siempre): tags de ${mil(t.tags.deshechos)} temas, ${mil(t.carpetas.deshechos)} movimientos, ${mil(t.reemplazos.deshechos)} reemplazos, ${mil(t.papelera.deshechos)} recuperados de la papelera.`,
    `Playlists: ${mil(f.playlists.total)}. Para DJ: ${mil(f.dj.conBpm)} con BPM, ${mil(f.dj.conTono)} con tono, ${mil(f.dj.conGrilla)} con grilla.`,
  ]
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-foto-'))
let salida = 0
try {
  const db = abrirCopia(base, tmp)
  let foto: FotoMensual
  try { foto = fotoMensual(db) } finally { db.close() }
  const archivo = guardarFoto(destino, foto, deNuevo)
  for (const r of resumen(foto, archivo)) console.log(r)
} catch (e) {
  console.error(e instanceof FotoYaEsta || e instanceof Error ? e.message : String(e))
  salida = e instanceof FotoYaEsta ? 3 : 1
} finally {
  fs.rmSync(tmp, { recursive: true, force: true })
}
process.exitCode = salida
