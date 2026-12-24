// Ayuda de los tests: un «archivo» que deja de responder a mitad de la lectura, o que contesta de a poco, sin disco roto de por medio.
// Es una tubería con nombre de Windows: ffmpeg y ffprobe la abren como un archivo cualquiera y esperan lo que nunca llega.
import net from 'node:net'

export interface ArchivoFalso { ruta: string; cerrar: () => Promise<void> }
let n = 0

/** `cada` null: entrega `hasta` bytes y se calla. Si no, entrega todo en `partes`, una cada `cada` ms. */
export async function archivoLento(datos: Buffer, o: { hasta?: number; cada?: number; partes?: number }): Promise<ArchivoFalso> {
  const ruta = `\\\\.\\pipe\\paila-test-${process.pid}-${n++}`, abiertos = new Set<net.Socket>()
  const srv = net.createServer((s) => {
    abiertos.add(s)
    s.on('error', () => {}).on('close', () => abiertos.delete(s))
    if (!o.cada) { s.write(datos.subarray(0, o.hasta)); return }
    const paso = Math.ceil(datos.length / o.partes!)
    let va = 0
    const iv = setInterval(() => {
      if (va >= datos.length || s.destroyed) { clearInterval(iv); s.end(); return }
      s.write(datos.subarray(va, va + paso)); va += paso
    }, o.cada)
  })
  await new Promise<void>((r) => srv.listen(ruta, r))
  return { ruta, cerrar: () => { for (const s of abiertos) s.destroy(); return new Promise((r) => srv.close(() => r())) } }
}
