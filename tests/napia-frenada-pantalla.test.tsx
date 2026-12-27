// NAPIA, Bajando: el aviso de la tanda frenada. Una sola lista que espera para probar de nuevo tiene cómo dejar de probar, y después la
// pantalla lo dice (visto en la ventana de verdad, 23/12: al tocar «No probar más» el aviso desaparecía entero).
import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { Tanda } from '@paila/core/sockseek/tanda'
import type { NapiaList, ResumenLista } from '@paila/shared/napia'
import Bajada from '../apps/napia/ui/src/Bajada'

const pantalla = (tanda: Tanda) => renderToStaticMarkup(<Bajada tanda={tanda} historial={[]} ready info={null} status={null} onStatus={() => {}} onOpenPaila={() => {}} onVerEnPaila={() => {}} onRefresh={() => {}} puerto={null}
    onProbarPuerto={() => {}} onFirewall={() => {}} destino={null} onReintentar={() => {}} onHistorial={() => {}} onCuenta={() => {}} />).replace(/<[^>]+>/g, ' ')
const SIN_CONEXION = 'Se cortó la conexión.'
const frenada = () => {
  const t = new Tanda(), it = t.sumar({ name: 'Una', source: 'x', skipped: [], tracks: [{ artist: 'A', title: 'T', album: null, duration: null }] } as unknown as NapiaList)
  t.empezar(it.id, 'x')
  t.terminar(it.id, { cortada: false, problema: { kind: 'caido', text: SIN_CONEXION }, resumen: { total: 1, sinTerminar: 1 } as ResumenLista })
  return { t, it }
}

it('espera para probar de nuevo: lo dice y se puede cortar; cortada, dice que no prueba más', () => {
  const { t, it: una } = frenada()
  expect(pantalla(t)).not.toContain(SIN_CONEXION) // una sola lista: el motivo ya está en su renglón (Entrada.tsx)
  t.sigueSola(una.id, 'Vuelvo a probar sola en 1 minuto.')
  expect(pantalla(t)).toMatch(/Vuelvo a probar sola en 1 minuto\.\s+No probar más/)
  t.noSigueSola()
  expect(pantalla(t)).toContain('No vuelve a probar sola.')
  expect(pantalla(t)).not.toMatch(/No probar más|Vuelvo a probar/)
})
