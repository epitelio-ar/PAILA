// Los textos de la grilla a la vista (reproductor, Escuchando, ficha y la columna «Grilla»), en castellano y en inglés.
import { textos } from '@paila/shared/idioma'

export const T = textos({
  grilla: { es: 'Grilla', en: 'Beat grid' },
  queEs: {
    es: 'La grilla son las marcas de cada golpe del tema y del 1 de cada compás, como las líneas finas sobre la onda de Rekordbox. Con ella los programas de DJ sincronizan y los loops caen justo. PAILA la guarda en su base, no en el archivo: está siempre en PAILA, se ve en la onda del reproductor y viaja sola cuando exportás a Rekordbox, Traktor, Serato, VirtualDJ o Engine DJ. Recta: el tempo es parejo. Variable: el tempo se mueve (tocado sin metrónomo) y la grilla lo sigue compás por compás.',
    en: 'The beat grid is the marks on every beat of the track and on the 1 of each bar, like the thin lines over the waveform in Rekordbox. With it DJ software can sync and loops land right on the beat. PAILA keeps it in its own database, not in the file: it is always in PAILA, you see it on the player waveform, and it travels on its own when you export to Rekordbox, Traktor, Serato, VirtualDJ or Engine DJ. Straight: the tempo is steady. Variable: the tempo drifts (played without a click track) and the grid follows it bar by bar.',
  },
  recta: { es: 'Recta', en: 'Straight' },
  variable: { es: 'Variable', en: 'Variable' },
  falta: { es: 'Falta', en: 'Missing' },
  rectaTip: { es: 'Tiene grilla, recta (el tempo es parejo). Se ve en la onda del reproductor y viaja al exportar.', en: 'Has a beat grid, straight (steady tempo). You see it on the player waveform and it travels when you export.' },
  variableTip: { es: 'Tiene grilla variable (el tempo se mueve y la grilla lo sigue compás por compás). Se ve en la onda del reproductor y viaja al exportar.', en: 'Has a variable beat grid (the tempo drifts and the grid follows it bar by bar). You see it on the player waveform and it travels when you export.' },
  faltaTip: { es: 'Todavía no tiene grilla: se calcula en Herramientas → Grilla y cues.', en: 'No beat grid yet: it is calculated in Tools → Beat grid and cues.' },
  // de dónde salió
  de: {
    es: (m: string, recta: boolean, fecha: string | null) => `${m === 'rekordbox' ? 'Traída de Rekordbox' : m === 'serato' ? 'Traída de Serato' : 'Hecha por PAILA'}${fecha ? ` el ${fecha}` : ''} (${recta ? 'recta' : 'variable'})`,
    en: (m: string, recta: boolean, fecha: string | null) => `${m === 'rekordbox' ? 'Brought from Rekordbox' : m === 'serato' ? 'Brought from Serato' : 'Made by PAILA'}${fecha ? ` on ${fecha}` : ''} (${recta ? 'straight' : 'variable'})`,
  },
  faltaFicha: { es: 'Falta: este tema todavía no tiene grilla.', en: 'Missing: this track has no beat grid yet.' },
  // los puntos suspensivos: abre Programas de DJ y ahí, antes de arrancar, dice cuánto tarda (no calcula al apretarlo)
  calcularFaltan: { es: 'Calcular las que faltan…', en: 'Calculate the missing ones…' },
  calcularFaltanTip: { es: 'Va a Herramientas → Grilla y cues, con los temas de tu Música que no tienen grilla. Antes de arrancar dice cuánto tarda.', en: 'Goes to Tools → Beat grid and cues, with the tracks in your Music that have no beat grid. It tells you how long it takes before starting.' },
  // la de un solo tema se calcula ahí mismo, sin armar playlist (nota del autor en la 1.1.0, 14/12)
  calcularEste: { es: 'Calcular la de este tema', en: 'Calculate this track\'s grid' },
  calcularEsteTip: { es: 'Calcula ahora la grilla y los cues sugeridos de este tema solo (unos segundos). Mientras tanto el análisis se pausa.', en: 'Works out the beat grid and suggested cues for this track only, right now (a few seconds). Meanwhile the analysis pauses.' },
  calculandoEste: { es: 'Calculando…', en: 'Calculating…' },
  otraTanda: { es: 'Ya se está calculando otra tanda de grillas: cuando termine, se puede calcular esta.', en: 'Another batch of beat grids is being worked out: once it finishes, this one can be calculated.' },
  esteTema: { es: 'este tema', en: 'this track' },
  ahora: { es: (bpm: string) => `ahora ${bpm} BPM`, en: (bpm: string) => `now ${bpm} BPM` },
  ahoraTip: {
    es: 'El tempo del compás que está sonando: con la grilla variable (tocado sin metrónomo) cambia a lo largo del tema, como el BPM de arriba de la onda en Rekordbox.',
    en: 'The tempo of the bar that is playing: with a variable beat grid (played without a click track) it changes along the track, like the BPM above the waveform in Rekordbox.',
  },
  seGuarda: { es: 'Se guarda en PAILA y viaja al exportar.', en: 'Kept in PAILA; travels when you export.' },
  // cuando el tema tiene dos grillas (la de PAILA y la de Rekordbox o Serato): cuál se ve y por qué (E25, 13/12)
  eleccion: {
    es: (otra: string, eligio: boolean) => (eligio ? `elegida en vez de la de ${otra}` : `también hay una de ${otra}`),
    en: (otra: string, eligio: boolean) => (eligio ? `chosen over ${otra}'s` : `there is also one from ${otra}`),
  },
  porque: {
    es: (motivo: string, otra: string, ms: number | null) => ({
      contratiempo: `Se ve esta porque la de ${otra} cae en el contratiempo: el bombo pega entre sus líneas, no en ellas.`,
      'se-mueve': `Se ve esta porque el tempo del tema se mueve (tocado sin metrónomo) y la de ${otra} es fija: se va corriendo del golpe.`,
      corrida: `Se ve esta porque la de ${otra} está corrida${ms != null ? ` unos ${Math.abs(ms)} ms` : ''} del golpe.`,
      compas: `Se ve esta porque las dos marcan los mismos golpes, pero en la de ${otra} el 1 del compás cae en otro golpe.`,
      golpes: `Se ve esta porque cae en el golpe más veces que la de ${otra}.`,
      iguales: `Las dos coinciden: se ve la de siempre.`,
      dudoso: `Las dos caen parecido, o el tema tiene poco bombo para saber cuál es mejor: se ve la de siempre.`,
    } as Record<string, string>)[motivo] ?? `Todavía no se compararon. Se comparan solas cuando PAILA calcula la grilla con «Escuchar también los que tienen grilla de Rekordbox o Serato» tildado (Herramientas → Grilla y cues).`,
    en: (motivo: string, otra: string, ms: number | null) => ({
      contratiempo: `This one is shown because ${otra}'s falls on the offbeat: the kick hits between its lines, not on them.`,
      'se-mueve': `This one is shown because the tempo of the track drifts (played without a click track) and ${otra}'s is fixed: it slowly slips off the beat.`,
      corrida: `This one is shown because ${otra}'s is shifted${ms != null ? ` about ${Math.abs(ms)} ms` : ''} off the beat.`,
      compas: `This one is shown because both mark the same beats, but in ${otra}'s the 1 of the bar falls on another beat.`,
      golpes: `This one is shown because it lands on the beat more often than ${otra}'s.`,
      iguales: `Both match: the usual one is shown.`,
      dudoso: `Both land about the same, or the track has too little kick drum to tell which is better: the usual one is shown.`,
    } as Record<string, string>)[motivo] ?? `They haven't been compared yet. They are compared on their own when PAILA calculates the grid with "Also listen to the ones that have a Rekordbox or Serato grid" ticked (Tools → Beat grid and cues).`,
  },
  cifras: {
    es: (usada: number, otra: number, nombre: string) => `De las líneas del 1 de cada compás, el ${usada} % cae en el golpe con esta y el ${otra} % con la de ${nombre}.`,
    en: (usada: number, otra: number, nombre: string) => `Of the lines on the 1 of each bar, ${usada}% land on the beat with this one and ${otra}% with ${nombre}'s.`,
  },
  noSePisa: {
    es: 'Es para verla en PAILA: al exportar no se pisa la grilla que tenés en Rekordbox o Serato (la de PAILA viaja solo en los temas que se mueven, si tildás esa opción al exportar).',
    en: "It's for viewing in PAILA: exporting doesn't overwrite the grid you have in Rekordbox or Serato (PAILA's only travels for the tracks that drift, if you tick that option when exporting).",
  },
  // Escuchando y el reproductor
  cerca: { es: 'La onda de cerca, con la grilla', en: 'Close-up waveform, with the beat grid' },
  cercaTip: {
    es: 'Como la onda de arriba de Rekordbox: los segundos que rodean lo que está sonando, con el cursor fijo en el medio y la onda corriendo. Colores: naranja los graves (bombo y bajo), claro los medios (voces, sintes) y crema los agudos (platillos); si el tema solo tiene el volumen, el color va del naranja oscuro a la crema según la fuerza. Líneas finas: cada golpe; la marcada: el 1 de cada compás, con su número cada tanto. Si la grilla está bien, cada línea cae justo donde pega el bombo. Los triangulitos de color son los cue points. Con la rueda del mouse encima se acerca y se aleja (de 3 a 40 segundos); arrastrando con el mouse te movés por el tema (a la izquierda adelanta): mientras la tenés apretada el tema sigue tu mano y suena, para adelante y para atrás (con «Alta fidelidad», en silencio); al soltar sigue desde ahí.',
    en: 'Like the top waveform in Rekordbox: the seconds around what is playing, with a fixed playhead in the middle and the wave scrolling by. Colors: orange is the low end (kick and bass), light is the mids (vocals, synths) and cream is the highs (cymbals); if the track only has volume, the color runs from dark orange to cream by strength. Thin lines: every beat; the stronger one: the 1 of each bar, numbered every so often. If the grid is right, each line falls exactly where the kick hits. The colored little triangles are cue points. With the mouse wheel over it you zoom in and out (3 to 40 seconds); dragging with the mouse moves you through the track (drag left to go forward): while you keep it pressed the track follows your hand and plays, forwards and backwards (silent with “High fidelity” on); it goes on from where you let go.',
  },
  bajoTip: {
    es: 'Referencia del tema entero: lo que ya escuchaste en color, lo que falta en gris. Tocá o arrastrá para saltar. Los triángulos de arriba son los cue points y las rayitas tenues, un compás de cada 16.',
    en: 'Reference strip of the whole track: what you already heard in color, what is left in gray. Click or drag to jump. The triangles on top are cue points and the faint ticks are one bar in every 16.',
  },
  
  sinGrillaTema: { es: 'Este tema todavía no tiene grilla.', en: 'This track has no beat grid yet.' },
  verGrande: { es: 'Ver la grilla en grande', en: 'See the grid full size' },
  verGrandeTip: { es: 'Abre este tema en Escuchando, con la onda de cerca y cada golpe de la grilla; queda en el primer golpe, sin empezar a sonar', en: 'Opens this track in Now playing, with the close-up waveform and every beat of the grid; it waits at the first beat without starting to play' },
  armando: { es: 'Armando la onda de cerca…', en: 'Building the close-up waveform…' },
  sinOndaCerca: { es: 'No se pudo armar la onda de cerca de este tema: se ven solo los golpes.', en: "Couldn't build this track's close-up waveform: only the beats are shown." },
  marcas: {
    es: (f: number) => `En la onda de abajo: una línea ${f === 0 ? 'por golpe' : f === 1 ? 'por compás' : f === 2 ? 'cada 4 compases' : 'cada 8 compases (una frase)'}.`,
    en: (f: number) => `On the waveform below: one line ${f === 0 ? 'per beat' : f === 1 ? 'per bar' : f === 2 ? 'every 4 bars' : 'every 8 bars (a phrase)'}.`,
  },
  marcasBajo: { es: 'En la onda de abajo: una marca tenue cada 16 compases.', en: 'On the waveform below: a faint mark every 16 bars.' },
  // Tu música e Inicio
  sinGrillaL: { es: 'Sin grilla', en: 'No beat grid' },
  sinGrillaH: {
    es: 'Temas sin grilla (las marcas de cada golpe para los programas de DJ). Se calculan en Herramientas → Grilla y cues; quedan guardadas en PAILA y viajan al exportar. Algunos temas no tienen un pulso parejo (algo hablado, sin batería) y se quedan sin grilla.',
    en: 'Tracks with no beat grid (the marks on each beat for DJ software). They are calculated in Tools → Beat grid and cues; they stay in PAILA and travel when you export. Some tracks have no steady beat (spoken word, no drums) and stay without one.',
  },
  calcularGrilla: { es: 'Calcular la grilla', en: 'Calculate the grid' },
})
