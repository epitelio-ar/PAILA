// Lo que dice la lista única y su Aplicar (core/aplicar.ts): qué va a pasar con cada renglón y por qué algo no se hizo. Salió de aplicar.ts para que no crezca.
import { textos } from '@paila/shared/idioma'

export const T = textos({
  otroLugar: { es: 'Con los nombres de ahora va a otro lugar que el que viste: revisalo de nuevo en «Ordenar todo»', en: 'With the names it has now it goes somewhere else than what you saw: check it again in "Organize everything"' },
  lugarNuevo: { es: 'Ahora va a otro lugar que el que viste: no se movió y quedó en la lista con el lugar nuevo', en: "It now goes to a different place than the one you saw: it wasn't moved, and it stays on the list with the new place" },
  yaNoVa: { es: 'Con los nombres de ahora ya no se mueve: revisalo de nuevo en «Ordenar todo»', en: "With the names it has now it doesn't move anymore: check it again in «Organize everything»" },
  espera: { es: 'Espera que contestes: otro tema iría al mismo lugar, o a uno de su disco le falta una respuesta. No se movió', en: "It's waiting for your answer: another track would go to the same place, or one from its album needs an answer. It wasn't moved" },
  noSeFue: { es: 'Iba al lugar de la copia que sale, y esa copia no se fue: no se movió', en: "It was going to take the place of the copy that leaves, and that copy didn't leave: it wasn't moved" },
  seQueda: { es: (rel: string) => `A la papelera (se queda ${rel})`, en: (rel: string) => `To the trash (${rel} stays)` },
  aPapelera: { es: 'A la papelera', en: 'To the trash' },
  mejorCopia: { es: (f: string) => `Por una copia mejor: ${f}`, en: (f: string) => `With a better copy: ${f}` },
  sinBandeja: { es: 'No hay carpeta de Bandeja', en: "There's no Inbox folder" },
  noEsMusica: { es: 'A la papelera (no es música)', en: "To the trash (it isn't music)" },
  // los restos de las carpetas viejas al Organizar (core/restos-organizar.ts), con lo que son de verdad (revisión del 13/12, M2)
  restoTildado: { es: (que: string) => `A la papelera (${que})`, en: (que: string) => `To the trash (${que})` },
  restoSinTildar: { es: (que: string) => `Sin tildar: ${que}. Quedó en la carpeta vieja y no va a la papelera si no lo tildás`, en: (que: string) => `Not ticked: ${que}. It was left in the old folder and won't go to the trash unless you tick it` },
  qSistema: { es: 'archivo que arma Windows solo', en: 'a file Windows makes on its own' },
  qTemporal: { es: 'archivo temporal o a medio bajar', en: 'a temporary or half-downloaded file' },
  qVideo: { es: 'es un video', en: "it's a video" },
  qImagen: { es: 'es una imagen', en: "it's an image" },
  qDocumento: { es: 'es un documento o texto', en: "it's a document or text" },
  qLista: { es: 'es una lista de temas (.m3u, .cue…)', en: "it's a track list (.m3u, .cue…)" },
  qOtro: { es: 'no se sabe qué es', en: "it's not clear what it is" },
  comprimido: {
    es: (k: number) => `A la papelera (ya está abierto afuera${k > 1 ? `; van sus ${k} partes` : ''})`,
    en: (k: number) => `To the trash (it's already opened outside${k > 1 ? `; all ${k} parts go` : ''})`,
  },
})
