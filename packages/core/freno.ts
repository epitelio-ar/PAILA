// Qué puede abrir ffmpeg, y nada más (E193, 23/12). ffmpeg elige el lector por lo que hay adentro del archivo, no por el nombre: un
// video raro o una lista de direcciones llamados «tema.mp3» se abrían igual, pasaban por piezas con fallas conocidas y hasta se
// conectaban a internet. Acá está la lista de los formatos y decodificadores de música y de tapas que PAILA admite; lo demás no se abre
// y se dice con su nombre («por dentro no es…»), nunca como dañado. Toda llamada a ffmpeg o ffprobe de PAILA y NAPIA
// envuelve sus argumentos con `conFreno` o `conFrenoProbe` (tests/freno-formatos.test.ts falla si aparece una que no). Si se admite un formato nuevo, se suma acá.
import { T } from './analysis/errores.textos'

/** Los contenedores (nombres de ffmpeg). `iff` es el de los DFF; `mov`, el de M4A, MP4 y 3GP. */
const MUSICA = ['mp3', 'flac', 'wav', 'w64', 'aiff', 'mov', 'aac', 'ogg', 'matroska', 'asf', 'ape', 'wv', 'tta', 'dsf', 'iff', 'amr']
/** Una imagen suelta que llega por la entrada (comparar tapas). */
const IMAGENES = ['jpeg_pipe', 'jpeg_mpf', 'mjpeg', 'png_pipe', 'gif', 'gif_pipe', 'webp_pipe', 'webp_anim', 'bmp_pipe', 'image2pipe']

/** Los decodificadores de imagen: las tapas que van adentro de un tema. */
const DEC_TAPA = ['mjpeg', 'png', 'gif', 'webp', 'webp_anim', 'bmp', 'tiff']
const DEC_AUDIO = [
  'mp3float', 'mp3', 'mp2float', 'mp2', 'mp1float', 'mp1', 'aac', 'aac_fixed', 'aac_latm', 'flac', 'alac', 'vorbis', 'libvorbis', 'opus', 'libopus',
  'speex', 'libspeex', 'wmav1', 'wmav2', 'wmapro', 'wmalossless', 'wmavoice', 'ape', 'wavpack', 'tta',
  'dsd_lsbf', 'dsd_msbf', 'dsd_lsbf_planar', 'dsd_msbf_planar', 'dst', 'amrnb', 'amrwb', 'libopencore_amrnb', 'libopencore_amrwb',
  // el sonido de los videos de los sets, y lo que puede venir adentro de un WAV o un AIFF
  'ac3', 'eac3', 'dca', 'truehd', 'mlp', 'gsm_ms', 'adpcm_ms', 'adpcm_ima_wav', 'adpcm_ima_qt', 'pcm_alaw', 'pcm_mulaw', 'pcm_s8', 'pcm_u8',
  ...['s16', 's24', 's32', 's64', 'f32', 'f64'].flatMap((x) => [`pcm_${x}le`, `pcm_${x}be`]),
]
/**
 * Solo para ffprobe, que abre todas las pistas y se niega a leer el archivo si no puede con una (ffmpeg, en cambio, deja quieta la que
 * no puede): los textos (capítulos, letras, subtítulos) y, solo en los que se llaman como un video, el video. PAILA no mira el video:
 * nada más necesita que ffprobe lo acepte. Para admitir uno nuevo: el contenedor en MUSICA, la extensión y el decodificador acá.
 * Lo que igual traiga una pista que no está acá (un video con nombre de música, una tapa en otro formato de imagen) no se pierde ni
 * abre nada de más: se lee solo su sonido (core/sonda.ts).
 */
const DEC_TEXTO = ['mov_text', 'text', 'subrip', 'srt', 'ass', 'ssa', 'webvtt', 'dvdsub', 'pgssub', 'dvbsub']
/** El de los que se escanean como música y pueden traer video. */
const DEC_VIDEO = ['h264', 'hevc', 'vp8', 'vp9', 'av1', 'libdav1d', 'libaom-av1', 'mpeg4', 'theora']
const CON_VIDEO = /\.(?:webm|mka|m4a)$/i
/** Y el de los que solo se eligen a mano para un set: además, lo que graban cámaras y celulares viejos y lo que trae un DVD o un Blu-ray. */
const DEC_VIDEO_SETS = [...DEC_VIDEO, 'h263', 'mpeg1video', 'mpeg2video', 'msmpeg4', 'wmv3', 'vc1', 'prores', 'dvvideo', 'dnxhd']
const VIDEO_SETS = /\.(?:mp4|m4v|mov|mkv|3gp|ogv)$/i

