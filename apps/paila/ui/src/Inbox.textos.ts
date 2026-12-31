// Los textos de la Bandeja (Inbox.tsx y sus partes, Bandeja*.tsx), en castellano y en inglés (ver @paila/shared/idioma). Los del disco abierto,
// en BandejaDisco.textos.ts; los de las ventanas de pasar y apartar, en InboxPlan.tsx.
import { textos, cant, num } from '@paila/shared/idioma'
import { LUGAR } from '@paila/shared/lugares'

interface QueHay { nuevos: number; mejores: number; mismo: number; soltados: number }
/** «a, b y c» */
const juntar = (xs: string[], y: string) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${y} ${xs[xs.length - 1]}`)

export const T = textos({
  titulo: LUGAR.bandeja,
  // la frase de arriba: solo las partes que tienen algo; la primera dice «temas»
  frase: {
    es: ({ nuevos, mejores, mismo, soltados }: QueHay) => {
      const partes: string[] = [], tema = (k: number) => (partes.length ? num(k) : cant(k, 'tema', 'temas'))
      if (nuevos) partes.push(`${tema(nuevos)} ${nuevos === 1 ? 'nuevo' : 'nuevos'}`)
      if (mejores) partes.push(`${tema(mejores)} ${mejores === 1 ? 'mejor que el tuyo' : 'mejores que los tuyos'}`)
      if (mismo) partes.push(`${tema(mismo)} que quizá ${mismo === 1 ? 'mejora' : 'mejoran'} uno tuyo`)
      const llego = partes.length ? `${nuevos + mejores + mismo === 1 ? 'Llegó' : 'Llegaron'} ${juntar(partes, 'y')}.` : ''
      return [llego, soltados ? `Soltaste ${cant(soltados, 'archivo', 'archivos')}.` : ''].filter(Boolean).join(' ')
    },
    en: ({ nuevos, mejores, mismo, soltados }: QueHay) => {
      const partes: string[] = [], tema = (k: number, mas = '') => (partes.length ? `${num(k)}${mas}` : `${num(k)}${mas} ${k === 1 ? 'track' : 'tracks'}`)
      if (nuevos) partes.push(tema(nuevos, ' new'))
      if (mejores) partes.push(`${tema(mejores)} better than yours`)
      if (mismo) partes.push(`${tema(mismo)} that may improve one of yours`)
      const llego = partes.length ? `${juntar(partes, 'and')} arrived.` : ''
      return [llego, soltados ? `You dropped ${cant(soltados, 'file', 'files')}.` : ''].filter(Boolean).join(' ')
    },
  },
  fraseYaEstan: { es: 'Nada nuevo: lo que llegó ya lo tenés igual o mejor.', en: 'Nothing new: you already have what arrived, just as good or better.' },
  fraseComparando: { es: 'PAILA está comparando lo que llegó con tu música.', en: 'PAILA is comparing what arrived with your music.' },
  conseguir: { es: 'Conseguir música', en: 'Get music' },
  conseguirTip: { es: 'Abre NAPIA, que busca y baja. Lo que baja llega acá', en: 'Opens NAPIA, which searches and downloads. What it downloads arrives here' },
  // el «⋯» de la pantalla
  mas: { es: 'Más opciones de la Bandeja', en: 'More Inbox options' },
  autoLabel: { es: ' Reemplazar solo cuando no hay dudas', en: " Replace only when there's no doubt" },
  autoTip: {
    es: (h: string) => `Modo automático: reemplaza solo, apenas llega, cuando no hay dudas. Tienen que darse las dos cosas: que sea el mismo audio según la huella acústica (no alcanza con que coincidan el nombre o los tags) y que sea mejor de verdad (mejor nota, misma duración, sin daños, sin más recortes de volumen y sin cambiar de volumen). Nunca reemplaza otra versión, lo dudoso ni un tema que ya está en tu Rekordbox. Lo que hace queda en el Historial y se puede deshacer. Viene apagado. ${h}`,
    en: (h: string) => `Automatic mode: it replaces on its own, as soon as a track arrives, when there are no doubts. Both things must hold: it's the same audio according to the acoustic fingerprint (a matching name or tags isn't enough) and it's really better (better grade, same length, no damage, no more volume clipping and no change in volume). It never replaces another version, anything doubtful or a track that's already in your Rekordbox. What it does goes into History and you can undo it. It starts off. ${h}`,
  },
  huella: { es: 'La huella acústica es un resumen de cómo suena un tema. PAILA la calcula en tu compu (sin internet) y con ella reconoce el mismo audio aunque tenga otro nombre, otro formato o no tenga tags.', en: "The acoustic fingerprint is a summary of how a track sounds. PAILA works it out on your computer (no internet) and uses it to recognize the same audio even if it has another name, another format or no tags." },
  autoHechos: { es: (x: number) => `Desde que abriste PAILA reemplazó solo ${cant(x, 'tema', 'temas')}. Están en el Historial.`, en: (x: number) => `Since you opened PAILA it replaced ${cant(x, 'track', 'tracks')} on its own. They're in History.` },
  limpiarArrastrado: { es: 'Limpiar lo que soltaste', en: 'Clear what you dropped' },
  comoFunciona: { es: 'Cómo funciona', en: 'How it works' },
  ayuda: {
    es: 'PAILA **mira sola** la carpeta donde guardás lo que bajás o comprás. Reconoce cada tema por cómo suena y te dice si es nuevo, si mejora uno tuyo o si ya lo tenés. También podés **soltar archivos** en la ventana. Nada se mueve sin que lo confirmes.',
    en: "PAILA **watches by itself** the folder where you keep what you download or buy. It recognizes each track by how it sounds and tells you if it's new, if it improves one of yours or if you already have it. You can also **drop files** onto the window. Nothing moves until you confirm.",
  },
  // avisos
  avisoNapia: {
    es: (conCarpeta: boolean) => `NAPIA guarda lo que baja en {carpeta}. ¿Querés que la Bandeja mire esa carpeta?${conCarpeta ? ' Deja de mirar la que tenés ahora.' : ''}`,
    en: (conCarpeta: boolean) => `NAPIA saves what it downloads in {carpeta}. Do you want the Inbox to watch that folder?${conCarpeta ? ' It stops watching the one you have now.' : ''}`,
  },
  vigilarNapia: { es: 'Mirar la carpeta de NAPIA', en: "Watch NAPIA's folder" },
  soloDe: { es: 'Solo lo que llegó a {carpeta}, la carpeta de esa lista de NAPIA.', en: 'Only what arrived in {carpeta}, the folder of that NAPIA list.' },
  fuera: { es: 'La Bandeja no mira esa carpeta: lo de ahí todavía no se revisó.', en: "The Inbox isn't watching that folder: what's in it hasn't been checked yet." },
  nadaPorRevisar: { es: 'No queda nada de ahí por revisar. Lo que ya se reemplazó está en el Historial.', en: 'Nothing left to check there. What was already replaced is in History.' },
  verTodaBandeja: { es: 'Ver toda la Bandeja', en: 'See the whole Inbox' },
  probarDeNuevo: { es: 'Probar de nuevo', en: 'Try again' },
  unidad: { es: 'temas', en: 'tracks' },
  cancelar: { es: 'Cancelar', en: 'Cancel' },
  // vacía
  sinCarpetaTitulo: { es: '¿Dónde guardás lo que bajás?', en: 'Where do you keep what you download?' },
  sinCarpetaTexto: { es: 'Elegí esa carpeta y PAILA la mira sola: te dice qué es nuevo y qué mejora lo que tenés. También podés soltar archivos en la ventana.', en: "Pick that folder and PAILA watches it by itself: it tells you what's new and what improves what you have. You can also drop files onto the window." },
  elegirCarpeta: { es: 'Elegir carpeta…', en: 'Pick a folder…' },
  vacioTitulo: { es: 'No llegó nada', en: 'Nothing has arrived' },
  vacio: { es: 'Lo que bajes con NAPIA aparece acá. También podés soltar archivos en la ventana.', en: 'What you download with NAPIA shows up here. You can also drop files onto the window.' },
  vacioOtra: { es: 'Lo que guardes en tu carpeta aparece acá. También podés soltar archivos en la ventana.', en: 'What you save in your folder shows up here. You can also drop files onto the window.' },
  // nuevos
  secNuevos: { es: 'Nuevos', en: 'New' },
  pasar: { es: (k: number) => (k ? `Pasar ${num(k)} a tu música` : 'Pasar a tu música'), en: (k: number) => (k ? `Move ${num(k)} to your music` : 'Move to your music') },
  pasarTip: { es: 'Primero ves adónde va cada uno. Nada se mueve hasta que confirmes', en: 'First you see where each one goes. Nothing moves until you confirm' },
  tildarTodos: { es: 'Tildar todos', en: 'Tick all' },
  destildarTodos: { es: 'Destildar todos', en: 'Untick all' },
  elegir: { es: (t: string) => `Pasar «${t}»`, en: (t: string) => `Move «${t}»` },
  teFaltaba: { es: 'te faltaba', en: 'you were missing it' },
  discoTemas: { es: (k: number, total: number) => (k === total ? cant(k, 'tema', 'temas') : `${num(k)} de ${cant(total, 'tema', 'temas')}`), en: (k: number, total: number) => (k === total ? cant(k, 'track', 'tracks') : `${num(k)} of ${cant(total, 'track', 'tracks')}`) },
  discoComparando: { es: (k: number) => (k === 1 ? 'falta comparar 1' : `falta comparar ${num(k)}`), en: (k: number) => `${num(k)} still being compared` },
  verTemas: { es: 'Elegir temas', en: 'Choose tracks' },
  verTemasTip: { es: 'Abre el disco para elegir tema por tema', en: 'Opens the album to choose track by track' },
  // mejores
  secMejores: { es: 'Mejores que los tuyos', en: 'Better than yours' },
  deArchivos: { es: (k: number) => `llegaron ${cant(k, 'archivo', 'archivos')}: va el mejor de cada uno`, en: (k: number) => `${cant(k, 'file', 'files')} arrived: the best one of each goes` },
  cambiarEsta: { es: (t: string) => `Cambiar «${t}» por la que llegó`, en: (t: string) => `Replace «${t}» with the one that arrived` },
  noSePudo: { es: 'No se pudo cambiar:', en: "Couldn't be replaced:" },
  // ¿es el mismo?
  secMismo: { es: '¿Es el mismo tema?', en: 'Is it the same track?' },
  secMismoTip: { es: 'Escuchá las dos y elegí', en: 'Listen to both and choose' },
  tuya: { es: 'Tuya', en: 'Yours' },
  nueva: { es: 'Nueva', en: 'New' },
  cualSuena: { es: 'Cuál suena', en: 'Which one plays' },
  cambiarla: { es: 'Cambiarla', en: 'Replace it' },
  cambiarlaTip: { es: 'Las ves y las escuchás juntas. Recién ahí confirmás el cambio', en: 'You see and hear both together. Only then do you confirm the change' },
  guardarLasDos: { es: 'Guardar las dos', en: 'Keep both' },
  guardarLasDosTip: { es: 'Pasa la nueva a tu música y la tuya queda como está. Primero ves adónde va', en: 'Moves the new one to your music and leaves yours as it is. First you see where it goes' },
  pareceUnPoco: { es: 'se parece un poco a', en: 'looks a bit like' },
  yaTenes: { es: 'ya tenés', en: 'you already have' },
  otraVersion: { es: (d: string) => `ya tenés otra versión, dura ${d}`, en: (d: string) => `you already have another version, ${d} long` },
  emparejado: {
    es: (por: 'tags' | 'nombre' | 'sonido') => `Emparejado con el tuyo por ${por === 'tags' ? 'los tags' : por === 'nombre' ? 'el nombre del archivo' : 'cómo suena'}`,
    en: (por: 'tags' | 'nombre' | 'sonido') => `Matched with yours by ${por === 'tags' ? 'the tags' : por === 'nombre' ? 'the file name' : 'how it sounds'}`,
  },
  elTuyo: { es: 'el tuyo:', en: 'yours:' },
  kVersion: { es: 'otra versión', en: 'another version' },
  kDudoso: { es: 'se parece', en: 'looks similar' },
  kProbable: { es: 'mismo nombre', en: 'same name' },
  kMismo: { es: 'el mismo audio', en: 'the same audio' },
  otroMaster: { es: 'otro master', en: 'another master' },
  duraPoco: { es: 'dura un poco distinto', en: 'slightly different length' },
  tambien: { es: (f: string) => `también lo tenés en ${f}`, en: (f: string) => `you also have it in ${f}` },
  parecerMejora: { es: 'parece mejor', en: 'looks better' },
  noMejor: { es: 'no parece mejor', en: "doesn't look better" },
  sinParecido: { es: 'No se parece a ningún tema tuyo. Para sumarlo, ponelo en la carpeta de la Bandeja.', en: "It doesn't look like any of your tracks. To add it, put it in the Inbox folder." },
  // lo que ya tenés
  yaEstan: { es: (k: number) => (k === 1 ? '1 que ya tenés igual o mejor' : `${num(k)} que ya tenés igual o mejor`), en: (k: number) => `${num(k)} you already have, just as good or better` },
  sacarlos: { es: (k: number): string => (k === 1 ? 'Sacarlo de acá…' : 'Sacarlos de acá…'), en: (k: number): string => (k === 1 ? 'Take it out of here…' : 'Take them out of here…') },
  sacarlosTip: { es: 'Van a una carpeta aparte. No se borra nada', en: 'They go to a separate folder. Nothing is deleted' },
  tuyo: { es: 'Tuyo:', en: 'Yours:' },
  nuevo: { es: 'Nuevo:', en: 'New:' },
  errores: { es: (k: number) => (k === 1 ? '1 que no se pudo leer' : `${num(k)} que no se pudieron leer`), en: (k: number) => `${num(k)} that couldn't be read` },
  estaVacio: { es: 'El archivo está vacío: no terminó de bajar.', en: 'The file is empty: it never finished downloading.' },
  secSoltados: { es: 'Lo que soltaste', en: 'What you dropped' },
  secComparando: { es: 'Comparando con tu música', en: 'Comparing with your music' },
  comparandoNota: { es: 'Lo de arriba ya se puede usar', en: 'What is above can already be used' },
  yMas: { es: (k: number) => `y ${num(k)} más`, en: (k: number) => `and ${num(k)} more` },
  // cada tema
  escuchar: { es: (t: string) => `Escuchar «${t}»`, en: (t: string) => `Listen to «${t}»` },
  parar: { es: 'Pausa', en: 'Pause' },
  noSeEscucha: { es: 'No se pudo escuchar ese archivo.', en: "That file couldn't be played." },
  masDe: { es: (t: string) => `Más opciones de «${t}»`, en: (t: string) => `More options for «${t}»` },
  comparar: { es: 'Compararla con la tuya…', en: 'Compare it with yours…' },
  pasarUno: { es: 'Pasarlo a tu música igual…', en: 'Move it to your music anyway…' },
  verTuyo: { es: 'Ver la ficha del tuyo', en: 'See the details of yours' },
  mostrar: { es: 'Abrir la carpeta', en: 'Open the folder' },
  noMostrar: { es: 'No mostrar más', en: "Don't show again" },
  noMostrarTip: { es: 'Sale de la Bandeja y el archivo queda donde está', en: 'It leaves the Inbox and the file stays where it is' },
  dobleClicTip: { es: 'Doble clic: compararla con la tuya', en: 'Double-click: compare it with yours' },
  // el pie
  mira: { es: 'PAILA mira la carpeta {carpeta}', en: 'PAILA watches the folder {carpeta}' },
  sinVigilar: { es: 'PAILA no puede mirar la carpeta {carpeta} ahora', en: "PAILA can't watch the folder {carpeta} right now" },
  sinCarpeta: { es: 'PAILA no mira ninguna carpeta', en: "PAILA isn't watching any folder" },
  cambiar: { es: 'Cambiar', en: 'Change' },
  revisarAhora: { es: 'Revisar ahora', en: 'Check now' },
  revisando: { es: (c: string) => `revisando «${c}»`, en: (c: string) => `checking «${c}»` },
  enEspera: { es: (k: number) => `${num(k)} en espera`, en: (k: number) => `${num(k)} waiting` },
  pieTip: {
    es: (ruta: string, h: string) => `${ruta}\n${h ? `Última revisión completa: ${h}. ` : ''}La mira todo el tiempo y la revisa entera al abrir y cada 3 minutos. Espera a que cada archivo termine de bajar. Lo que ya se usó va a la carpeta «usados», y lo que sacás de acá, a «no-sirvió».`,
    en: (ruta: string, h: string) => `${ruta}\n${h ? `Last full check: ${h}. ` : ''}It watches all the time and checks all of it when it opens and every 3 minutes. It waits for each file to finish downloading. What was already used goes to the «usados» folder, and what you take out of here, to «no-sirvió».`,
  },
})
