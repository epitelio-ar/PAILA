// Guardar en el disco una lista para conseguir (Exportar, «Bajar con NAPIA», lo que falta de una lista traída). Si no se puede, el error dice
// por qué en palabras. Wanted.export la llama ANTES de marcar los temas como pedidos (E211): quedaban «pedido» aunque el archivo no se
// hubiera escrito.
// Tests: tests/exportar-marca-despues.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import { reemplazar } from './reemplazar'
import { motivo } from './changes.textos'
import { textos } from '@paila/shared/idioma'

const T = textos({
  noSeGuardo: { es: (por: string) => `No se guardó la lista, y ningún tema quedó como pedido. ${por}.`, en: (por: string) => `The list wasn't saved, and no track was marked as requested. ${por}.` },
  sinCarpeta: { es: 'Esa carpeta no está (¿se desconectó el disco?)', en: "That folder isn't there (was the drive disconnected?)" },
})

/**
 * Escribe un temporal al lado y recién entero ocupa el lugar de la anterior (core/reemplazar.ts): con el disco lleno, una lista cortada
 * pisaba la que estaba bien. `carpeta`: crearla si no está (la de NAPIA, en los datos de PAILA; la que elegiste vos no se inventa).
 */
export function guardarLista(file: string, texto: string, o: { carpeta?: boolean } = {}): void {
  const tmp = `${file}.${process.pid}.tmp`
  try {
    if (o.carpeta) fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(tmp, texto, 'utf8')
    reemplazar(tmp, file)
  } catch (e) {
    try { fs.rmSync(tmp, { force: true }) } catch { /* queda el temporal: no molesta */ }
    throw new Error(T.noSeGuardo((e as NodeJS.ErrnoException).code === 'ENOENT' ? T.sinCarpeta : motivo(e).replace(/\.$/, '')), { cause: e })
  }
}
