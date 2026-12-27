// Los errores de leer el audio que se ven (y se guardan con el tema, en el idioma de ese momento), en castellano y en
// inglés (ver @paila/shared/idioma). Los usan analyze.ts, gridscan.ts, silence.ts y setprint.ts; nadie compara el texto.
// Los mensajes técnicos que llegan de ffmpeg, ffprobe o Windows ("Invalid data found…", "JS heap out of memory") no son de
// ningún idioma de PAILA: `errorLegible` los pasa a uno de estos pares antes de guardarlos (V44, 13/12), así se leen en el
// idioma de la app y cambian con él (core/textosidioma.ts).
import { enCadaIdioma, enEsteIdioma, idioma, textos, type Idioma } from '@paila/shared/idioma'

export const T = textos({
  // código 0 es «terminó bien»: si igual no salió nada, lo que pasa es que adentro no hay audio (26/12: decía «terminó con código 0»)
  ffmpegCodigo: { es: (code: number | null) => (code === 0 ? 'No tiene audio para escuchar' : `ffmpeg terminó con código ${code}`), en: (code: number | null) => (code === 0 ? 'It has no audio to listen to' : `ffmpeg ended with code ${code}`) },
  noSeLeyo: { es: 'No se pudo leer el audio', en: "Couldn't read the audio" },
  sinMemoria: { es: 'se quedó sin memoria (pasa con archivos muy largos)', en: 'it ran out of memory (it happens with very long files)' },
  danado: { es: (d: string) => `el archivo está dañado o incompleto (${d})`, en: (d: string) => `the file is damaged or incomplete (${d})` },
  noAbre: { es: 'no se pudo leer: por dentro no es un formato de música que PAILA abra', en: "couldn't be read: inside, it isn't a music format PAILA opens" },
  noEsta: { es: 'el archivo ya no está en su lugar', en: 'the file is no longer where it was' },
  baseOcupada: { es: 'los datos de PAILA estaban ocupados', en: "PAILA's data was busy" },
  enUso: { es: 'Windows no dejó abrirlo (está en uso o sin permiso)', en: "Windows didn't let it be opened (it's in use or there's no permission)" },
})

/** Lo que dice ffmpeg cuando el archivo no es audio que se pueda leer (o le falta un pedazo). */
const DANADO = /invalid data found|invalid argument|header missing|could not find codec parameters|failed to read frame size|end of file|moov atom not found|invalid frame header|error opening input/i

// «Is a directory»: en su lugar hay una carpeta (lo dice el ffmpeg de Mac; el de Windows, «Permission denied»)
const NO_ESTA = /\bENOENT\b|no such file or directory|: is a directory/i
const EN_USO = /\b(?:EBUSY|EACCES|EPERM)\b|permission denied|resource busy/i
/** ¿El mensaje dice que ahora no se llega al archivo (ya no está, o alguien lo tiene tomado)? No dice nada de lo que hay adentro. */
export const sinAcceso = (msg: string): boolean => NO_ESTA.test(msg) || EN_USO.test(msg)

/**
 * ¿Lo que dijo ffmpeg (o ffprobe, con `deFfprobe`) al fallar es que el freno no lo dejó abrirlo? ffmpeg lo dice cuando le niegan la
 * pista que le pidieron («Error while opening decoder»). Cuando deja quieta una que nadie le pidió (el video o una tapa rara al lado
 * del sonido) avisa lo mismo y sigue: si después se cae sin decir nada más, no fue el freno. Hasta la 1.1.14 alcanzaba con que el
 * aviso fuera lo último que dijo, y esa caída se leía como «no es música» (tests/freno-caida.test.ts). ffprobe sí calla después:
 * abre todas las pistas y, si el freno le niega una, ese aviso es lo último.
 */
export function frenado(stderr: string, deFfprobe = false): boolean {
  if (/Format not on whitelist/.test(stderr)) return true
  const dec = stderr.lastIndexOf(') not on whitelist')
  if (dec < 0) return false
  if (/while opening decoder/.test(stderr)) return true
  return deFfprobe && !/\n[^\n]*\S/.test(stderr.slice(dec).replace(/\n\s*Last message repeated[^\n]*/g, '').trim())
}

/** Un renglón de lo que dijo ffmpeg que no es un motivo: el aviso de una pista que el freno dejó quieta, o que repitió lo anterior. */
export const noEsMotivo = (renglon: string): boolean => /\) not on whitelist|Last message repeated \d+ times/.test(renglon)

/** Un mensaje técnico, como un texto de PAILA en el idioma `i`; si no se reconoce, queda como está. */
export function errorLegible(msg: string, i: Idioma = idioma()): string {
  const par = (f: () => string) => enCadaIdioma(f)[i]
  // ya es un texto de PAILA (en cualquiera de los dos idiomas): solo se pasa al pedido
  const ya = enEsteIdioma(msg, i)
  if (ya !== msg || enEsteIdioma(msg, i === 'es' ? 'en' : 'es') !== msg) return ya
  if (/heap out of memory|reaching memory limit|ERR_WORKER_OUT_OF_MEMORY/i.test(msg)) return par(() => T.sinMemoria)
  if (NO_ESTA.test(msg)) return par(() => T.noEsta)
  if (EN_USO.test(msg)) return par(() => T.enUso)
  if (/database is locked/i.test(msg)) return par(() => T.baseOcupada)
  // PAILA no lo dejó abrir (core/freno.ts): no está dañado. Con el mismo criterio que el freno: el aviso solo no alcanza
  if (frenado(msg)) return par(() => T.noAbre)
  if (DANADO.test(msg)) {
    // el detalle, sin la ruta del archivo (ffmpeg la repite al principio: "C:\…\x.mp3: Invalid data found…")
    const d = msg.split('\n').pop()!.replace(/^.*?\.[a-z0-9]{2,5}:\s*/i, '').replace(/^\[[^\]]*\]\s*/, '').trim().slice(0, 120)
    return par(() => T.danado(d || msg))
  }
  return msg
}
