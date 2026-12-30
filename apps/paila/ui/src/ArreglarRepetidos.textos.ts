// Los textos de la puerta «Tengo temas repetidos» (ArreglarRepetidos.tsx).
import { num, textos } from '@paila/shared/idioma'
import type { Razon } from './arreglarCopias'

export const T = textos({
  elegir: { es: (k: number): string => (k === 1 ? '1 para escuchar y elegir' : `${num(k)} para escuchar y elegir`), en: (k: number): string => `${num(k)} to listen to and choose` },
  mas: { es: (k: number) => `Hay ${num(k)} más: aparecen a medida que elegís.`, en: (k: number) => `There are ${num(k)} more: they show up as you choose.` },
  quedarme: { es: 'Quedarme con esta', en: 'Keep this one' },
  quedarmeTip: { es: (k: number): string => (k === 2 ? 'La otra queda lista para ir a la papelera. No se mueve hasta que toques el botón de arriba, y se puede deshacer.' : 'Las otras quedan listas para ir a la papelera. No se mueven hasta que toques el botón de arriba, y se puede deshacer.'), en: (k: number): string => (k === 2 ? 'The other one is set to go to the trash. It stays put until you press the button at the top, and it can be undone.' : 'The others are set to go to the trash. They stay put until you press the button at the top, and it can be undone.') },
  heredaTip: { es: 'Si le falta el disco o algún dato, los toma de la que se va: lo ves arriba antes de aplicar.', en: "If it's missing the album or any detail, it takes them from the one that goes: you see it at the top before applying." },
  dejar: { es: 'Dejar todas', en: 'Keep them all' },
  dejarTip: { es: 'No se toca ninguna y no te lo vuelvo a preguntar.', en: "None of them is touched, and I won't ask again." },
  listas: { es: 'Van a la papelera', en: 'Set to go to the trash' },
  mono: { es: 'mono', en: 'mono' }, // idioma-ok
  'casi-mono': { es: 'casi mono', en: 'almost mono' },
  estereo: { es: 'estéreo', en: 'stereo' },
  mejor: { es: 'suena mejor', en: 'sounds better' },
  peor: { es: 'suena peor', en: 'sounds worse' },
  delDisco: { es: (d: string) => `del disco ${d}`, en: (d: string) => `from the album ${d}` },
  enRecibidos: { es: 'en Recibidos', en: 'in Recibidos' },
  enCarpeta: { es: (d: string) => `en la carpeta ${d}`, en: (d: string) => `in the folder ${d}` },
  archivo: { es: (d: string) => `archivo ${d}`, en: (d: string) => `file ${d}` },
  masLarga: { es: (s: number): string => (s < 60 ? `dura ${s} s más` : `dura ${Math.floor(s / 60)} min ${s % 60} s más`), en: (s: number): string => (s < 60 ? `${s} s longer` : `${Math.floor(s / 60)} min ${s % 60} s longer`) },
  seLlama: { es: (n: string) => `se llama «${n}»`, en: (n: string) => `it's called "${n}"` },
  porque: { es: (p: string) => `Lo que midió PAILA: ${p}.`, en: (p: string) => `What PAILA measured: ${p}.` },
})

/** Por qué están juntos, sin jerga. */
export const RAZON: Record<Razon, string> = textos({
  dura: { es: 'Suenan igual, pero una dura más.', en: 'They sound the same, but one is longer.' },
  volumen: { es: 'Suenan igual, pero una está más fuerte.', en: 'They sound the same, but one is louder.' },
  estereo: { es: 'Suenan casi igual. Escuchalas: puede ser otra mezcla.', en: 'They sound almost the same. Listen: it may be another mix.' },
  parecido: { es: 'Suenan parecido. Escuchalas: puede ser otra mezcla.', en: 'They sound alike. Listen: it may be another mix.' },
  nombres: { es: 'Suenan igual, pero se llaman distinto.', en: 'They sound the same, but they have different names.' },
  discos: { es: 'Suenan igual, pero son de discos distintos.', en: 'They sound the same, but they come from different albums.' },
  remaster: { es: 'Suenan igual, pero una dice que está remasterizada.', en: 'They sound the same, but one says it was remastered.' },
  noIgual: { es: 'Parecen el mismo tema, pero no suenan igual.', en: "They look like the same track, but they don't sound the same." },
  sinComparar: { es: 'Se llaman igual, pero no pude confirmar que suenen igual.', en: "They have the same name, but I couldn't confirm they sound the same." },
  cortos: { es: 'Se llaman igual, pero son muy cortos para compararlos.', en: "They have the same name, but they're too short to compare." },
  version: { es: 'Pueden ser dos versiones del mismo tema.', en: 'They may be two versions of the same track.' },
  dejado: { es: 'Ya habías decidido sobre una de estas.', en: 'You had already decided about one of these.' },
  enDisco: { es: 'Una es parte de un disco.', en: 'One is part of an album.' },
  igual: { es: 'Suenan igual.', en: 'They sound the same.' },
})
