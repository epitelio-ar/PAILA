// Los textos de un disco abierto en la Bandeja (BandejaDisco.tsx) y de la ventana que muestra qué pasa y qué se reemplaza
// (BandejaElegidos.tsx), en castellano y en inglés (ver @paila/shared/idioma).
import { cant, num, textos } from '@paila/shared/idioma'

export const T = textos({
  volver: { es: 'Volver a la Bandeja', en: 'Back to the Inbox' },
  sub: {
    es: (total: number, nuevos: number) => {
      const llego = `${total === 1 ? 'llegó' : 'llegaron'} ${cant(total, 'tema', 'temas')}`, tenes = total - nuevos
      return tenes === 0 ? `${llego}: no tenías ninguno.` : `${llego}: te ${nuevos === 1 ? 'faltaba' : 'faltaban'} ${num(nuevos)} y ${num(tenes)} ya ${tenes === 1 ? 'lo tenés o se parece a uno tuyo' : 'los tenés o se parecen a uno tuyo'}.`
    },
    en: (total: number, nuevos: number) => {
      const llego = `${cant(total, 'track', 'tracks')} arrived`, tenes = total - nuevos
      return tenes === 0 ? `${llego}: you had none of them.` : `${llego}: ${num(nuevos)} you were missing, ${num(tenes)} you have or ${tenes === 1 ? 'looks' : 'look'} like yours.`
    },
  },
  // cuando los demás son todos «ya los tenés igual o mejor» (el caso de todos los días)
  subTenes: {
    es: (total: number, nuevos: number, tenes: number) => `llegaron ${cant(total, 'tema', 'temas')}: te ${nuevos === 1 ? 'faltaba' : 'faltaban'} ${num(nuevos)} y ${num(tenes)} ya ${tenes === 1 ? 'lo' : 'los'} tenés.`,
    en: (total: number, nuevos: number, tenes: number) => `${cant(total, 'track', 'tracks')} arrived: you were missing ${num(nuevos)} and you already have ${num(tenes)}.`,
  },
  escuchar: { es: 'Escuchar', en: 'Listen' },
  pausa: { es: 'Pausa', en: 'Pause' },
  escucharTip: { es: 'Suenan seguidos los que te faltaban', en: 'The ones you were missing play in a row' },
  boton: {
    es: (pasan: number, cambian: number) => (cambian && pasan ? `Pasar ${num(pasan)} y reemplazar ${num(cambian)}` : cambian ? `Reemplazar ${num(cambian)}` : pasan ? `Pasar ${num(pasan)} a tu música` : 'Pasar a tu música'),
    en: (pasan: number, cambian: number) => (cambian && pasan ? `Move ${num(pasan)} and replace ${num(cambian)}` : cambian ? `Replace ${num(cambian)}` : pasan ? `Move ${num(pasan)} to your music` : 'Move to your music'),
  },
  botonTip: { es: 'Primero ves qué pasa con cada uno. Nada se toca hasta que confirmes', en: 'First you see what happens to each one. Nothing is touched until you confirm' },
  nuevos: { es: (todos: boolean): string => (todos ? 'El disco' : 'Te faltaban'), en: (todos: boolean): string => (todos ? 'The album' : 'You were missing') },
  vienenTildados: { es: 'Vienen tildados', en: 'They come ticked' },
  yaTenes: { es: 'Ya los tenés', en: 'You already have them' },
  seParecen: { es: 'Ya los tenés o se parecen', en: 'You have them or something like them' },
  tildaLosQue: { es: 'Tildá los que quieras reemplazar', en: 'Tick the ones you want to replace' },
  reemplazarEste: { es: (t: string) => `Reemplazar «${t}» por el que llegó`, en: (t: string) => `Replace «${t}» with the one that arrived` },
  noSeLeen: { es: 'No se pudieron leer', en: "Couldn't be read" },
  teFaltaba: { es: 'Te faltaba', en: 'You were missing it' },
  comparando: { es: (k: number) => `PAILA todavía compara ${cant(k, 'tema', 'temas')} de este disco.`, en: (k: number) => `PAILA is still comparing ${cant(k, 'track', 'tracks')} from this album.` },
  // la ventana
  mirando: { es: 'Mirando qué pasa con cada uno…', en: 'Checking what happens to each one…' },
  nadaTodavia: { es: 'Todavía no se tocó nada.', en: 'Nothing has been touched yet.' },
  peores: {
    es: (k: number, cuales: string) => (k === 1 ? `Uno quedaría peor que hoy: ${cuales}.` : `${num(k)} quedarían peor que hoy: ${cuales}.`),
    en: (k: number, cuales: string) => (k === 1 ? `One would end up worse than today: ${cuales}.` : `${num(k)} would end up worse than today: ${cuales}.`),
  },
  otros: {
    es: (k: number, cuales: string) => (k === 1 ? `Uno puede ser otra versión: ${cuales}.` : `${num(k)} pueden ser otra versión: ${cuales}.`),
    en: (k: number, cuales: string) => (k === 1 ? `One may be another version: ${cuales}.` : `${num(k)} may be another version: ${cuales}.`),
  },
  yaTenesEstos: {
    es: (k: number, cuales: string) => (k === 1 ? `Uno no pasa: ya tenés ${cuales}, con el mismo artista y título.` : `${num(k)} no pasan: ya tenés ${cuales}, con el mismo artista y título.`),
    en: (k: number, cuales: string) => (k === 1 ? `One won't be moved: you already have ${cuales}, with the same artist and title.` : `${num(k)} won't be moved: you already have ${cuales}, with the same artist and title.`),
  },
  sinHacer: {
    es: (pasan: number, cambian: number) => `Quedó sin hacer: ${[pasan && `pasar ${num(pasan)}`, cambian && `reemplazar ${num(cambian)}`].filter(Boolean).join(' y ')}.`,
    en: (pasan: number, cambian: number) => `Not done: ${[pasan && `move ${num(pasan)}`, cambian && `replace ${num(cambian)}`].filter(Boolean).join(' and ')}.`,
  },
  enRekordbox: { es: (k: number) => `${cant(k, 'está', 'están')} en Rekordbox: allá hay que volver a cargarlos.`, en: (k: number) => `${num(k)} ${k === 1 ? 'is' : 'are'} in Rekordbox: you have to load them again there.` },
  seReemplazan: { es: (k: number) => `Se reemplazan ${num(k)}`, en: (k: number) => `Replaced: ${num(k)}` },
  seReemplazanNota: { es: 'El tuyo va a la **Papelera** y el nuevo toma su lugar, con tus tags, tu tapa y tu nombre.', en: 'Yours goes to the **Trash** and the new one takes its place, with your tags, your cover and your name.' },
  pasan: { es: (k: number) => `Pasan ${num(k)}`, en: (k: number) => `Moved: ${num(k)}` },
  noSePueden: { es: (k: number) => `No se pueden reemplazar ${num(k)}`, en: (k: number) => `Can't be replaced: ${num(k)}` },
  peor: { es: 'queda peor', en: 'ends up worse' },
  igual: { es: 'queda igual', en: 'stays the same' },
  mejor: { es: 'queda mejor', en: 'ends up better' },
  noEsMejor: { es: 'no es mejor', en: "isn't better" },
  noSeSabe: { es: 'sin comparar', en: 'not compared' },
  pregunta: {
    es: (pasan: number, cambian: number, peores: number) => `¿${pasan ? `Pasar ${num(pasan)}` : ''}${pasan && cambian ? ' y reemplazar ' : cambian ? 'Reemplazar ' : ''}${cambian ? num(cambian) : ''}?${peores ? ` ${peores === 1 ? 'Uno queda' : `${num(peores)} quedan`} peor.` : ''}`,
    en: (pasan: number, cambian: number, peores: number) => `${pasan ? `Move ${num(pasan)}` : ''}${pasan && cambian ? ' and replace ' : cambian ? 'Replace ' : ''}${cambian ? num(cambian) : ''}?${peores ? ` ${num(peores)} would end up worse.` : ''}`,
  },
  aplicando: { es: 'Un momento…', en: 'One moment…' },
  cerrar: { es: 'Cerrar', en: 'Close' },
  sinMusica: { es: 'La carpeta de tu Música no está conectada.', en: "Your Music folder isn't connected." },
  hecho: {
    es: (pasan: number, cambian: number) => [pasan ? `${cant(pasan, 'tema pasó', 'temas pasaron')} a tu música.` : '', cambian ? `${cant(cambian, 'tema reemplazado', 'temas reemplazados')}.` : ''].filter(Boolean).join(' ') || 'No se cambió nada.',
    en: (pasan: number, cambian: number) => [pasan ? `${cant(pasan, 'track', 'tracks')} moved to your music.` : '', cambian ? `${cant(cambian, 'track', 'tracks')} replaced.` : ''].filter(Boolean).join(' ') || 'Nothing changed.',
  },
})
