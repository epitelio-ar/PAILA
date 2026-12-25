// Los textos del control de calidad de NAPIA (control.ts): cómo termina un tema que no llegó en una copia que sirva y por qué se
// apartó la última, en castellano y en inglés (ver @paila/shared/idioma).
import { textos } from '@paila/shared/idioma'

export const T = textos({
  soloLentas: { es: 'Solo se encontró en fuentes muy lentas. Probá más tarde.', en: 'Only found from very slow sources. Try again later.' },
  soloMuestra: {
    es: 'Solo se encontró trucho: mientras bajaba, ya sonaba mal, y se paró. «Buscar de otra forma» te propone búsquedas más simples.',
    en: 'Only found bogus: it already sounded bad while downloading, so it was stopped. “Search another way” suggests simpler searches.',
  },
  suenaOtra: { es: 'suena distinto a la tuya: en vivo, remix u otro master', en: 'sounds different from yours: live, remix or another master' },
  esOtroTema: { es: 'por el sonido, es otro tema', en: 'by its sound, it is another track' },
  noPaso: {
    es: 'Bajó, pero no se pudo pasar a tu carpeta: el archivo está en uso, o el disco está lleno o desconectado.',
    en: "It downloaded, but couldn't be moved to your folder: the file is in use, or the disk is full or disconnected.",
  },
  yaNoEsta: { es: 'Bajó, pero el archivo ya no está: no se pudo pasar a tu carpeta.', en: "It downloaded, but the file is gone: it couldn't be moved to your folder." },
  noEsMusica: { es: 'Por dentro no es música', en: "Inside, it isn't music" },
  esOtra: { es: (v: string) => `Es otra versión (${v}), no la que pediste`, en: (v: string) => `It's another version (${v}), not the one you asked for` },
  soloOtra: {
    es: (v: string) => `Solo se encontró otra versión (${v}): quedó en «descartados». «Buscar de otra forma» te deja verla o buscar más simple.`,
    en: (v: string) => `Only another version was found (${v}): it was left in “descartados”. “Search another way” lets you see it or search more simply.`,
  },
})
