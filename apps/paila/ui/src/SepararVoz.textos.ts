// Los textos de la sección Separar voz (SepararVoz.tsx), en castellano e inglés. Los nombres de los archivos que PAILA
// escribe («(Acapella)», «Acapellas e instrumentales (PAILA)») no se traducen: los arma core/stems/separar.ts.
import { cant, num, textos } from '@paila/shared/idioma'
import { RESTO, RESTO_TIP } from '@paila/shared/stems-nombres'

export const T = textos({
  titulo: { es: 'Separar voz', en: 'Separate vocals' },
  escucharlo: { es: 'Tocá para escucharlo', en: 'Click to play it' },
  sub: { es: 'La acapella y el instrumental de uno o pocos temas, o sus 4 partes. El original no se toca.', en: 'The acapella and the instrumental of one or a few tracks, or their 4 parts. The original is never touched.' },
  intro: {
    es: `Saca la **acapella** y el **instrumental** de uno o pocos temas, o los separa en **4 partes**: voz, batería, bajo e ${RESTO.es.toLowerCase()}. El tema original no se toca: lo separado va a su propia carpeta y se puede deshacer desde acá o desde el Historial.`,
    en: `Takes the **acapella** and the **instrumental** out of one or a few tracks, or splits them into **4 parts**: vocals, drums, bass and ${RESTO.en.toLowerCase()}. The original track is never touched: what you separate goes to its own folder and can be undone here or from the History.`,
  },
  introTip: {
    es: 'Lo hace un modelo de inteligencia artificial que corre en tu compu, sin internet: SCNet, de starrytong, con licencia MIT (el mismo para voz e instrumental y para 4 partes). Cada tema tarda unas dos veces lo que dura, así que conviene de a pocos. Medido contra las acapellas oficiales de un disco, la voz sale muy parecida a la original.',
    en: 'An artificial intelligence model does it, running on your computer, offline: SCNet, by starrytong, MIT license (the same one for vocals and instrumental and for 4 parts). Each track takes about twice its length, so it works best a few at a time. Measured against the official acapellas of an album, the vocals come out very close to the original.',
  },
  // el modelo
  faltaModelo: { es: (mb: string) => `Primero hay que bajar el modelo y el motor que lo corre: se bajan una sola vez (${mb}) y quedan en tu compu.`, en: (mb: string) => `First you need to download the model and the engine that runs it: they're downloaded only once (${mb}) and stay on your computer.` },
  bajar: { es: (mb: string) => `Bajar (${mb})`, en: (mb: string) => `Download (${mb})` },
  modeloTip: {
    es: 'Se bajan de un lugar fijo y PAILA revisa con su huella que lleguen idénticos antes de usarlos: SCNet (de starrytong, MIT), en la versión de audiojs en Hugging Face; el motor, onnxruntime de Microsoft (MIT), que corre en el procesador. No viajan con el instalador para que no pese de más a quien no los usa.',
    en: "They're downloaded from a fixed place and PAILA checks their fingerprint so they arrive identical before using them: SCNet (by starrytong, MIT), in the audiojs version on Hugging Face; the engine, Microsoft's onnxruntime (MIT), which runs on the processor. They don't come with the installer so it isn't heavier for people who don't use them.",
  },
  seBaja: { es: (que: string) => `Se baja: ${que}.`, en: (que: string) => `Downloads: ${que}.` },
  menosDeUnMega: { es: 'menos de 1 MB', en: 'under 1 MB' },
  archivo: { es: (nombre: string, mb: string, licencia: string) => `${nombre} (${mb}, licencia ${licencia})`, en: (nombre: string, mb: string, licencia: string) => `${nombre} (${mb}, ${licencia} license)` },
  usaElMismo: { es: 'Usa el mismo modelo que «Voz e instrumental»: ya está listo.', en: 'It uses the same model as “Vocals and instrumental”: it is ready.' },
  // la opción lenta
  faltaLenta: { es: (mb: string) => `La opción lenta usa otro modelo, opcional: se baja una sola vez (${mb}) y queda en tu compu.`, en: (mb: string) => `The slow option uses another, optional model: it's downloaded only once (${mb}) and stays on your computer.` },
  listoLenta: { es: 'Modelo de la opción lenta listo. {quitar}', en: 'Slow option model ready. {quitar}' },
  lentaTip: {
    es: (x: number) => `Un modelo más fino para la voz: el BS-RoFormer de anvuew (licencia GPL-3.0, 104 MB). Medido contra acapellas oficiales, la voz y el instrumental salen más limpios que con el de todos los días, pero tarda unas ${num(x)} veces más (x${num(x)}). Para uno o dos temas que importan, no para muchos.`,
    en: (x: number) => `A finer model for vocals: anvuew's BS-RoFormer (GPL-3.0 license, 104 MB). Measured against official acapellas, vocals and instrumental come out cleaner than with the everyday one, but it takes about ${num(x)} times longer (x${num(x)}). For one or two tracks that matter, not for many.`,
  },
  // los modelos de antes
  viejos: { es: (mb: string) => `Quedaron modelos de antes que PAILA ya no usa (${mb}). Lo que ya separaste con ellos sigue igual.`, en: (mb: string) => `There are old models PAILA no longer uses (${mb}). What you already separated with them stays the same.` },
  viejosTip: {
    es: 'MDX-Net Inst_HQ_3 y HT-Demucs, los que usaba PAILA hasta diciembre de 2026. Los pesos de HT-Demucs son «solo para investigación» según su autor, así que PAILA dejó de usarlos y no los vuelve a bajar. Se borran solo de la carpeta de modelos de PAILA: tu música y lo separado no se tocan.',
    en: "MDX-Net Inst_HQ_3 and HT-Demucs, the ones PAILA used until December 2026. HT-Demucs's weights are «for research only» according to its author, so PAILA stopped using them and won't download them again. They're deleted only from PAILA's models folder: your music and what you separated aren't touched.",
  },
  borrarViejos: { es: 'Borrarlos', en: 'Delete them' },
  borrarViejosPreg: { es: (mb: string) => `¿Borrar los modelos viejos (${mb}) de la carpeta de modelos de PAILA? No se pueden recuperar, pero PAILA ya no los usa.`, en: (mb: string) => `Delete the old models (${mb}) from PAILA's models folder? They can't be recovered, but PAILA no longer uses them.` },
  modeloListo: { es: 'Modelo listo. {quitar}', en: 'Model ready. {quitar}' },
  quitar: { es: 'Quitarlo', en: 'Remove it' },
  megas: { es: 'MB', en: 'MB' },
  gigas: { es: 'GB', en: 'GB' },
  // la carpeta
  vaA: { es: 'Lo separado va a **{carpeta}**. {info}', en: 'What you separate goes to **{carpeta}**. {info}' },
  carpetaTip: {
    es: 'Una carpeta adentro de tu Música, que cuenta como Producción: PAILA nunca la renombra ni la reorganiza, y Duplicados no la compara con tus temas. Cada archivo se llama «Artista - Título (Acapella) 95 BPM Am.flac»: el BPM y el tono van en el nombre, como se acostumbra con las acapellas. Salen en FLAC de 24 bits (sin perder calidad), con los tags y la tapa del original.',
    en: 'A folder inside your Music that counts as Production: PAILA never renames or reorganizes it, and Duplicates doesn\'t compare it with your tracks. Each file is named «Artist - Title (Acapella) 95 BPM Am.flac»: the BPM and key go in the name, as is usual with acapellas. They are 24-bit FLAC (no quality lost), with the original\'s tags and cover.',
  },
  cambiar: { es: 'Cambiar', en: 'Change' },
  deFabrica: { es: 'Volver a la de fábrica', en: 'Back to the default' },
  abrirCarpeta: { es: 'Abrir la carpeta', en: 'Open the folder' },
  // elegir temas
  elegir: { es: 'Elegir temas', en: 'Choose tracks' },
  buscar: { es: 'Buscá por artista, título o nombre del archivo', en: 'Search by artist, title or file name' },
  arrastrar: { es: 'También podés arrastrar temas de «Tu música» hasta «Separar voz», en la barra de la izquierda.', en: 'You can also drag tracks from “Your music” onto «Separate vocals», in the left bar.' },
  nada: { es: 'No hay temas con eso.', en: 'No tracks match that.' },
  separar: { es: 'Separar', en: 'Separate' },
  enCola: { es: 'En la cola', en: 'In the queue' },
  notaTip: { es: 'La nota de calidad del archivo (de A+ a F). Con un archivo en mala calidad la separación sale peor.', en: 'The quality grade of the file (A+ to F). With a poor-quality file the separation comes out worse.' },
  // mala calidad
  bajaUno: {
    es: (nombre: string, nota: string) => `**${nombre}** está en nota ${nota}: la separación sale un poco peor que con una versión buena. ¿Lo mandás a «Mejorar calidad» y lo separás cuando llegue uno mejor?`,
    en: (nombre: string, nota: string) => `**${nombre}** is graded ${nota}: the separation comes out a bit worse than with a good version. Send it to "Improve quality" and separate it when a better one arrives?`,
  },
  bajaVarios: {
    es: (n: number, notas: string) => `${cant(n, 'tema está', 'temas están')} en mala calidad (nota ${notas}): la separación sale un poco peor que con una versión buena. ¿Los mandás a «Mejorar calidad» y los separás cuando lleguen mejores?`,
    en: (n: number, notas: string) => `${cant(n, 'track is', 'tracks are')} in poor quality (grade ${notas}): the separation comes out a bit worse than with a good version. Send them to "Improve quality" and separate them when better ones arrive?`,
  },
  bajaTip: {
    es: 'Medido con un disco contra sus partes oficiales: un MP3 de 320 o de 192 separa igual que el original sin pérdida. Uno de 128 (nota D), o uno de 128 inflado a 320 (nota F), saca la voz y el instrumental un poco menos limpios; uno de 96 (nota F), bastante más. No es dramático: si no conseguís uno mejor, separalo igual.',
    en: 'Measured on an album against its official parts: a 320 or 192 MP3 separates the same as the lossless original. A 128 one (grade D), or a 128 one inflated to 320 (grade F), gets slightly less clean vocals and instrumental; a 96 one (grade F), noticeably more. It isn\'t dramatic: if you can\'t find a better one, separate it anyway.',
  },
  buscarMejor: { es: 'Buscar uno mejor', en: 'Find a better one' },
  separarIgual: { es: 'Separar igual', en: 'Separate anyway' },
  // la cola
  cola: { es: 'Separando', en: 'Separating' },
  unidad: { es: 'pedazos', en: 'chunks' },
  cortar: { es: 'Parar', en: 'Stop' },
  sacar: { es: 'Sacar', en: 'Remove' },
  tarda: { es: (min: number) => (min <= 1 ? 'cerca de 1 min' : `unos ${min} min`), en: (min: number) => (min <= 1 ? 'about 1 min' : `about ${min} min`) },
  ahora: { es: 'ahora', en: 'now' },
  // esperando
  esperando: { es: 'Esperando uno mejor', en: 'Waiting for a better one' },
  esperandoTip: {
    es: 'Están en «Mejorar calidad». Cuando reemplaces el archivo por uno mejor (por ejemplo, con la Bandeja), la nota cambia y lo podés separar.',
    en: 'They\'re in "Improve quality". When you replace the file with a better one (for example, with the Inbox), its grade changes and you can separate it.',
  },
  desde: { es: (d: string) => `desde el ${d}`, en: (d: string) => `since ${d}` },
  // lo separado
  hechos: { es: 'Ya separados', en: 'Already separated' },
  ningunoHecho: { es: 'Todavía no separaste ningún tema.', en: "You haven't separated any track yet." },
  acapella: { es: 'Acapella', en: 'Acapella' },
  bateria: { es: 'Batería', en: 'Drums' },
  bajo: { es: 'Bajo', en: 'Bass' },
  resto: RESTO,
  restoTip: RESTO_TIP,
  separarEn: { es: 'Separar en:', en: 'Separate into:' },
  modoVoz: { es: 'Voz e instrumental', en: 'Vocals and instrumental' },
  modoLenta: { es: (x: number) => `Voz e instrumental, más fina (más lenta, x${num(x)})`, en: (x: number) => `Vocals and instrumental, finer (slower, x${num(x)})` },
  modoCuatro: { es: `4 partes: voz, batería, bajo e ${RESTO.es.toLowerCase()}`, en: `4 parts: vocals, drums, bass and ${RESTO.en.toLowerCase()}` },
  modoTip: {
    es: `Voz e instrumental: la acapella y la pista sin voz. Más fina: lo mismo con un modelo más lento que limpia mejor la voz. En 4 partes: voz, batería, bajo e ${RESTO.es.toLowerCase()}, cada tema en su propia carpeta; al bajo se le saca lo agudo que se le cuela (platillos, ataques), que pasa a ${RESTO.es.toLowerCase()}. Voz e instrumental y 4 partes usan SCNet (de starrytong, licencia MIT) y tardan unas dos veces lo que dura el tema. Todo se separa en tu compu, sin internet.`,
    en: `Vocals and instrumental: the acapella and the track without vocals. Finer: the same with a slower model that cleans vocals better. In 4 parts: vocals, drums, bass and ${RESTO.en.toLowerCase()}, each track in its own folder; the high end that leaks into the bass (cymbals, attacks) is taken out and goes to ${RESTO.en.toLowerCase()}. Vocals and instrumental and 4 parts use SCNet (by starrytong, MIT license) and take about twice the track's length. Everything is separated on your computer, offline.`,
  },
  enCuatro: { es: 'en 4', en: 'in 4' },
  enLenta: { es: 'más fina', en: 'finer' },
  instrumental: { es: 'Instrumental', en: 'Instrumental' },
  escuchar: { es: (que: string) => `Escuchar: ${que}`, en: (que: string) => `Listen: ${que}` },
  mostrar: { es: 'Mostrar en la carpeta', en: 'Show in folder' },
  deshacer: { es: 'Deshacer', en: 'Undo' },
  deshacerPreg: { es: (n: string) => `¿Mandar lo que separaste de «${n}» a la papelera de PAILA? El tema original sigue igual.`, en: (n: string) => `Send what you separated from «${n}» to PAILA's trash? The original track stays the same.` },
  deshecho: { es: (n: number) => `${cant(n, 'archivo fue', 'archivos fueron')} a la papelera de PAILA`, en: (n: number) => `${cant(n, 'file went', 'files went')} to PAILA's trash` },
  desconectado: { es: 'Disco no conectado', en: 'Drive not connected' },
  quitada: { es: 'En una carpeta que sacaste de PAILA', en: 'In a folder you removed from PAILA' },
  quitadaTip: { es: 'Los archivos siguen en esa carpeta; PAILA ya no la mira. Si la volvés a agregar en «Tus discos», se pueden escuchar desde acá.', en: 'The files are still in that folder; PAILA no longer looks at it. Add it again under “Your drives” to play them from here.' },
})
