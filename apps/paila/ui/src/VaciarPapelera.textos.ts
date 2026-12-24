// Los textos de «Vaciar papelera» (VaciarPapelera.tsx), en castellano e inglés: de dónde vino cada parte, qué se pierde y la pregunta.
import type { DetallePapelera, OrigenPapelera } from '@paila/shared/types'
import type { ParteVaciar } from '@paila/shared/papelera-vaciar'
import { textos, cant, lista } from '@paila/shared/idioma'
import { n } from './format'

export const T = textos({
  vaciar: { es: 'Vaciar papelera', en: 'Empty trash' },
  intro: { es: 'Lo que borres acá se borra **para siempre**. Elegí qué partes.', en: 'What you delete here is gone **for good**. Choose which parts.' },
  cerrar: { es: 'Cerrar', en: 'Close' },
  todo: { es: 'Todo', en: 'Everything' },
  soloViejo1: { es: 'Solo lo que está en la papelera hace más de ', en: 'Only what has been in the trash for more than ' },
  soloViejo2: { es: ' días', en: ' days' },
  nadaBorrar: { es: 'No hay nada para borrar con esa elección.', en: 'Nothing to delete with that choice.' },
  // de dónde vino cada parte
  o_reemplazos: { es: 'Versiones tuyas que PAILA cambió por otra', en: 'Your versions that PAILA swapped for another one' },
  o_deshechos: { es: 'Copias nuevas de reemplazos que deshiciste', en: 'New copies from replacements you undid' },
  o_aMano: { es: 'Temas que sacaste vos', en: 'Tracks you removed yourself' },
  o_desconocido: { es: 'Cosas que PAILA no reconoce', en: "Things PAILA doesn't recognize" },
  o_repetidos: { es: 'Copias repetidas', en: 'Repeated copies' },
  o_resto: { es: 'Lo demás', en: 'Everything else' },
  s_reemplazos: { es: 'Lo que tenías antes de un reemplazo por una copia mejor o de una conversión. Mientras esté acá, ese cambio se puede deshacer.', en: 'What you had before a replacement with a better copy or a conversion. While it is here, that change can be undone.' },
  s_reemplazosIgual: { es: (k: number) => ` De ${n(k)}, el mismo sonido sigue en tu música (WAV o AIFF pasados a FLAC).`, en: (k: number) => ` For ${n(k)}, the same sound is still in your music (WAV or AIFF turned into FLAC).` },
  s_deshechos: { es: 'Llegaron para reemplazar un tema tuyo y volviste atrás. Son música: PAILA no sabe si tenés otra igual.', en: "They came to replace a track of yours and you went back. They're music: PAILA doesn't know if you have another one like them." },
  s_aMano: { es: 'Los mandaste a la papelera sin quedarte con otra copia.', en: 'You sent them to the trash without keeping another copy.' },
  s_aManoAlgunos: { es: (si: number, no: number) => `Los mandaste a la papelera. De ${n(si)} hay otro igual en tu música; de ${n(no)}, no.`, en: (si: number, no: number) => `You sent them to the trash. ${n(si)} have an identical one in your music; ${n(no)} don't.` },
  s_desconocido: { es: 'PAILA no tiene anotado qué son ni si hay otra copia en tu música (pueden venir de otra base o de un vaciado que se cortó).', en: "PAILA has no record of what they are or whether there's another copy in your music (they may come from another database or from an emptying that was cut short)." },
  s_repetidos: { es: 'De cada una queda otra copia en tu música.', en: 'Another copy of each one stays in your music.' },
  o_repetidosVersiones: { es: 'Copias repetidas y otras versiones', en: 'Repeated copies and other versions' },
  r_igual: { es: (k: number) => `De ${n(k)} queda la misma grabación en tu música.`, en: (k: number) => `${n(k)} still have the same recording in your music.` },
  // no afirma que sea otra versión: un MP3 y un FLAC de la misma grabación tampoco dan la misma huella (es el sonido decodificado)
  r_version: {
    es: (k: number) => `En ${n(k)}, lo que quedó en tu música no es el mismo archivo: puede ser el mismo tema en otro formato o calidad, o puede ser otra versión. PAILA no lo puede asegurar.`,
    en: (k: number) => `For ${n(k)}, what stayed in your music isn't the same file: it may be the same track in another format or quality, or it may be a different version. PAILA can't tell for sure.`,
  },
  r_perdida: {
    es: (k: number) => `${k === 1 ? 'De 1, la copia que quedaba ya no está' : `De ${n(k)}, la copia que quedaba ya no está`} en tu música (se borró, se movió o está en un disco desenchufado).`,
    en: (k: number) => `For ${n(k)}, the copy that stayed isn't in your music anymore (it was deleted, moved or is on an unplugged drive).`,
  },
  s_restoGeneral: { es: 'Archivos que no son música, comprimidos ya abiertos o respaldos.', en: "Files that aren't music, archives already opened or backups." },
  s_resto: { es: (l: string) => `Hay ${l}.`, en: (l: string) => `There are ${l}.` },
  d_limpieza: { es: 'archivos que no son música', en: "files that aren't music" },
  d_comprimido: { es: 'comprimidos (ZIP o RAR) que ya estaban abiertos', en: 'archives (ZIP or RAR) that were already opened' },
  d_respaldo: { es: 'respaldos de cambios de tags', en: 'backups of tag changes' },
  d_tapas: { es: 'tapas de carpeta viejas', en: 'old folder covers' },
  d_separado: { es: 'acapellas e instrumentales que separaste y deshiciste', en: 'acapellas and instrumentals you separated and undid' },
  parte: { es: (k: number, b: string) => `${cant(k, 'archivo', 'archivos')} · ${b}`, en: (k: number, b: string) => `${cant(k, 'file', 'files')} · ${b}` },
  sinCopiaParte: { es: (k: number) => ` · ${n(k)} sin otra copia`, en: (k: number) => ` · ${n(k)} with no other copy` },
  arrancaSin: { es: 'Lo que no tiene otra copia arranca sin tildar: tildalo si de verdad no lo querés.', en: "What has no other copy starts unticked: tick it if you really don't want it." },
  // lo que se pierde con lo elegido
  ojo: {
    es: (k: number) => `**Ojo: ${k === 1 ? '1 archivo no tiene' : `${n(k)} archivos no tienen`} ninguna otra copia en tu música.** ${k === 1 ? 'Si lo borrás, no vuelve' : 'Si los borrás, no vuelven'} más.`,
    en: (k: number) => `**Careful: ${k === 1 ? '1 file has' : `${n(k)} files have`} no other copy in your music.** If you delete ${k === 1 ? 'it, it never comes' : 'them, they never come'} back.`,
  },
  entreEllos: { es: (l: string) => `Son ${l}.`, en: (l: string) => `They are ${l}.` },
  c_reemplazos: { es: (k: number) => (k === 1 ? '1 versión tuya que PAILA cambió por otra' : `${n(k)} versiones tuyas que PAILA cambió por otra`), en: (k: number) => (k === 1 ? '1 version of yours that PAILA swapped for another' : `${n(k)} versions of yours that PAILA swapped for another`) },
  c_deshechos: { es: (k: number) => cant(k, 'copia nueva de un reemplazo que deshiciste', 'copias nuevas de reemplazos que deshiciste'), en: (k: number) => cant(k, 'new copy from a replacement you undid', 'new copies from replacements you undid') },
  c_aMano: { es: (k: number) => cant(k, 'tema que sacaste vos', 'temas que sacaste vos'), en: (k: number) => cant(k, 'track you removed yourself', 'tracks you removed yourself') },
  c_desconocido: { es: (k: number) => cant(k, 'archivo que PAILA no reconoce', 'archivos que PAILA no reconoce'), en: (k: number) => cant(k, "file PAILA doesn't recognize", "files PAILA doesn't recognize") },
  c_repetidos: { es: (k: number) => cant(k, 'repetido sin otra copia igual (otra versión, sin comparar o ya sin la otra)', 'repetidos sin otra copia igual (otra versión, sin comparar o ya sin la otra)'), en: (k: number) => cant(k, 'repeated track with no identical copy (another version, not compared or the other one is gone)', 'repeated tracks with no identical copy (another version, not compared or the other one is gone)') },
  c_resto: { es: (k: number) => cant(k, 'archivo más', 'archivos más'), en: (k: number) => cant(k, 'more file', 'more files') },
  historial: {
    es: (r: number, a: number) => `**${r === 1 ? '1 renglón' : `${n(r)} renglones`} del Historial** ya no ${r === 1 ? 'va' : 'van'} a poder traer de vuelta ${cant(a, 'archivo', 'archivos')}. Lo demás que se aplicó junto se puede deshacer igual.`,
    en: (r: number, a: number) => `**${r === 1 ? '1 History row' : `${n(r)} History rows`}** won't be able to bring back ${cant(a, 'file', 'files')}. Anything else applied with them can still be undone.`,
  },
  respaldos: {
    es: (k: number) => `Y se ${k === 1 ? 'borra 1 respaldo' : `borran ${n(k)} respaldos`}: deshacer los cambios de tags que ${k === 1 ? 'guardaba' : 'guardaban'} ya no va a dejar el archivo idéntico a como era.`,
    en: (k: number) => `And ${k === 1 ? '1 backup is' : `${n(k)} backups are`} deleted: undoing the tag changes ${k === 1 ? 'it' : 'they'} kept will no longer leave the file exactly as it was.`,
  },
  sinPerder: { es: 'No perdés música: de lo elegido queda otra copia o no es música.', en: "You don't lose any music: what you chose has another copy or isn't music." },
  seBorran: { es: (f: number, t: string) => `${f === 1 ? 'Se va a borrar **1 archivo**' : `Se van a borrar **${n(f)} archivos**`} y se liberan **${t}**.`, en: (f: number, t: string) => `**${cant(f, 'file', 'files')}** will be deleted and **${t}** freed up.` },
  elegiAlgo: { es: 'Tildá al menos una parte.', en: 'Tick at least one part.' },
  verTandas: { es: (k: number) => `Ver de qué día es cada cosa (${n(k)})`, en: (k: number) => `See which day each thing is from (${n(k)})` },
  masTandas: { es: (k: number) => `… y ${cant(k, 'renglón', 'renglones')} más`, en: (k: number) => `… and ${cant(k, 'more row', 'more rows')}` },
  archivos: { es: (k: number) => cant(k, 'archivo', 'archivos'), en: (k: number) => cant(k, 'file', 'files') },
  noVuelven: { es: (k: number) => ` ${k === 1 ? '1 no tiene otra copia: no vuelve' : `${n(k)} no tienen otra copia: no vuelven`} más.`, en: (k: number) => ` ${k === 1 ? "1 has no other copy: it won't come" : `${n(k)} have no other copy: they won't come`} back.` },
  borrarPreg: { es: (f: number, t: string) => `¿Borrar para siempre ${cant(f, 'archivo', 'archivos')} (${t})?`, en: (f: number, t: string) => `Delete ${cant(f, 'file', 'files')} (${t}) for good?` },
  borrando: { es: 'Borrando…', en: 'Deleting…' },
  borrar: { es: (t: string) => `Borrar ${t} para siempre`, en: (t: string) => `Delete ${t} for good` },
  cambio: { es: 'La papelera cambió mientras la mirabas: no se borra nada que no hayas visto. Mirá cómo quedó antes de seguir.', en: "The trash changed while you were looking: nothing you haven't seen gets deleted. Check how it looks now before going on." },
  verComoQuedo: { es: 'Ver cómo quedó', en: 'See how it looks now' },
})

export const NOMBRE: Record<OrigenPapelera, string> = { reemplazos: T.o_reemplazos, deshechos: T.o_deshechos, aMano: T.o_aMano, desconocido: T.o_desconocido, repetidos: T.o_repetidos, resto: T.o_resto }
export const CUALES: Record<OrigenPapelera, (k: number) => string> = { reemplazos: T.c_reemplazos, deshechos: T.c_deshechos, aMano: T.c_aMano, desconocido: T.c_desconocido, repetidos: T.c_repetidos, resto: T.c_resto }
const DETALLE: Record<DetallePapelera, string> = { limpieza: T.d_limpieza, comprimido: T.d_comprimido, respaldo: T.d_respaldo, tapas: T.d_tapas, separado: T.d_separado }

/** El nombre de cada parte: si entre los repetidos hay otras versiones, lo dice. */
export const nombreDe = (p: ParteVaciar) => (p.origen === 'repetidos' && p.otraVersion > 0 ? T.o_repetidosVersiones : NOMBRE[p.origen])

/** La pregunta de borrar, con lo que no vuelve dentro de ella (así se lee antes de «Sí, hacerlo», también en una notebook). */
export const preguntaDe = (c: { archivos: number; sinOtraCopia: number }, tam: string) => ({ texto: T.borrarPreg(c.archivos, tam), rojo: c.sinOtraCopia > 0 ? T.noVuelven(c.sinOtraCopia) : null })

/** Lo que dice abajo de cada parte: cambia con la cuenta (nunca «queda otra copia» al lado de «N sin otra copia»). */
export function subDe(p: ParteVaciar): string {
  const conCopia = p.archivos - p.sinOtraCopia
  switch (p.origen) {
    case 'reemplazos': return T.s_reemplazos + (conCopia > 0 ? T.s_reemplazosIgual(conCopia) : '')
    case 'deshechos': return T.s_deshechos
    case 'aMano': return conCopia > 0 ? T.s_aManoAlgunos(conCopia, p.sinOtraCopia) : T.s_aMano
    case 'desconocido': return T.s_desconocido
    case 'repetidos': {
      if (p.sinOtraCopia === 0) return T.s_repetidos
      const perdidas = p.sinOtraCopia - p.otraVersion
      return [conCopia > 0 && T.r_igual(conCopia), p.otraVersion > 0 && T.r_version(p.otraVersion), perdidas > 0 && T.r_perdida(perdidas)].filter(Boolean).join(' ')
    }
    case 'resto': return p.detalles.length ? T.s_resto(lista(p.detalles.map((d) => DETALLE[d]))) : T.s_restoGeneral
  }
}
