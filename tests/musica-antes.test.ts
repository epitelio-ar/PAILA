// El plan para rearmar la Música como estaba antes de PAILA (scripts/musica-antes-plan.ts) y la carpeta que lo guarda:
// D:\PAILA-trabajo\Música-antes-de-PAILA es la reconstrucción del autor y no se toca (ni pruebas, ni robocopy encima).
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { armarPlan, carpetaDePaila, type Entrada } from '../scripts/musica-antes-plan'
import { carpetaSegura } from '../scripts/musica-antes-aplicar'

function entrada(over: Partial<Entrada> = {}): Entrada {
  return {
    antes: [], hoy: new Map(), papelera: [], reemplazos: [], movSinId: [], carpeta: new Map(), idPorRuta: new Map(),
    buscar: () => null, dePaila: () => null, copias: new Map(), origen: new Map(), historia: new Map(), ...over,
  }
}
const hoy = (rel: string, size = 10, extra: Partial<{ trashed: boolean; missing: boolean }> = {}) => ({ rel, size, trashed: false, missing: false, ...extra })

describe('plan de la Música de antes', () => {
  it('un tema movido y renombrado vuelve a su lugar de antes, con su fecha', () => {
    const p = armarPlan(entrada({
      antes: [{ id: 1, rel: 'Rock/01 tema.mp3', size: 10, mtime: 1000 }],
      hoy: new Map([[1, hoy('Biblioteca/Banda/Tema.mp3')]]),
      carpeta: new Map([['Biblioteca/Banda/Tema.mp3', 10]]),
    }))
    expect(p.ops).toEqual([{ tipo: 'mover', from: 'Biblioteca/Banda/Tema.mp3', to: 'Rock/01 tema.mp3', id: 1, por: 'movido' }])
    expect(p.temas[0]).toMatchObject({ id: 1, rel: 'Rock/01 tema.mp3', mtime: 1000, fin: null })
  })

  it('lo de la papelera vuelve; lo vaciado se busca afuera y, si no aparece, va a la lista de lo que falta', () => {
    const p = armarPlan(entrada({
      antes: [{ id: 1, rel: 'A/uno.mp3', size: 5, mtime: 1 }, { id: 2, rel: 'A/dos.mp3', size: 6, mtime: 1 }, { id: 3, rel: 'A/tres.mp3', size: 7, mtime: 1 }],
      hoy: new Map([[1, hoy('A/uno.mp3', 5, { trashed: true })], [2, hoy('A/dos.mp3', 6, { trashed: true })], [3, hoy('A/tres.mp3', 7, { trashed: true })]]),
      papelera: [
        { fileId: 1, origRel: 'A/uno.mp3', trashRel: '_PAILA/papelera/t/A/uno.mp3', at: '2026-10-24', size: 5 },
        { fileId: 2, origRel: 'A/dos.mp3', trashRel: '_PAILA/papelera/t/A/dos.mp3', at: '2026-12-05', size: 6 },
        { fileId: 3, origRel: 'A/tres.mp3', trashRel: '_PAILA/papelera/t/A/tres.mp3', at: '2026-12-08', size: 7 },
      ],
      carpeta: new Map([['_PAILA/papelera/t/A/uno.mp3', 5]]),
      buscar: (rutas, size) => (rutas[0].endsWith('dos.mp3') ? { src: 'F:/copia/_PAILA/papelera/t/A/dos.mp3', como: 'copia vieja, mismo lugar', size } : null),
    }))
    expect(p.ops).toContainEqual({ tipo: 'mover', from: '_PAILA/papelera/t/A/uno.mp3', to: 'A/uno.mp3', id: 1, por: 'papelera' })
    expect(p.ops).toContainEqual(expect.objectContaining({ tipo: 'traer', src: 'F:/copia/_PAILA/papelera/t/A/dos.mp3', to: 'A/dos.mp3' }))
    expect(p.faltan).toEqual([{ id: 3, rel: 'A/tres.mp3', por: 'papelera' }])
    expect(p.temas.find((t) => t.id === 1)?.fin).toBe('2026-10-24') // los tags que se escribieron después no son de este archivo
  })

  it('un reemplazo: vuelve el original y sale la versión nueva', () => {
    const p = armarPlan(entrada({
      antes: [{ id: 1, rel: 'A/tema.mp3', size: 5, mtime: 1 }],
      hoy: new Map([[1, hoy('A/tema.flac', 50)]]),
      reemplazos: [{ fileId: 1, oldRel: 'A/tema.mp3', oldTrashRel: '_PAILA/papelera/r/A/tema.mp3', oldSize: 5, newRel: 'A/tema.flac', at: '2026-10-25' }],
      carpeta: new Map([['A/tema.flac', 50], ['_PAILA/papelera/r/A/tema.mp3', 5]]),
      idPorRuta: new Map([['a/tema.flac', 1]]),
    }))
    expect(p.ops).toContainEqual({ tipo: 'mover', from: '_PAILA/papelera/r/A/tema.mp3', to: 'A/tema.mp3', id: 1, por: 'original de un reemplazo' })
    expect(p.ops).toContainEqual({ tipo: 'sacar', rel: 'A/tema.flac', por: 'versión nueva de un reemplazo' })
  })

  it('lo que no tiene número sigue los movimientos al revés, en cadena; la limpieza vuelve desde afuera', () => {
    const p = armarPlan(entrada({
      movSinId: [{ id: 1, from: 'Disco/tapa.jpg', to: 'Biblioteca/X/tapa.jpg' }, { id: 2, from: 'Biblioteca/X/tapa.jpg', to: 'Biblioteca/Y/tapa.jpg' },
        { id: 3, from: 'Disco/basura.txt', to: '_PAILA/papelera/l/Disco/basura.txt' }],
      carpeta: new Map([['Biblioteca/Y/tapa.jpg', 3]]),
      buscar: (rutas) => ({ src: `F:/copia/${rutas[0]}`, como: 'copia vieja, mismo lugar', size: 1 }),
    }))
    expect(p.ops).toContainEqual({ tipo: 'mover', from: 'Biblioteca/Y/tapa.jpg', to: 'Disco/tapa.jpg', id: null, por: 'movido sin número' })
    expect(p.ops).toContainEqual(expect.objectContaining({ tipo: 'traer', src: 'F:/copia/_PAILA/papelera/l/Disco/basura.txt', to: 'Disco/basura.txt' }))
  })

  it('nada vuelve a Biblioteca: un cover.jpg que puso PAILA y después movió Ordenar, sale', () => {
    const p = armarPlan(entrada({
      movSinId: [{ id: 1, from: 'Biblioteca/Tyler/IGOR/cover.jpg', to: 'Biblioteca/Tyler, The Creator/IGOR/cover.jpg' }],
      carpeta: new Map([['Biblioteca/Tyler, The Creator/IGOR/cover.jpg', 3]]),
    }))
    expect(p.ops).toEqual([{ tipo: 'sacar', rel: 'Biblioteca/Tyler, The Creator/IGOR/cover.jpg', por: 'cover.jpg que puso PAILA' }])
  })

  it('una tapa que pisó PAILA vuelve entera desde el respaldo, en su carpeta de antes', () => {
    const p = armarPlan(entrada({
      movSinId: [{ id: 1, from: 'Disco/Folder.jpg', to: 'Biblioteca/X/Folder.jpg' }],
      carpeta: new Map([['Biblioteca/X/Folder.jpg', 3]]),
      copias: new Map([['Biblioteca/X/Folder.jpg', 'F:/respaldos/tags-1/Biblioteca/X/Folder.jpg']]),
    }))
    expect(p.ops).toEqual([
      { tipo: 'sacar', rel: 'Biblioteca/X/Folder.jpg', por: 'tapa que pisó PAILA' },
      { tipo: 'traer', src: 'F:/respaldos/tags-1/Biblioteca/X/Folder.jpg', to: 'Disco/Folder.jpg', id: null, por: 'tapa de antes · respaldo liviano', size: -1 },
    ])
  })

  it('lo que trajo PAILA sale; lo que agregó otro vuelve a donde lo puso', () => {
    const p = armarPlan(entrada({
      carpeta: new Map([['Biblioteca/A/bajado.flac', 1], ['Biblioteca/B/directo.flac', 1], ['Biblioteca/C/mio.flac', 1], ['PAILA - para conseguir/x.flac', 1]]),
      idPorRuta: new Map([['biblioteca/a/bajado.flac', 10], ['biblioteca/b/directo.flac', 11], ['biblioteca/c/mio.flac', 12], ['paila - para conseguir/x.flac', 13]]),
      origen: new Map([[10, 'Lista pegada 2-11-2026/bajado.flac'], [11, 'Biblioteca/B/otro nombre.flac'], [12, 'Rap/Rap Set/mio.flac']]),
    }))
    expect(p.ops).toContainEqual({ tipo: 'sacar', rel: 'Biblioteca/A/bajado.flac', por: 'bajado por NAPIA (carpeta de PAILA)' })
    expect(p.ops).toContainEqual({ tipo: 'sacar', rel: 'Biblioteca/B/directo.flac', por: 'bajado por NAPIA (carpeta de PAILA)' })
    expect(p.ops).toContainEqual({ tipo: 'sacar', rel: 'PAILA - para conseguir/x.flac', por: 'bajado por NAPIA (carpeta de PAILA)' })
    expect(p.ops).toContainEqual(expect.objectContaining({ tipo: 'mover', from: 'Biblioteca/C/mio.flac', to: 'Rap/Rap Set/mio.flac' }))
    expect(carpetaDePaila('Recibidos/a.mp3')).toBe(true)
    expect(carpetaDePaila('Rock/PAILA - no/a.mp3')).toBe(false)
  })

  it('avisa los choques: dos que quieren el mismo lugar, o un lugar ocupado por algo que se queda', () => {
    const p = armarPlan(entrada({
      antes: [{ id: 1, rel: 'A/x.mp3', size: 1, mtime: 1 }, { id: 2, rel: 'A/x.mp3', size: 1, mtime: 1 }, { id: 3, rel: 'B/y.mp3', size: 1, mtime: 1 }],
      hoy: new Map([[1, hoy('Biblioteca/1.mp3', 1)], [2, hoy('Biblioteca/2.mp3', 1)], [3, hoy('Biblioteca/3.mp3', 1)]]),
      carpeta: new Map([['Biblioteca/1.mp3', 1], ['Biblioteca/2.mp3', 1], ['Biblioteca/3.mp3', 1], ['B/y.mp3', 9]]),
    }))
    expect(p.choques.map((c) => c.to).sort()).toEqual(['a/x.mp3', 'b/y.mp3'])
  })
})

