// Las tarjetas de «¿Dónde?» en Pendrive y celular (apps/paila/ui/src/CopiaDonde.tsx): lo conectado con su lugar libre, y sin nada enchufado lo
// dice. Copiarle por cable a un Android es solo de Windows (core/mtp.ts): en Mac no se ofrece. El sistema se decide al cargar los módulos, así
// que cada caso los carga de nuevo. Se arma el HTML sin ventana.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { PhoneDevice } from '@paila/shared/types'
import type { UsoDonde } from '../apps/paila/ui/src/hooks/useDonde'

const deVerdad = process.platform
const poner = (p: string) => Object.defineProperty(process, 'platform', { value: p })
afterEach(() => { poner(deVerdad); vi.resetModules() })

const NADA = { donde: null, pendrives: [], celulares: [], buscando: false, comoConectar: false, buscarCelulares: async () => {}, pendrive: () => {}, celular: () => {}, enElCelular: () => {}, carpeta: async () => {} } as unknown as UsoDonde
const celu = (c: Partial<PhoneDevice>): PhoneDevice => ({ id: 'a', name: 'Galaxy S21', apple: false, storages: [{ name: 'Interno', freeBytes: 12e9, totalBytes: 128e9 }], ...c })
async function tarjetas(uso: Partial<UsoDonde>, sistema = 'win32', idioma: 'es' | 'en' = 'es') {
  poner(sistema); vi.resetModules()
  ;(await import('@paila/shared/idioma')).ponerIdioma(idioma)
  const { default: CopiaDonde } = await import('../apps/paila/ui/src/CopiaDonde')
  return renderToStaticMarkup(<CopiaDonde uso={{ ...NADA, ...uso }} quieto={false} />).replace(/&quot;/g, '"').replace(/&#x27;/g, "'")
}

describe('¿Dónde?', () => {
  it('sin nada enchufado lo dice, con la tarjeta apagada; el celular y la carpeta siguen', async () => {
    const t = await tarjetas({})
    expect(t).toMatch(/<button[^>]*disabled=""[^>]*><b[^>]*>Pendrive<\/b><span[^>]*>No hay ninguno enchufado/)
    expect(t).toContain('Conectalo con el cable'); expect(t).toContain('Una carpeta…')
  })
  it('un pendrive: su nombre y lo libre, y ninguna tarjeta de más', async () => {
    const t = await tarjetas({ pendrives: [{ ruta: 'E:\\', nombre: 'KINGSTON', libre: 28e9 }, { ruta: 'G:\\', nombre: '', libre: 1e9 }], donde: { tipo: 'pendrive', ruta: 'E:\\', nombre: 'KINGSTON' } })
    expect(t).toMatch(/aria-pressed="true"[^>]*><b[^>]*>Pendrive KINGSTON<\/b><span[^>]*>[\d.,]+ GB libres/)
    expect(t).toContain('Pendrive G:'); expect(t).not.toContain('No hay ninguno')
  })
  it('un celular: su nombre; si no deja ver los archivos o es un iPhone, se dice qué hacer', async () => {
    expect(await tarjetas({ celulares: [celu({})] })).toMatch(/Galaxy S21<\/b><span[^>]*>[\d.,]+ GB libres/)
    expect(await tarjetas({ celulares: [celu({ storages: [] })], comoConectar: true })).toContain('Transferencia de archivos')
    expect(await tarjetas({ celulares: [celu({ name: 'iPhone', apple: true, storages: [] })], comoConectar: true })).toMatch(/solo deja pasar fotos/)
    expect(await tarjetas({ comoConectar: true })).toMatch(/No veo ningún celular[\s\S]*Buscar de nuevo/)
  })
  it('en Mac el celular por cable no se ofrece ni se nombra; la carpeta, sí', async () => {
    for (const [i, carpeta] of [['es', 'Una carpeta…'], ['en', 'A folder…']] as const) {
      const t = await tarjetas({}, 'darwin', i)
      expect(t).not.toMatch(/cable|Celular|Phone/)
      expect(t).toContain(carpeta)
    }
  })
})
