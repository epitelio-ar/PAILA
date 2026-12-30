// Cómo se llaman los lugares de PAILA, en los dos idiomas y una sola vez: las solapas de arriba, las partes de Arreglar que otros textos
// nombran y las categorías de Configuración. De acá salen los menús (marco.ts, nav.ts, cfg-categorias.ts) y los textos que mandan a uno,
// también los del núcleo y los de NAPIA. Un texto no puede nombrar un lugar que no existe: tests/lugares.test.ts.
const lugar = (es: string, en: string) => ({ es, en })

export const LUGAR = {
  inicio: lugar('Inicio', 'Home'), musica: lugar('Tu música', 'Your music'), bandeja: lugar('Bandeja', 'Inbox'), arreglar: lugar('Arreglar', 'Fix'),
  ordenar: lugar('Ordenar todo', 'Organize everything'), nombres: lugar('Nombres y tags', 'Names and tags'), silencios: lugar('Recortar silencios', 'Trim silences'),
  duplicados: lugar('Duplicados', 'Duplicates'), sonido: lugar('Sonido de un vistazo', 'Sound at a glance'), mejorar: lugar('Mejorar calidad', 'Improve quality'), grilla: lugar('Grilla', 'Beat grid'), pendrive: lugar('Pendrive y celular', 'USB stick and phone'), servidor: lugar('Servidor casero', 'Home server'), configuracion: lugar('Configuración', 'Settings'),
} as const

/** Las categorías de Configuración, por su `id` (cfg-categorias.ts). */
export const AJUSTES = {
  general: lugar('General', 'General'), musica: lugar('Tu música', 'Your music'), sonido: lugar('Análisis y sonido', 'Analysis and sound'), internet: lugar('Internet', 'Internet'),
  dj: lugar('DJ', 'DJ'), avanzado: lugar('Avanzado', 'Advanced'), ayuda: lugar('Si algo anda mal', 'If something goes wrong'),
} as const
