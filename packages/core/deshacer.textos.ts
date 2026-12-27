// Los textos de deshacer por partes (core/deshacer-plan.ts, core/deshacer-hacer.ts), en castellano y en inglés: qué más vuelve y por
// qué, y qué no se puede. Se muestran ANTES de deshacer. Las claves son los motivos del plan.
import { cant, num, textos } from '@paila/shared/idioma'

const t = (n: number) => cant(n, 'tema', 'temas'), e = (n: number) => cant(n, 'track', 'tracks')
const s = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios)

/** «También vuelve…»: por qué algo que no se pidió tiene que volver igual. `n`: cuántos cambios son. */
export const TAMBIEN = textos({
  mismo: {
    es: (n: number) => `También ${s(n, 'vuelve un cambio más nuevo', `vuelven ${num(n)} cambios más nuevos`)} de lo mismo: se deshace de lo último a lo primero`,
    en: (n: number) => `${s(n, 'A newer change', `${num(n)} newer changes`)} to the same thing also ${s(n, 'goes', 'go')} back: the latest is undone first`,
  },
  copia: {
    es: (n: number) => `También ${s(n, 'vuelve el archivo de antes de 1 tema', `vuelven los archivos de antes de ${t(n)}`)}: después se ${s(n, 'cambió', 'cambiaron')} por otro (una copia mejor, una conversión o un recorte)`,
    en: (n: number) => `The previous ${s(n, 'file of 1 track', `files of ${e(n)}`)} also ${s(n, 'comes', 'come')} back: ${s(n, 'it was', 'they were')} swapped later (a better copy, a conversion or a trim)`,
  },
  sobreCopia: {
    es: (n: number) => `También ${s(n, 'vuelve 1 cambio', `vuelven ${num(n)} cambios`)} que se ${s(n, 'hizo', 'hicieron')} sobre la copia nueva`,
    en: (n: number) => `${s(n, '1 change', `${num(n)} changes`)} made on the new copy also ${s(n, 'goes', 'go')} back`,
  },
  papelera: {
    es: (n: number) => `También ${s(n, 'sale 1 tema', `salen ${t(n)}`)} de la papelera: ${s(n, 'se mandó', 'se mandaron')} ahí después`,
    en: (n: number) => `${e(n)} also ${s(n, 'comes', 'come')} out of the trash: ${s(n, 'it was', 'they were')} sent there later`,
  },
  movido: {
    es: (n: number) => `También ${s(n, 'vuelve a su carpeta 1 tema', `vuelven a su carpeta ${t(n)}`)}: ${s(n, 'se movió', 'se movieron')} después, y eso toca lo que vas a deshacer`,
    en: (n: number) => `${e(n)} also ${s(n, 'goes', 'go')} back to ${s(n, 'its', 'their')} folder: ${s(n, 'it was', 'they were')} moved later, and that touches what you're undoing`,
  },
  nombre: {
    es: (n: number) => `También ${s(n, 'vuelve 1 nombre', `vuelven ${num(n)} nombres`)} de archivo: se ${s(n, 'cambió', 'cambiaron')} después de mover`,
    en: (n: number) => `${s(n, '1 file name', `${num(n)} file names`)} also ${s(n, 'goes', 'go')} back: changed after moving`,
  },
  tapaCarpeta: {
    es: (n: number) => `También ${s(n, 'vuelve 1 tapa', `vuelven ${num(n)} tapas`)} de carpeta (cover.jpg): se ${s(n, 'puso', 'pusieron')} en la carpeta nueva`,
    en: (n: number) => `${s(n, '1 folder cover', `${num(n)} folder covers`)} (cover.jpg) also ${s(n, 'goes', 'go')} back: added in the new folder`,
  },
  extension: {
    es: (n: number) => `También ${s(n, 'vuelve 1 dato', `vuelven ${num(n)} datos`)} de adentro del archivo: con la extensión de antes no se ${s(n, 'podría', 'podrían')} volver a escribir`,
    en: (n: number) => `${s(n, '1 detail', `${num(n)} details`)} inside the file also ${s(n, 'goes', 'go')} back: with the old extension ${s(n, "it couldn't", "they couldn't")} be written again`,
  },
  serato: {
    es: () => 'También vuelven el BPM, el tono y las marcas de Serato de la misma tanda: van juntos adentro del archivo',
    en: () => 'The BPM, key and Serato marks from the same batch also go back: they go together inside the file',
  },
  lugar: {
    es: (n: number) => `También ${s(n, 'vuelve 1 cambio', `vuelven ${num(n)} cambios`)} de otro archivo que hoy ocupa ese lugar`,
    en: (n: number) => `${s(n, '1 change', `${num(n)} changes`)} to another file that now takes that place also ${s(n, 'goes', 'go')} back`,
  },
  acompana: {
    es: (n: number) => `También ${s(n, 'vuelve 1 archivo que acompaña', `vuelven ${num(n)} archivos que acompañan`)} al disco (tapas, .cue, letras)`,
    en: (n: number) => `${s(n, '1 file that goes', `${num(n)} files that go`)} with the album also ${s(n, 'goes', 'go')} back (covers, .cue, lyrics)`,
  },
  disco: {
    es: (n: number) => `También ${s(n, 'vuelve 1 tema', `vuelven ${t(n)}`)} del mismo disco: lo que lo acompaña no se separa`,
    en: (n: number) => `${e(n)} from the same album also ${s(n, 'goes', 'go')} back: what goes with it isn't split`,
  },
  partes: {
    es: () => 'También vuelven las otras partes del mismo comprimido: sueltas no sirven',
    en: () => "The other parts of the same archive also come back: they're no use on their own",
  },
  vacias: {
    es: (n: number) => `También ${s(n, 'vuelve 1 carpeta vacía', `vuelven ${num(n)} carpetas vacías`)} que se ${s(n, 'había', 'habían')} sacado`,
    en: (n: number) => `${s(n, '1 empty folder', `${num(n)} empty folders`)} that had been removed also ${s(n, 'comes', 'come')} back`,
  },
})
export type MotivoTambien = keyof typeof TAMBIEN

