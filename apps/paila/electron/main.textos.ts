// Los textos del proceso principal de PAILA (el aviso al cerrar con PAILA trabajando o con algo largo en curso, y cómo se llama lo que está haciendo,
// que entra en "PAILA está …"), en castellano y en inglés (ver @paila/shared/idioma).
import { textos } from '@paila/shared/idioma'

export const T = textos({
  trabajando: { es: 'PAILA está trabajando', en: 'PAILA is working' },
  seguir: { es: 'Seguir', en: 'Keep going' },
  frenar: { es: 'Frenar y cerrar', en: 'Stop and close' },
  esta: { es: (what: string) => `PAILA está ${what}.`, en: (what: string) => `PAILA is ${what}.` },
  // los dos avisos dicen lo mismo de lo ya hecho que el resto de la app: se deshace, menos lo borrado para siempre (D229, E192)
  siCerras: {
    es: 'Si cerrás ahora, frena en el archivo que está y lo que falta queda sin hacer. Lo que ya hizo queda anotado y se puede deshacer desde el Historial, menos lo que se haya borrado para siempre.',
    en: "If you close now, it stops at the current file and the rest is left undone. What it already did is recorded and can be undone from the History, except what was deleted for good.",
  },
  enSegundoPlano: { es: 'Seguir en segundo plano', en: 'Keep going in the background' },
  noCerrar: { es: 'No cerrar', en: "Don't close" },
  enCurso: { es: (que: string) => `PAILA todavía está con: ${que}.`, en: (que: string) => `PAILA is still working on: ${que}.` },
  siSigue: {
    es: 'En segundo plano, PAILA queda como un ícono junto al reloj, avisa cuando termina y se cierra sola. Si frenás, lo que ya hizo queda anotado y se puede deshacer desde el Historial, menos lo que se haya borrado para siempre.',
    en: "In the background, PAILA stays as an icon next to the clock, lets you know when it's done and closes by itself. If you stop, what it already did is recorded and can be undone from the History, except what was deleted for good.",
  },
  revisando: { es: 'revisando lo que quedó a medias la última vez', en: 'checking what was left half done last time' },
  cambiando: { es: 'cambiando archivos', en: 'changing files' },
})
