// La ventana Reemplazar con el lugar ocupado (27/12): lo dice al lado de los botones, no deja apretar «Reemplazar» y ofrece comparar con ese
// o ir a Duplicados. Y lo que falla sale en la fila del botón, como aviso: arriba de la comparación no se veía y se apretaba de nuevo.
import { afterEach, beforeEach, expect, it, vi, type Mock } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { LugarOcupado, LugaresDelNuevo, ReplaceCompare, Track } from '@paila/shared/types'
import { alEmpezar, boton, cerrar, dibujar, respirar } from './pantalla-viva'

vi.mock('../apps/paila/ui/src/ABPlayer', () => ({ ABPlayer: () => null }))
const { default: Replace } = await import('../apps/paila/ui/src/Replace')

const lado = { ext: 'flac', codec: 'flac', kbps: 900, sampleRate: 44100, bits: 16, duration: 180.6, size: 1, grade: 'A', label: '', lufs: null, cutoff: null, why: [], spectrogram: null }
const elFlac: LugarOcupado = { name: 'I Kissed A Girl.flac', ext: 'flac', propio: false, tema: { id: 2, kbps: 900, grade: 'A', suenaIgual: true } }
const suelto: LugarOcupado = { ...elFlac, tema: null }
let lugares: LugaresDelNuevo, onOtro: Mock<(id: number, file: string) => void>, onDuplicados: Mock<() => void>
beforeEach(() => {
  lugares = { mismoNombre: null, nombreNuevo: null }; onOtro = vi.fn(); onDuplicados = vi.fn()
  vi.stubGlobal('document', { activeElement: null, addEventListener() { /* nada */ }, removeEventListener() { /* nada */ } })
  vi.stubGlobal('window', { addEventListener() { /* nada */ }, removeEventListener() { /* nada */ }, paila: {
    inRekordbox: async () => [], applyReplacement: async () => { throw new Error("Error invoking remote method 'rep:apply': Error: El disco no está conectado") },
    compareReplacement: async (): Promise<ReplaceCompare> => ({ current: { ...lado, ext: 'mp3', grade: 'B' }, candidate: { ...lado, path: '/B/x.flac', artist: 'K', title: 'I' }, warnings: [], audio: { current: '', candidate: '' }, lugares }),
  } })
})
afterEach(() => { cerrar(); vi.unstubAllGlobals() })
const pantalla = () => <Replace track={{ id: 1, rel: 'Pop/I Kissed A Girl.mp3', title: 'I Kissed A Girl', artist: 'Katy Perry' } as unknown as Track} initialFile="/B/x.flac" onClose={() => {}} onDone={() => {}} onOtro={onOtro} onDuplicados={onDuplicados} />
/** Lo que hay en la fila de los botones, con sus etiquetas. */
const pie = () => { alEmpezar(); return renderToStaticMarkup(pantalla()).split('class="modal-pie"')[1] ?? '' }

it('con el lugar libre, se puede reemplazar y no dice nada', async () => {
  expect(await dibujar(pantalla())).not.toContain('ya está')
  expect(boton(/^Reemplazar$/)!.disabled).toBe(false)
})

it('ocupado por otra copia que suena igual: lo dice en el pie, no se puede apretar, y se compara con esa o se va a Duplicados', async () => {
  lugares = { mismoNombre: elFlac, nombreNuevo: null }
  await dibujar(pantalla())
  expect(boton(/^Reemplazar$/)!.disabled).toBe(true)
  expect(pie()).toContain('En esa carpeta ya está I Kissed A Girl.flac')
  expect(pie()).toContain('suena igual')
  expect(pie()).not.toContain('Destildá') // quedarían tres copias
  boton(/^Comparar con ese$/)!.apretar()
  expect(onOtro).toHaveBeenCalledWith(2, '/B/x.flac')
  boton(/^Ver en Duplicados$/)!.apretar()
  expect(onDuplicados).toHaveBeenCalled()
})

it('ocupado por un tema que no suena igual: se compara, pero no manda a Duplicados', async () => {
  lugares = { mismoNombre: { ...elFlac, tema: { ...elFlac.tema!, suenaIgual: false } }, nombreNuevo: null }
  expect(await dibujar(pantalla())).toContain('Es otro tema de tu biblioteca')
  expect([!!boton(/^Comparar con ese$/), !!boton(/^Ver en Duplicados$/)]).toEqual([true, false])
})

it('ocupado por algo que no es de la biblioteca: sugiere la casilla solo si con el otro nombre hay lugar', async () => {
  lugares = { mismoNombre: suelto, nombreNuevo: null }
  let t = await dibujar(pantalla())
  expect(t).toContain('No es un tema de tu biblioteca')
  expect(t).toContain('Destildá «Mismo nombre y carpeta»')
  expect(boton(/^Comparar con ese$/)).toBeUndefined()
  cerrar()
  lugares = { mismoNombre: suelto, nombreNuevo: suelto }
  t = await dibujar(pantalla())
  expect(t).not.toContain('Destildá')
  expect(t).toContain('Sacalo de ahí o cambiale el nombre')
})

it('si reemplazar falla, lo dice en la fila del botón y como aviso', async () => {
  await dibujar(pantalla())
  boton(/^Reemplazar$/)!.apretar()
  await dibujar(pantalla())
  boton(/^Sí, hacerlo$/)!.apretar(); await respirar()
  await dibujar(pantalla())
  expect(pie()).toMatch(/role="alert"[^]*El disco no está conectado/)
})