describe('Música-antes-de-PAILA está protegida', () => {
  it('el script solo escribe dentro de PAILA-trabajo\\Música-antes-de-PAILA', () => {
    expect(carpetaSegura('D:\\PAILA-trabajo\\Música-antes-de-PAILA')).toMatch(/Música-antes-de-PAILA$/)
    for (const otra of ['F:\\Música', 'D:\\PAILA-trabajo\\Música-copia', 'D:\\PAILA-trabajo', 'D:\\PAILA-trabajo\\Música-antes-de-PAILA\\..\\Música-copia'])
      expect(() => carpetaSegura(otra)).toThrow()
  })

  it('ningún otro script la nombra (ni robocopy, ni pruebas, ni corridas)', () => {
    const dir = path.resolve(__dirname, '..', 'scripts')
    const propios = new Set(['musica-antes.ts', 'musica-antes-plan.ts', 'musica-antes-aplicar.ts'])
    const la = fs.readdirSync(dir).filter((f) => /\.(ts|mts|mjs|js|ps1|sh)$/.test(f) && !propios.has(f))
      .filter((f) => /Música-antes-de-PAILA|Musica-antes-de-PAILA/i.test(fs.readFileSync(path.join(dir, f), 'utf8')))
    expect(la).toEqual([])
  })
})
