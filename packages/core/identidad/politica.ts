// EL punto que dice qué propone PAILA sola con cada respuesta de «¿son el mismo?» (core/identidad/mismo.ts), y el número del
// criterio. Sin lógica: una tabla. Cambiar qué se tilda sola es cambiar un renglón de acá; Duplicados, Ordenar y el Inicio leen de acá.
// Lo único que prueba que dos archivos son el mismo es el audio idéntico. Lo que «suena igual» no se sabe si es la misma versión.

/**
 * El número del criterio con que se arman los grupos y se propone para la papelera: sube cada vez que cambia qué se propone.
 * Lo guardado o propuesto con otro número no vale (core/repetidos-guardados.ts). 2 = core/identidad; 3 = «idéntico» y «suena igual»; 4 = solo lo
 * idéntico se tilda solo (D247). Quien cambia `TILDA_SOLA` sube este número: si no, vale lo que guardó la versión anterior.
 */
export const CRITERIO = 4

/**
 * Qué propone PAILA sola con cada respuesta del módulo, en cada pantalla. `duplicados`: el grupo sale tildado en Duplicados (la
 * persona todavía tiene que apretar «Sumar»). `ordenar`: «Ordenar todo» lo suma sola a lo que se va a aplicar.
 * Solo lo idéntico se tilda solo (decisión del dueño, 27/12, D247): lo que suena igual se muestra en «Para mirar» y elige la persona.
 */
export const TILDA_SOLA = {
  identico: { duplicados: true, ordenar: true },
  igual: { duplicados: false, ordenar: false },
} as const
/** ¿«Ordenar todo» suma sola lo que sobra de ese grupo, por la copia `keep`? */
export const sumaSola = (g: { level: string; decidir?: boolean; keep: number | null }) =>
  !g.decidir && g.keep != null && (g.level === 'exact' ? TILDA_SOLA.identico.ordenar : g.level === 'quality' && TILDA_SOLA.igual.ordenar)
interface Grupo { level: string; van: { ya?: 'lista' | 'sola' }[]; espera?: boolean }
/**
 * En qué está un grupo de Duplicados, para TODAS las cuentas (el Inicio, Ordenar y sus cartas): nadie más lo deduce por su lado.
 *   'decidir'   algo del grupo espera a la persona: una carta en Ordenar, «para decidir vos» en el Inicio.
 *   'sola'      lo que falta lo suma Ordenar sola: hoy, solo los idénticos (nivel 'exact').
 *   'en-lista'  ya está en lo que se va a aplicar (lo sumó la persona o PAILA).
 *   'version'   otra versión: no se propone ni se pregunta.
 *   'resuelto'  la persona dijo que se quedan: no hay nada para hacer.
 * Qué va y qué espera lo dice, archivo por archivo, core/repetidos-mirar.ts.
 */
export type EstadoGrupo = 'en-lista' | 'sola' | 'decidir' | 'version' | 'resuelto'
export function estadoDeGrupo(g: Grupo): EstadoGrupo {
  if (g.espera) return 'decidir'
  if (g.van.some((v) => v.ya === 'sola')) return 'sola'
  return g.van.some((v) => v.ya === 'lista') ? 'en-lista' : g.level === 'version' ? 'version' : 'resuelto'
}
