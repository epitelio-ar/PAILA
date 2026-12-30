// Los textos de la Bandeja vigilada (core/inboxflow.ts), en castellano y en inglés (ver @paila/shared/idioma).
// `P`: los motivos de la verificación, en par, porque se muestran en el idioma de la pantalla y además se anotan en
// `no-sirvió/motivos.txt`, que queda siempre en castellano (lo que PAILA escribe en tus carpetas no cambia de idioma).
import { num, textos } from '@paila/shared/idioma'

type Par = { es: string; en: string }
const kHz = (hz: number) => num(hz / 1000, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const dB = (x: number) => num(x, { minimumFractionDigits: 1, maximumFractionDigits: 1 })

export const P = {
  noAnalizado: (): Par => ({
    es: 'El tema de tu biblioteca todavía no se analizó: no se puede saber si el nuevo es mejor.',
    en: "The track in your library hasn't been analyzed yet: there's no way to know if the new one is better.",
  }),
  danado: (): Par => ({
    es: 'El archivo nuevo está dañado: tiene partes que no se pueden leer.',
    en: "The new file is damaged: some parts of it can't be read.",
  }),
  conHuecos: (): Par => ({
    es: 'El archivo nuevo tiene cortes (pedazos que no se pueden leer) y el que tenés no.',
    en: "The new file has gaps (bits that can't be read) and yours doesn't.",
  }),
  noEsLoQueDice: (label: string): Par => ({ es: `No es lo que dice ser: ${label}.`, en: `It isn't what it claims to be: ${label}.` }),
  noEsMejor: (grade: string, label: string, old: string): Par => ({
    es: `No es mejor: el nuevo tiene nota ${grade} (${label}) y el que tenés, ${old}.`,
    en: `It isn't better: the new one has grade ${grade} (${label}) and yours, ${old}.`,
  }),
  /** La misma nota que el tuyo: sería mejor solo si suena con más calidad real y se lee entero (core/better.ts). */
  mismaNota: (grade: string, kbps: number | null, old: number | null): Par => {
    const more = kbps != null && old != null && kbps > old, both = kbps != null && old != null
    return {
      es: `No es mejor: tiene la misma nota que el tuyo (${grade})${more ? ' y, aunque suena con más calidad, tiene partes que no se pueden leer' : both ? ` y no suena con más calidad (${kbps} kbps reales contra ${old})` : ''}.`,
      en: `It isn't better: it has the same grade as yours (${grade})${more ? " and, though it sounds better, some parts of it can't be read" : both ? ` and doesn't sound better (${kbps} real kbps versus ${old})` : ''}.`,
    }
  },
  /** Bastante más corto que el tuyo (más que ±3 s o 2 %, o sin la huella para decir que es el mismo audio). */
  duraMenos: (old: number, nuevo: number): Par => ({
    es: `Dura bastante menos que el tuyo: ${nuevo} s contra ${old} s. Puede estar cortado.`,
    en: `It's quite a bit shorter than yours: ${nuevo} s versus ${old} s. It may be cut short.`,
  }),
  /** Bastante más largo que el tuyo: no "cortado" (el autor, 14/12: el nuevo era más largo y el texto decía «o estar cortado»). */
  duraMas: (old: number, nuevo: number): Par => ({
    es: `Dura bastante más que el tuyo: ${nuevo} s contra ${old} s. Puede ser otra versión, más larga.`,
    en: `It's quite a bit longer than yours: ${nuevo} s versus ${old} s. It may be another, longer version.`,
  }),
  hechoDelTuyo: (cut: number): Par => ({
    es: `Parece hecho a partir de un archivo como el tuyo: arriba de ${(cut / 1000).toFixed(1).replace('.', ',')} kHz, donde el tuyo se corta, casi no suma sonido. No es mejor de verdad.`,
    en: `It looks like it was made from a file like yours: above ${kHz(cut)} kHz, where yours cuts off, it adds almost no sound. It isn't really better.`,
  }),
  masFuerte: (nc: number, oc: number): Par => ({
    es: `Es un master más fuerte y con más recortes de volumen (clipping) que el tuyo: ${nc} contra ${oc}.`,
    en: `It's a louder master with more volume clipping than yours: ${nc} versus ${oc}.`,
  }),
}

export const T = textos({
  /** La etiqueta del nuevo cuando está hecho de un archivo como el tuyo: su nota no puede ser mejor que la del tuyo (E55). */
  hechoDelTuyoEtiqueta: { es: 'hecho de un archivo como el tuyo', en: 'made from a file like yours' },
  otroMaster: {
    es: (x: number) => `Es otro master (otra versión final de la grabación): el volumen cambia ${x.toFixed(1).replace('.', ',')} dB. Es el mismo tema, pero no suena idéntico.`,
    en: (x: number) => `It's another master (another final version of the recording): the volume changes by ${dB(x)} dB. It's the same track, but it doesn't sound identical.`,
  },
  sinPareja: {
    es: 'No se parece a ningún tema de tu biblioteca: si es nuevo, sumalo con «Pasar a tu Música».',
    en: "It doesn't look like any track in your library: if it's new, add it with «Move to your Music».",
  },
  faltaba: {
    es: (a: string, t: string, ref: string | null) => `Es «${a} - ${t}», un tema que te faltaba. No reemplaza a nada: sumalo con «Pasar a tu Música».${ref ? ` Ojo: «${ref}» tiene ese título pero suena como otro tema.` : ''}`,
    en: (a: string, t: string, ref: string | null) => `It's «${a} - ${t}», a track you were missing. It doesn't replace anything: add it with «Move to your Music».${ref ? ` Careful: «${ref}» has that title but sounds like another track.` : ''}`,
  },
  noLeer: { es: (m: string) => `No se pudo leer: ${m}`, en: (m: string) => `Couldn't read it: ${m}` },
  dejado: { es: '. PAILA ya no prueba cada rato: tocá «Probar de nuevo»', en: '. PAILA is no longer trying every so often: press «Try again»' },
  reemplazar: {
    es: (name: string, old: string | null, nuevo: string, avisos: string) => `Es el mismo audio que «${name}» y es mejor de verdad (nota ${old} → ${nuevo}).${avisos ? ` ${avisos}` : ''}`,
    en: (name: string, old: string | null, nuevo: string, avisos: string) => `It's the same audio as «${name}» and it's really better (grade ${old} → ${nuevo}).${avisos ? ` ${avisos}` : ''}`,
  },
  /** `subeNota`: la nota del nuevo es más alta (F → A) y aun así no sirve: se dice, para que no parezca un error. */
  noSirve: {
    es: (name: string, problemas: string, subeNota = false) => `Es el mismo audio que «${name}»${subeNota ? ' y tiene mejor nota, pero no conviene reemplazarlo' : ', pero no sirve'}: ${problemas}`,
    en: (name: string, problemas: string, subeNota = false) => `It's the same audio as «${name}»${subeNota ? " and has a better grade, but it isn't worth replacing yours" : ", but it doesn't qualify"}: ${problemas}`,
  },
  /** El mismo audio según la huella, con unos segundos de diferencia (core/better.ts, compararDuracion): pasa con aviso. */
  duraCasi: {
    es: (old: number, nuevo: number) => nuevo > old
      ? `Dura ${nuevo - old} s más que el tuyo (${nuevo} s contra ${old}): por cómo suena es el mismo audio, y lo de más suele ser silencio, aplausos o un fundido más largo.`
      : `Dura ${old - nuevo} s menos que el tuyo (${nuevo} s contra ${old}): por cómo suena es el mismo audio y suele ser silencio o un fundido más corto, pero escuchá el final por las dudas.`,
    en: (old: number, nuevo: number) => nuevo > old
      ? `It's ${nuevo - old} s longer than yours (${nuevo} s versus ${old}): by how it sounds it's the same audio, and the extra is usually silence, applause or a longer fade.`
      : `It's ${old - nuevo} s shorter than yours (${nuevo} s versus ${old}): by how it sounds it's the same audio and it's usually silence or a shorter fade, but listen to the ending just in case.`,
  },
  probable: {
    es: (porTag: boolean, name: string, ojo: string) => `Por el ${porTag ? 'tag' : 'nombre del archivo'} y la duración parece «${name}», pero no se pudo comparar cómo suena: comparalo escuchando antes de reemplazar.${ojo ? ` Ojo: ${ojo}` : ''}`,
    en: (porTag: boolean, name: string, ojo: string) => `From the ${porTag ? 'tag' : 'file name'} and the length it looks like «${name}», but there was no way to compare how it sounds: listen and compare before you replace it.${ojo ? ` Careful: ${ojo}` : ''}`,
  },
  mismo: { es: (name: string, problemas: string) => `Es el mismo audio que «${name}». ${problemas}`, en: (name: string, problemas: string) => `It's the same audio as «${name}». ${problemas}` },
  /** El mismo tema con otra mezcla: ni «mejor» ni «no sirve». `mezcla`: qué cambia (shared/canales.ts); `otros`: lo demás que se vio. */
  otraMezcla: {
    es: (name: string, mezcla: string, otros: string) => `Suena como «${name}». ${mezcla}. Escuchalos antes de reemplazar.${otros ? ` ${otros}` : ''}`,
    en: (name: string, mezcla: string, otros: string) => `It sounds like «${name}». ${mezcla}. Listen to them before you replace it.${otros ? ` ${otros}` : ''}`,
  },
  seParece: { es: (name: string) => `Se parece a «${name}»: escuchalo antes de hacer nada.`, en: (name: string) => `It looks like «${name}»: listen to it before you do anything.` },
  quedoAca: { es: 'Se reemplazó bien. El archivo que llegó no se pudo mover (¿está abierto en otro programa?): queda en su carpeta y no se vuelve a ofrecer.', en: "It was replaced fine. The file that arrived couldn't be moved (is it open in another program?): it stays in its folder and won't be offered again." },
  zipQuedo: { es: (m: string) => `Los temas quedaron bien, pero un ZIP ya usado sigue en la Bandeja: ${m}`, en: (m: string) => `The tracks are fine, but a ZIP that was already used is still in the Inbox: ${m}` },
  cambio: { es: 'Cambió desde la vista previa: revisalo de nuevo', en: 'It changed since the preview: check it again' },
})
