// Los textos de la pantalla Grilla (GrillaPagina.tsx), en castellano y en inglés.
import { cant, num, plural, textos } from '@paila/shared/idioma'

export const T = textos({
  sinGrilla: { es: 'Sin grilla', en: 'No beat grid' },
  dePlaylist: { es: 'De una playlist', en: 'From a playlist' },
  deDisco: { es: 'De un disco', en: 'From an album' },
  todos: { es: 'Todos', en: 'All' },
  como: {
    es: 'PAILA marca cada golpe del tema {grilla} y sugiere cue points (Intro, Drop, Break y Outro, al principio de cada frase de 8 compases). Quedan guardados en PAILA: se ven sobre la onda del reproductor y en la columna «Grilla», y viajan solos cada vez que exportás (Rekordbox ya no tiene que analizar esos temas). Si un tema ya tenía grilla o cues de Rekordbox o Serato, **ganan los tuyos**. El corrimiento de los MP3 {desfase} se corrige solo. Los temas de menos de 20 segundos no entran: no hay compases para medir.',
    en: 'PAILA marks every beat of the track {grilla} and suggests cue points (Intro, Drop, Break and Outro, at the start of each 8-bar phrase). They stay saved in PAILA: you see them over the player waveform and in the "Beat grid" column, and they travel on their own every time you export (Rekordbox no longer has to analyze those tracks). If a track already had a Rekordbox or Serato grid or cues, **yours win**. The MP3 offset {desfase} is fixed on its own. Tracks under 20 seconds are left out: there are no bars to measure.',
  },
  setsAfuera: {
    es: (k: number) => (k === 1 ? 'Sin el set' : `Sin los ${num(k)} sets`),
    en: (k: number) => (k === 1 ? 'Without the set' : `Without the ${num(k)} sets`),
  },
  masTip: { es: 'Cómo se analiza y cómo se ve la tabla', en: 'How it is analyzed and how the table looks' },
  rehacer: { es: 'Volver a analizar los que ya tienen grilla de PAILA', en: 'Analyze again the ones that already have a PAILA grid' },
  deOtros: { es: 'También los que tienen grilla de Rekordbox o Serato', en: 'Also the ones that have a Rekordbox or Serato grid' },
  seAnaliza: { es: 'Se analiza con {como}.', en: 'It is analyzed with {como}.' },
  conGpu: { es: 'Beat This! {bt} y la placa de video {gpu} ({nombre})', en: 'Beat This! {bt} and the graphics card {gpu} ({nombre})' },
  conCpu: { es: 'Beat This! {bt} y el procesador (lento: no se encontró una placa de video que sirva)', en: 'Beat This! {bt} and the processor (slow: no usable graphics card was found)' },
  rapido: { es: 'el método rápido {degara}', en: 'the fast method {degara}' },
  elegirCarpeta: { es: 'Elegir la carpeta de Beat This!…', en: 'Choose the Beat This! folder…' },
  debeTener: { es: 'Tiene que tener {a} y {b}.', en: 'It must contain {a} and {b}.' },
  unidad: { es: 'temas', en: 'tracks' },
  saltear: { es: 'Saltear este', en: 'Skip this one' },
  // la barra de abajo
  elegi: { es: 'Tildá los temas para analizar', en: 'Tick the tracks to analyze' },
  cuantosHay: { es: (k: number) => `${cant(k, 'tema', 'temas')} en la lista`, en: (k: number) => `${cant(k, 'track', 'tracks')} in the list` },
  elegirTodos: { es: 'Elegir todos', en: 'Select all' },
  analizar: { es: (k: number) => (k ? `Analizar ${cant(k, 'tema', 'temas')}` : 'Analizar'), en: (k: number) => (k ? `Analyze ${cant(k, 'track', 'tracks')}` : 'Analyze') },
  seguiUsando: { es: 'podés seguir usando PAILA', en: 'you can keep using PAILA' },
  yaTienen: { es: (k: number) => `${num(k)} ya ${plural(k, 'tiene', 'tienen')} grilla`, en: (k: number) => `${num(k)} already ${k === 1 ? 'has' : 'have'} a grid` },
  noSePuede: { es: (k: number) => `${num(k)} no se ${plural(k, 'puede', 'pueden')} analizar`, en: (k: number) => `${num(k)} can't be analyzed` },
  noSePuedeTip: { es: 'Dura menos de 20 segundos, no se pudo leer o no está en el disco.', en: "Under 20 seconds long, couldn't be read, or isn't on the disk." },
  cuandoTermine: { es: 'Cuando termine lo que se está analizando, seguís con estos', en: 'When what is being analyzed finishes, you can go on with these' },
  todosTienen: { es: 'Todos tus temas tienen grilla', en: 'Every track has a beat grid' },
  todosTienenQue: { es: 'Los que agregues sin grilla aparecen acá.', en: 'New tracks without one show up here.' },
})
