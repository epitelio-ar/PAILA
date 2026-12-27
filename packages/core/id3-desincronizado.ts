// Los ID3 «desincronizados»: para que un reproductor viejo no confunda un dato con el principio del sonido, después de cada 0xff va un cero de
// más, y hay que sacarlo al leer. En la 2.2 y la 2.3 lo dice la cabecera y va sobre todo junto; en la 2.4 va cuadro por cuadro, y lo dice la
// cabecera (todos) o la marca de cada uno. node-taglib-sharp, en la 2.4, miraba solo la marca: si lo decía solo la cabecera leía los ceros como
// parte del dato. Acá se resuelve una vez, antes de que lea (lo llama core/id3keep.ts): cada cuadro queda con su contenido verdadero y sin
// marca, y el tag se escribe sin desincronizar, que es lo que todos leen bien. Tests: tests/id3-desincronizado.test.ts.
//
// Hay archivos mezclados: la cabecera dice «todos» y algún cuadro sin marca nunca pasó por eso. Se nota porque trae un 0xff seguido de 0xe0 o
// más, que desincronizado no puede existir. Si además trae un «ff 00», ese cero puede ser del dato (una tapa JPEG está llena) y otros
// programas lo sacan igual (ffprobe, TagLib): no se puede saber quién tiene razón. Ahí no se adivina: la cabecera y ese cuadro quedan como están.

const NOMBRE = /^[A-Z0-9 ]{3,4}$/
const enSiete = (b: Buffer, i: number) => ((b[i] & 0x7f) << 21) | ((b[i + 1] & 0x7f) << 14) | ((b[i + 2] & 0x7f) << 7) | (b[i + 3] & 0x7f)
const aSiete = (n: number) => Buffer.from([(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f])

export function sinCeros(b: Buffer): Buffer {
  if (!b.includes(CERO)) return b
  const out = Buffer.alloc(b.length); let n = 0
  for (let i = 0; i < b.length; i++) { out[n++] = b[i]; if (b[i] === 0xff && b[i + 1] === 0) i++ }
  return out.subarray(0, n)
}
const CERO = Buffer.from([0xff, 0])
/** ¿Trae algo que desincronizado no puede existir? */
const nuncaPaso = (b: Buffer) => { for (let i = b.indexOf(0xff); i >= 0; i = b.indexOf(0xff, i + 1)) if (b[i + 1] >= 0xe0) return true; return false }

interface Cuadro { desde: number; cabeza: number; largo: number }
/**
 * Los cuadros, uno atrás del otro, y cómo cierran: 2, justo hasta el relleno o el final; 1, el último dice medir más de lo que queda; 0, no
 * se entienden. El relleno son ceros hasta el final: un cero suelto no alcanza (podía ser el tamaño de un cuadro, leído corrido).
 */
function recorrer(d: Buffer, version: number, desde: number): { cs: Cuadro[]; cierra: 0 | 1 | 2 } {
  const letras = version === 2 ? 3 : 4, cabeza = version === 2 ? 6 : 10, out: Cuadro[] = []
  let relleno = d.length; while (relleno > 0 && d[relleno - 1] === 0) relleno--
  const vale = (i: number) => i === d.length || (i < d.length && (i >= relleno || (i + cabeza <= d.length && NOMBRE.test(d.toString('latin1', i, i + letras)))))
  let p = desde
  if (!vale(p)) return { cs: out, cierra: 0 }
  while (p < relleno) {
    let largo = version === 2 ? d.readUIntBE(p + 3, 3) : version === 3 ? d.readUInt32BE(p + 4) : enSiete(d, p + 4)
    if (version === 4 && !vale(p + cabeza + largo) && vale(p + cabeza + d.readUInt32BE(p + 4))) largo = d.readUInt32BE(p + 4) // iTunes, como en la 2.3
    if (p + cabeza + largo > d.length) { out.push({ desde: p, cabeza, largo: d.length - p - cabeza }); return { cs: out, cierra: 1 } }
    if (!vale(p + cabeza + largo)) return { cs: out, cierra: 0 }
    out.push({ desde: p, cabeza, largo }); p += cabeza + largo
  }
  return { cs: out, cierra: 2 }
}

/**
 * Lo de adentro de un ID3 desincronizado (sin los 10 bytes de la cabecera), con cada cuadro como es. `entera`: ya no hace falta que la cabecera
 * lo diga; si es false hay un cuadro dudoso, y la cabecera tiene que seguir diciéndolo. null: no se entiende; lo lee la librería como
 * puede, y no se escribe (core/id3-control.ts).
 */
export function resolver(d: Buffer, version: number, extendida: boolean): { datos: Buffer; entera: boolean } | null {
  if (version < 4) {
    if (extendida && version === 2) return { datos: sinCeros(d), entera: true } // ahí esa marca es «comprimido»: no se lee
    const junto = sinCeros(d), desde = (b: Buffer) => (extendida && b.length > 4 ? 4 + b.readUInt32BE(0) : 0)
    // hay programas que en la 2.3 lo hacen cuadro por cuadro, contando los ceros en el largo: vale la lectura que cierra mejor
    const todo = recorrer(junto, version, desde(junto)), suelto = recorrer(d, version, desde(d))
    if (!todo.cierra && !suelto.cierra) return null
    if (todo.cierra >= suelto.cierra) return { datos: junto, entera: true }
    return { entera: true, datos: Buffer.concat([d.subarray(0, desde(d)), ...suelto.cs.map((c) => {
      const h = Buffer.from(d.subarray(c.desde, c.desde + c.cabeza)), x = sinCeros(d.subarray(c.desde + c.cabeza, c.desde + c.cabeza + c.largo))
      if (version === 2) h.writeUIntBE(x.length, 3, 3); else h.writeUInt32BE(x.length, 4)
      return Buffer.concat([h, x])
    })]) }
  }
  const desde = extendida && d.length > 4 ? enSiete(d, 0) : 0, { cs, cierra } = recorrer(d, 4, desde)
  if (!cierra) return null
  const partes = cs.map((c) => {
    const h = Buffer.from(d.subarray(c.desde, c.desde + c.cabeza)), x = d.subarray(c.desde + c.cabeza, c.desde + c.cabeza + c.largo), limpio = sinCeros(x)
    let duda = !(h[9] & 2) && limpio.length < x.length && nuncaPaso(x)
    if (duda && h[9] & 1 && x.length > 4) { // trae anotado cuánto mide el dato: con eso se sabe
      const dice = enSiete(x, 0) + 4
      if (dice === x.length) return { h, x, limpio: x, duda: false }
      if (dice === limpio.length) duda = false
    }
    return { h, x, limpio, duda }
  })
  const entera = !partes.some((p) => p.duda)
  return { entera, datos: Buffer.concat([d.subarray(0, desde), ...partes.flatMap(({ h, x, limpio, duda }) => {
    if (entera) { aSiete(limpio.length).copy(h, 4); h[9] &= ~2; return [h, limpio] }
    if (!duda) { aSiete(x.length).copy(h, 4); if (limpio.length < x.length) h[9] |= 2 } // con la marca, la librería también lo lee bien
    return [h, x]
  })]) }
}
