// Notas de uso: lo que una persona anota mientras usa PAILA ("esto me resultó raro"). Una línea por nota en
// notas-de-uso/AAAA-MM-DD.jsonl (hora, pantalla, últimas pantallas y texto) y, al lado, la captura de la ventana en PNG.
// Todo queda en la carpeta de datos de esta PC. Solo sale si la persona la manda: se abre el mail o GitHub ya escrito y ella aprieta enviar.
import fs from 'node:fs'
import path from 'node:path'
import type { NotaDeUso, NotaNueva } from '@paila/shared/types'

export const CARPETA_NOTAS = 'notas-de-uso'
const MAX_ACCIONES = 5

const dos = (n: number) => String(n).padStart(2, '0')
/** AAAA-MM-DD y AAAA-MM-DDTHH:MM:SS en hora local (así se lee el archivo sin pensar en husos). */
export function fechaLocal(d: Date) { return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}` }
export function horaLocal(d: Date) { return `${fechaLocal(d)}T${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}` }

/** Guarda la nota (y la captura, si hay). `carpeta` es la carpeta de notas, no la de datos. */
export function guardarNota(carpeta: string, n: NotaNueva, png: Buffer | null, ahora = new Date()): NotaDeUso {
  fs.mkdirSync(carpeta, { recursive: true })
  const hora = horaLocal(ahora)
  let captura: string | null = null
  if (png?.length) {
    captura = `${fechaLocal(ahora)}_${hora.slice(11).replace(/:/g, '')}.png`
    fs.writeFileSync(path.join(carpeta, captura), png)
  }
  const nota: NotaDeUso = { hora, pantalla: n.pantalla, acciones: n.acciones.slice(-MAX_ACCIONES), texto: n.texto.trim(), captura }
  fs.appendFileSync(path.join(carpeta, `${fechaLocal(ahora)}.jsonl`), JSON.stringify(nota) + '\n')
  return nota
}

/** Todas las notas, la más nueva primero. Una línea rota se salta: no tira abajo la lista. */
export function listarNotas(carpeta: string): NotaDeUso[] {
  if (!fs.existsSync(carpeta)) return []
  const out: NotaDeUso[] = []
  for (const f of fs.readdirSync(carpeta).filter((x) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(x))) {
    for (const linea of fs.readFileSync(path.join(carpeta, f), 'utf8').split('\n')) {
      if (!linea.trim()) continue
      try { const n = JSON.parse(linea) as NotaDeUso; if (typeof n.texto === 'string' && typeof n.hora === 'string') out.push(n) } catch { /* línea a medio escribir */ }
    }
  }
  return out.sort((a, b) => b.hora.localeCompare(a.hora))
}

export const REPO_PEDIDOS = 'https://github.com/epitelio-ar/PAILA'
export const MAIL_PEDIDOS = 'epitelio.ar@gmail.com'
/** La plantilla de GitHub (.github/ISSUE_TEMPLATE/opinion.yml) y el id de su campo: sin plantilla, GitHub puede perder el texto. */
export const PLANTILLA_OPINION = 'opinion.yml'
export const CAMPO_OPINION = 'opinion'
/** Hasta dónde llega un enlace sin que el navegador o el programa de mail lo corten (Windows es el más justo con mailto). */
const MAX_URL = { github: 6000, mail: 1800 }
const AVISO_RECORTE = '… (nota recortada: era muy larga)'

/**
 * El pedido ya escrito para mandar una nota a quien hace PAILA: título y cuerpo con la nota, la pantalla y la versión.
 * Nada más (ni rutas, ni nombres de tus temas, ni la captura). Se abre en GitHub o en el mail; mandarlo lo decide la persona.
 */
export function armarPedido(n: NotaDeUso, version: string, via: 'github' | 'mail' = 'github'): { titulo: string; cuerpo: string; url: string } {
  // por letras enteras: cortar un emoji por la mitad hace fallar encodeURIComponent
  const primera = [...n.texto.split('\n')[0].trim()]
  const titulo = `[${n.pantalla}] ${primera.length > 70 ? primera.slice(0, 67).join('') + '…' : primera.join('')}`
  const armar = (texto: string) => {
    const cuerpo = `${texto}\n\n---\nPantalla: ${n.pantalla}\nVersión de PAILA: ${version}`
    const url = via === 'github'
      ? `${REPO_PEDIDOS}/issues/new?template=${PLANTILLA_OPINION}&title=${encodeURIComponent(titulo)}&${CAMPO_OPINION}=${encodeURIComponent(cuerpo)}`
      : `mailto:${MAIL_PEDIDOS}?subject=${encodeURIComponent(`PAILA: ${titulo}`)}&body=${encodeURIComponent(cuerpo)}`
    return { titulo, cuerpo, url }
  }
  const entera = armar(n.texto)
  if (entera.url.length <= MAX_URL[via]) return entera
  // muy larga: entra lo que se pueda y el borrador avisa (la nota completa sigue guardada en la PC)
  const letras = [...n.texto]
  let desde = 0, hasta = letras.length
  while (desde < hasta) {
    const medio = Math.ceil((desde + hasta) / 2)
    if (armar(letras.slice(0, medio).join('') + AVISO_RECORTE).url.length <= MAX_URL[via]) desde = medio
    else hasta = medio - 1
  }
  return armar(letras.slice(0, desde).join('') + AVISO_RECORTE)
}
