// Los motivos del módulo que contesta «¿son el mismo?» (core/identidad), en castellano y en inglés. Son frases fijas, sin datos
// adentro: quedan guardadas con los grupos de Duplicados y se leen en el idioma de ahora (core/duplicates.textos.ts).
import { textos } from '@paila/shared/idioma'

export const T = textos({
  // el mismo
  exacto: { es: 'el mismo sonido exacto', en: 'the exact same sound' },
  igual: { es: 'suenan igual y duran lo mismo', en: 'they sound the same and are the same length' },
  codigo: { es: 'mismo código de grabación y mismo sonido', en: 'same recording code and same sound' },
  // otra versión
  lugares: { es: 'son dos lugares distintos del mismo disco', en: 'they are two different places on the same album' },
  monoEstereo: { es: 'una mide mono y la otra estéreo', en: 'one measures mono and the other stereo' },
  nombresYSonido: { es: 'los nombres dicen cosas distintas y no suenan idénticas', en: "the names say different things and they don't sound identical" },
  distinto: { es: 'se llaman igual, pero suenan distinto', en: 'same name, but they sound different' },
  devuelto: { es: 'ya lo devolviste de la papelera: no se propone de nuevo', en: "you already brought it back from the Trash: it isn't suggested again" },
  // no sé
  monoIgual: {
    es: 'una mide mono y la otra estéreo, pero suenan casi igual: puede ser la misma con el estéreo perdido',
    en: 'one measures mono and the other stereo, but they sound almost the same: it may be the same one with the stereo lost',
  },
  sinHuella: { es: 'se llaman igual, pero no hay con qué comparar cómo suenan', en: "same name, but there's nothing to compare how they sound" },
  aMedias: { es: 'se llaman igual, pero el sonido no alcanza para confirmarlo', en: "same name, but the sound isn't enough to confirm it" },
  parecido: { es: 'suenan parecido, pero no idéntico: puede ser otra mezcla', en: 'they sound alike, but not identical: it may be another mix' },
  duraMas: { es: 'suenan igual, pero una dura más', en: 'they sound the same, but one is longer' },
  nombres: { es: 'suenan igual, pero los nombres dicen cosas distintas', en: 'they sound the same, but the names say different things' },
  discos: { es: 'suenan igual, pero vienen de discos distintos', en: 'they sound the same, but they come from different albums' },
  sinCanales: { es: 'suenan igual, pero falta medir si uno es mono o estéreo', en: "they sound the same, but it hasn't been measured whether one is mono or stereo" },
  canalesDistintos: { es: 'suenan igual, pero el estéreo de uno es distinto: puede ser otra mezcla', en: "they sound the same, but one's stereo is different: it may be another mix" },
  volumenDistinto: { es: 'suenan igual, pero uno tiene otro volumen: puede ser otro máster', en: 'they sound the same, but one has a different loudness: it may be another master' },
  master: { es: 'suenan igual, pero uno dice que es un remaster: puede ser otro master', en: "they sound the same, but one says it's a remaster: it may be another master" },
  codigoSinSonido: { es: 'tienen el mismo código de grabación, pero no suenan igual', en: "same recording code, but they don't sound the same" },
  // lo que frena aunque sean el mismo
  enDisco: { es: 'es parte de un disco: PAILA no lo saca sola', en: "it's part of an album: PAILA won't take it out on its own" },
  quizasDisco: { es: 'puede ser parte de un disco: PAILA no lo saca sola', en: "it may be part of an album: PAILA won't take it out on its own" },
  dejado: { es: 'ya dijiste que este se queda', en: 'you already said this one stays' },
})