const lista = (formatos: string[], dec: string[]) =>
  ['-protocol_whitelist', 'file,pipe,fd', '-format_whitelist', formatos.join(','), '-codec_whitelist', dec.join(',')]
const ENTRADA = lista(MUSICA, [...DEC_AUDIO, ...DEC_TAPA])
const ENTRADA_IMAGEN = lista(IMAGENES, DEC_TAPA)
const ENTRADA_FFPROBE = lista(MUSICA, [...DEC_AUDIO, ...DEC_TAPA, ...DEC_TEXTO])
const ENTRADA_FFPROBE_VIDEO = lista(MUSICA, [...DEC_AUDIO, ...DEC_TAPA, ...DEC_TEXTO, ...DEC_VIDEO])
const ENTRADA_FFPROBE_SETS = lista(MUSICA, [...DEC_AUDIO, ...DEC_TAPA, ...DEC_TEXTO, ...DEC_VIDEO_SETS])
const ENTRADA_SONIDO = ['-protocol_whitelist', 'pipe,fd', '-format_whitelist', 'matroska', '-codec_whitelist', DEC_AUDIO.join(',')]

/**
 * ¿Esta entrada son muestras que arma PAILA y le pasa a ffmpeg por su entrada (`-f f32le … -i -`)? No son un archivo de nadie. Entre el
 * `-f` y el `-i` solo puede haber opciones con su valor: si hay un nombre suelto, ese `-f` era de una salida anterior.
 */
function muestrasPropias(antes: readonly string[], entrada: string): boolean {
  const f = antes.lastIndexOf('-f'), resto = antes.slice(f + 2)
  return f >= 0 && antes[f + 1] === 'f32le' && (entrada === '-' || entrada === 'pipe:0') && resto.length % 2 === 0 && resto.every((x, k) => k % 2 === 1 || x.startsWith('-'))
}

/** Los argumentos de ffmpeg con el freno adelante de cada entrada, salvo las muestras que arma PAILA. */
export function conFreno(args: readonly string[], imagen = false): string[] {
  const out: string[] = []
  let desde = 0
  args.forEach((a, i) => {
    if (a === '-i') {
      if (!muestrasPropias(args.slice(desde, i), args[i + 1])) out.push(...(imagen ? ENTRADA_IMAGEN : ENTRADA))
      desde = i + 2
    }
    out.push(a)
  })
  return out
}

/**
 * Los argumentos de ffprobe, con el freno. Sin archivo es el segundo intento (core/sonda.ts): lee por su entrada el sonido que ffmpeg
 * ya separó de lo demás (un MKA que arma PAILA), con los decodificadores de sonido solos y sin poder abrir ningún archivo.
 */
export const conFrenoProbe = (args: readonly string[], file: string | null): string[] =>
  file == null ? [...ENTRADA_SONIDO, ...args, '-i', 'pipe:0']
    : [...(VIDEO_SETS.test(file) ? ENTRADA_FFPROBE_SETS : CON_VIDEO.test(file) ? ENTRADA_FFPROBE_VIDEO : ENTRADA_FFPROBE), ...args, file]

/** ¿ffprobe se negó por una pista que no pudo abrir, y no por el formato del archivo? Entonces vale leer solo el sonido. */
export const porUnaPista = (stderr: string): boolean => !/Format not on whitelist/.test(stderr) && /Codec \([^)]*\) not on whitelist/.test(stderr)

/** ¿Lo que dijo ffmpeg (o ffprobe) al fallar es que el freno no lo dejó abrirlo? Que haya dejado quieta una pista de video no cuenta. */
export function frenado(stderr: string): boolean {
  if (/Format not on whitelist/.test(stderr)) return true
  const dec = stderr.lastIndexOf(') not on whitelist')
  return dec >= 0 && (/while opening decoder/.test(stderr) || !/\n[^\n]*\S/.test(stderr.slice(dec).replace(/\n\s*Last message repeated[^\n]*/g, '').trim()))
}

/** Por qué falló, para mostrar: si lo frenó PAILA, eso; si no, el último renglón de lo que dijo (o `otro` si no dijo nada). */
export const motivo = (stderr: string, otro = ''): string => (frenado(stderr) ? T.noAbre : stderr.trim().split(/\r?\n/).pop()?.trim() || otro)