/** Lo pedido que no se puede: queda como está. */
export const NO = textos({
  sinDisco: { es: 'El disco no está conectado', en: "The drive isn't connected" },
  noEsta: { es: 'PAILA no encuentra el archivo', en: "PAILA can't find the file" },
  suyo: { es: 'Lo cambiaste después: queda como lo dejaste vos', en: 'You changed it afterwards: it stays the way you left it' },
  movido: { es: 'Lo moviste o le cambiaste el nombre después: queda donde está', en: 'You moved or renamed it afterwards: it stays where it is' },
  ocupado: { es: 'En su lugar de antes hay otro archivo, y PAILA no pisa nada', en: "There's another file in its old place, and PAILA never overwrites anything" },
  frenado: { es: 'Antes tendría que volver otra cosa que no se puede deshacer', en: "Something else would have to go back first, and it can't be undone" },
})
export type MotivoNo = keyof typeof NO

/** Se deshace igual, y algo que hizo la persona se va a la papelera de PAILA con eso (core/deshacer-avisos.ts). */
export const PAPELERA = textos({
  copia: {
    es: (n: number) => `${s(n, 'Cambiaste 1 copia nueva', `Cambiaste ${num(n)} copias nuevas`)} después de que PAILA ${s(n, 'la puso: va', 'las puso: van')} a la papelera con tus cambios, y ${s(n, 'vuelve el archivo', 'vuelven los archivos')} de antes`,
    en: (n: number) => `You changed ${s(n, '1 new copy', `${num(n)} new copies`)} after PAILA put ${s(n, 'it in: it goes', 'them in: they go')} to the trash with your changes, and the previous ${s(n, 'file comes', 'files come')} back`,
  },
  tapa: {
    es: (n: number) => `${s(n, 'Va a la papelera el cover.jpg que pusiste', `Van a la papelera los cover.jpg que pusiste en ${num(n)} carpetas`)}: la carpeta vuelve a como estaba`,
    en: (n: number) => `${s(n, 'The cover.jpg you added goes', `The cover.jpg files you added to ${num(n)} folders go`)} to the trash: the folder goes back to how it was`,
  },
})
export type MotivoPapelera = keyof typeof PAPELERA

export const X = textos({
  noEsta: { es: 'Eso ya no está en el Historial, o ya se deshizo', en: "That's no longer in the History, or it was already undone" },
  espera: { es: (name: string) => `No se tocó: antes tenía que volver «${name}», y no pudo`, en: (name: string) => `Not touched: «${name}» had to go back first, and it couldn't` },
})
