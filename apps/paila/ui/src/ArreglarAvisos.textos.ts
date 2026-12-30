// Los textos de los avisos de Arreglar (ArreglarAvisos.tsx) y de lo que toma la copia que queda (ArreglarLista.tsx).
import { cant, num, textos } from '@paila/shared/idioma'

const lista = (xs: string[], y: string) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} ${y} ${xs[xs.length - 1]}` : xs[0] ?? '')
const cola = (xs: string[], y: string) => (xs.length ? `: ${lista(xs, y)}.` : '.')

export const T = textos({
  // las listas .m3u de la persona
  listas: {
    es: (l: number, t: number): string => (l === 1 ? `**1** lista tuya deja de encontrar ${cant(t, 'tema', 'temas')} {info}` : `**${num(l)}** listas tuyas dejan de encontrar temas: ${num(t)} entre todas {info}`),
    en: (l: number, t: number): string => (l === 1 ? `**1** playlist file of yours will no longer find ${cant(t, 'track', 'tracks')} {info}` : `**${num(l)}** playlist files of yours will no longer find some tracks: ${num(t)} between them {info}`),
  },
  deCada: { es: (nombre: string, k: number, total: number) => `${nombre}: ${num(k)} de ${num(total)}`, en: (nombre: string, k: number, total: number) => `${nombre}: ${num(k)} of ${num(total)}` },
  yMas: { es: (k: number) => `y ${num(k)} más`, en: (k: number) => `and ${num(k)} more` },
  listasTip: {
    es: (cuales: string) => `${cuales}. Son listas .m3u guardadas entre tu música: anotan dónde está cada tema, y con esto cambia. PAILA no las corrige. Si deshacés, los vuelven a encontrar.`,
    en: (cuales: string) => `${cuales}. They are .m3u files saved among your music: they note where each track is, and this changes it. PAILA doesn't fix them. If you undo, they find the tracks again.`,
  },
  mirandoListas: { es: 'Mirando si alguna lista tuya deja de encontrar temas…', en: 'Checking whether any playlist file of yours will lose tracks…' },
  sinMirarListas: { es: 'No pude mirar si alguna lista .m3u tuya deja de encontrar temas.', en: "I couldn't check whether any .m3u playlist file of yours will lose tracks." },
  // los discos que esperan enteros
  esperan: { es: (k: number, por: string) => `${cant(k, 'tema espera', 'temas esperan')}: ${por}.`, en: (k: number, por: string) => `${cant(k, 'track is waiting', 'tracks are waiting')}: ${por}.` },
  entero: { es: 'Un disco se muda entero.', en: 'An album moves all at once.' },
  faltaA: {
    es: (d: string[], k: number) => (d.length === 1 ? `a «${d[0]}» le ${k === 1 ? 'falta' : 'faltan'} ${cant(k, 'respuesta', 'respuestas')}` : `a ${lista(d.map((x) => `«${x}»`), 'y')} les ${k === 1 ? 'falta' : 'faltan'} ${cant(k, 'respuesta', 'respuestas')} a cada uno`),
    en: (d: string[], k: number) => (d.length === 1 ? `"${d[0]}" still needs ${cant(k, 'answer', 'answers')}` : `${lista(d.map((x) => `"${x}"`), 'and')} still need ${cant(k, 'answer', 'answers')} each`),
  },
  faltaAOtros: { es: (k: number) => `y a otros ${num(k)} discos les faltan respuestas`, en: (k: number) => `and ${num(k)} other albums still need answers` },
  irARepetidos: { es: 'Decidirlo en Temas repetidos', en: 'Decide it in Repeated tracks' },
  irANombres: { es: 'Decidirlo en Nombres y tapas', en: 'Decide it in Names and covers' },
  irALlego: { es: 'Decidirlo en Guardar lo que llegó', en: 'Decide it in Put away what arrived' },
  irACarpetas: { es: 'Decidirlo en Cada tema a su carpeta', en: 'Decide it in Each track to its folder' },
  aca: { es: 'Decidirlo acá', en: 'Decide it here' },
  irAOrdenar: { es: 'Decidirlo en Arreglar todo junto', en: 'Decide it in Fix everything at once' },
  abajo: { es: 'Se decide más abajo, en «Para decidir vos».', en: 'You decide it below, under "For you to decide".' },
  // la copia que queda no toma ningún disco
  noToma: {
    es: (discos: string[]) => ` no toma ningún disco: las copias que se van son de discos distintos (${lista(discos.map((d) => `«${d}»`), 'y')}).`,
    en: (discos: string[]) => ` doesn't take any album: the copies that go are from different albums (${lista(discos.map((d) => `"${d}"`), 'and')}).`,
  },
  noToman: { es: (k: number) => `${num(k)} de las que quedan no toman ningún disco: las copias que se van son de discos distintos.`, en: (k: number) => `${num(k)} of the ones you keep don't take any album: the copies that go are from different albums.` },
  // lo que toma la copia que queda
  tomaFormato: { es: (a: string, b: string, d: string, xs: string[]) => `El ${a} toma el lugar del ${b} en el disco «${d}»${cola(xs, 'y')}`, en: (a: string, b: string, d: string, xs: string[]) => `The ${a} takes the place of the ${b} on the album "${d}"${cola(xs, 'and')}` },
  tomaUna: { es: (d: string, xs: string[]) => `La que queda toma su lugar en el disco «${d}»${cola(xs, 'y')}`, en: (d: string, xs: string[]) => `The one you keep takes its place on the album "${d}"${cola(xs, 'and')}` },
  toman: { es: (k: number, d: string[], xs: string[]) => `Las ${num(k)} que quedan toman su lugar en ${d.length === 1 ? `el disco «${d[0]}»` : 'sus discos'}${cola(xs, 'y')}`, en: (k: number, d: string[], xs: string[]) => `The ${num(k)} you keep take their place on ${d.length === 1 ? `the album "${d[0]}"` : 'their albums'}${cola(xs, 'and')}` },
  datosUna: { es: (xs: string[]) => `La que queda toma lo que le falta${cola(xs, 'y')}`, en: (xs: string[]) => `The one you keep takes what it's missing${cola(xs, 'and')}` },
  datosVarias: { es: (k: number, xs: string[]) => `Las ${num(k)} que quedan toman lo que les falta${cola(xs, 'y')}`, en: (k: number, xs: string[]) => `The ${num(k)} you keep take what they're missing${cola(xs, 'and')}` },
  tomanSuLugar: { es: (k: number) => (k === 1 ? 'y 1 toma su lugar en el disco' : `y ${num(k)} toman su lugar en el disco`), en: (k: number) => (k === 1 ? 'and 1 takes its place on the album' : `and ${num(k)} take their place on the album`) },
  loQueToma: { es: (k: number): string => (k === 1 ? 'Lo que toma la que queda' : 'Lo que toman las que quedan'), en: (k: number): string => (k === 1 ? 'What the one you keep takes' : 'What the ones you keep take') },
  quedoPorTomar: {
    es: (k: number) => `${cant(k, 'copia', 'copias')} que te quedaste ${k === 1 ? 'todavía no tomó' : 'todavía no tomaron'} lo de la que ya está en la papelera.`,
    en: (k: number) => `${cant(k, 'copy', 'copies')} you kept ${k === 1 ? "hasn't" : "haven't"} yet taken what the one already in the trash had.`,
  },
  terminar: { es: (k: number) => `Aplicar ${cant(k, 'cambio', 'cambios')}`, en: (k: number) => `Apply ${cant(k, 'change', 'changes')}` },
  ver: { es: 'Ver', en: 'See' },
  cerrar: { es: 'Cerrar', en: 'Close' },
})
