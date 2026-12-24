// Dónde está ahora un tema que PAILA ya renombró en el disco y todavía no anotó en la base: al cambiar nombre y tags juntos
// (core/changes-file.ts) pasan varios segundos entre una cosa y la otra. Sin esto, el reproductor lo buscaba con el nombre viejo y se
// quedaba sin audio (apps/paila/electron/media.ts). Solo para leer: la base sigue siendo la que manda.
export const dePaso = new Map<number, string>()
