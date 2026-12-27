// Que node-taglib-sharp lea el año como lo lee el escaneo (core/anio.ts), en todos los formatos: cortaba la fecha antes de sacar el espacio de
// adelante (« 2014» era el año 201) y en un APE leía «20140617» entera, como número. Se carga una vez, desde core/tagio.ts. Tests:
// tests/anio.test.ts.
import { ApeTag, AsfTag, Id3v2FrameIdentifiers, Id3v2Tag, Mpeg4AppleTag, Mpeg4BoxType, XiphComment } from 'node-taglib-sharp'
import { anioDeFecha } from './anio'

function leer<X extends object>(clase: { prototype: X }, fecha: (t: X) => string | null | undefined) {
  const de = Object.getOwnPropertyDescriptor(clase.prototype, 'year')!
  Object.defineProperty(clase.prototype, 'year', { ...de, get(this: X) { const n = parseInt(anioDeFecha(fecha(this)), 10); return n > 0 ? n : 0 } })
}
leer(Id3v2Tag, (t) => t.getTextAsString(Id3v2FrameIdentifiers.TDRC) || t.getTextAsString(Id3v2FrameIdentifiers.TYER))
leer(XiphComment, (t) => t.getFieldFirstValue('DATE'))
leer(ApeTag, (t) => (t as unknown as { getStringValue: (k: string) => string | undefined }).getStringValue('Year'))
leer(AsfTag, (t) => t.getDescriptorString('WM/Year'))
leer(Mpeg4AppleTag, (t) => t.getQuickTimeStrings(Mpeg4BoxType.DAY)[0])
