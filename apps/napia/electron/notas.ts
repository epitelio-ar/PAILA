// "Anotar" en NAPIA (el mismo botón y atajo que en PAILA): saca la captura de la ventana y guarda la nota con NAPIA como pantalla.
// Va a la carpeta de notas de PAILA (notas-de-uso, al lado de su base) para que se vean juntas en Configuración → Notas de uso;
// sin PAILA instalada, a la de NAPIA. Nada sale de la PC (core/notasdeuso.ts).
// Solo para quien hace PAILA (el autor, 05/12 y 06/12): el botón aparece solo con el modo creador prendido en PAILA (core/creador.ts,
// con la clave); a otros no les aparece ni les deja archivos. Con el modo prendido, NAPIA también anota sus tropiezos (core/tropiezos.ts).
import fs from 'node:fs'
import path from 'node:path'
import { app, BrowserWindow } from 'electron'
import { pedido } from './pedidos'
import { appDataDe } from '@paila/shared/appdata'
import { CARPETA_NOTAS, guardarNota } from '@paila/core/notasdeuso'
import { creadorActivo } from '@paila/core/creador'
import { anotarTropiezo, type Tropiezo } from '@paila/core/tropiezos'
import { anotarUso } from '@paila/core/uso'
import { pailaDbCandidates } from '@paila/core/sockseek/paila'
import type { NotaNueva } from '@paila/shared/types'
import type { TrackProgress } from '@paila/shared/napia'

/** La carpeta de notas: la de PAILA si su carpeta de datos existe; si no, la de NAPIA. */
export function carpetaDeNotas(appData: string | undefined, portableDir: string | undefined, propia: string): string {
  for (const db of pailaDbCandidates(appData, portableDir, process.env.PAILA_USER_DATA)) if (fs.existsSync(path.dirname(db))) return path.join(path.dirname(db), CARPETA_NOTAS)
  return path.join(propia, CARPETA_NOTAS)
}

/** La carpeta de datos donde vive el modo creador (la de PAILA; sin PAILA, la de NAPIA). */
const datosCreador = () => path.dirname(carpetaDeNotas(appDataDe(app), process.env.PORTABLE_EXECUTABLE_DIR, app.getPath('userData')))

/** Anota un tropiezo de NAPIA (solo con el modo creador prendido; nunca falla). */
export function tropiezoNapia(tipo: Tropiezo['tipo'], detalle: Record<string, unknown>) {
  try { anotarTropiezo(datosCreador(), { app: 'NAPIA', tipo, detalle }, app.getVersion()) } catch { /* nunca traba nada */ }
}

/** Los temas de una lista que no se consiguieron, con su estado y el motivo (solo con el modo creador). */
export function tropiezosDeLista(lista: string, tracks: TrackProgress[], cortada: boolean) {
  const faltan = tracks.filter((t) => t.state === 'noEncontrado' || t.state === 'fallo')
  if (faltan.length) tropiezoNapia('noEncontrado', { lista, de: tracks.length, cortada, temas: faltan.slice(0, 60).map((t) => ({ artist: t.artist, title: t.title, estado: t.state, detalle: t.detail ?? null })) })
}

export function registerNotas({ win }: { win: () => BrowserWindow | null }) {
  let captura: Buffer | null = null
  const carpeta = () => carpetaDeNotas(appDataDe(app), process.env.PORTABLE_EXECUTABLE_DIR, app.getPath('userData'))
  pedido('notas:hay', () => creadorActivo(datosCreador()))
  // cada clic y cada tramo de scroll (@paila/diseno uso.ts) al registro de uso de PAILA (core/uso.ts), solo con el modo creador
  pedido('notas:uso', (_e, x: unknown) => { anotarUso(datosCreador(), 'NAPIA', app.getVersion(), x) })
  pedido('notas:capturar', async () => {
    captura = null
    try { captura = (await win()?.webContents.capturePage())?.toPNG() ?? null } catch { /* sin captura: la nota vale igual */ }
  })
  pedido('notas:guardar', (_e, n: NotaNueva) => {
    const png = captura; captura = null
    const c = carpeta()
    if (!creadorActivo(path.dirname(c))) throw new Error('sin modo creador')
    fs.mkdirSync(c, { recursive: true })
    return guardarNota(c, { ...n, pantalla: `NAPIA · ${n.pantalla}` }, png)
  })
}
