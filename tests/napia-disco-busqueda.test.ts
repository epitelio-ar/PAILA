// «Sumar este disco» desde la búsqueda de NAPIA (el autor, 14/12): un disco de 12 temas entra a la tanda como pedido de disco (una búsqueda
// de la carpeta entera con la cantidad «12»), no como 12 búsquedas. Y los temas de un mismo disco, aunque la edición se escriba distinto, se
// agrupan para pedir la carpeta primero. Sin red: el sockseek es de mentira.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { listaDeHallada, type ListaHallada } from '@paila/shared/buscar'
import { bajarCarpetaEntera, discosDeLista } from '@paila/core/sockseek/disco-correr'
import { listRows } from '@paila/core/sockseek/args'

const temas = Array.from({ length: 12 }, (_, i) => ({ artist: 'Plan B', title: `Tema ${i + 1}`, album: 'Love and Sex', duration: 200 + i, isrc: null }))
const disco: ListaHallada = { nombre: 'Plan B - Love and Sex', fuente: 'Disco de Deezer', temas, disco: { id: '123', artista: 'Plan B', titulo: 'Love and Sex' } }

describe('sumar un disco desde la búsqueda', () => {
  it('queda como pedido de disco, con la edición y los 12 temas', () => {
    const l = listaDeHallada(disco)
    expect(l.disco).toMatchObject({ artista: 'Plan B', titulo: 'Love and Sex', edicion: { fuente: 'deezer', id: '123', temas: 12 } })
    expect(l.tracks).toHaveLength(12)
  })
  it('una playlist, o un solo tema, sigue siendo una lista común', () => {
    expect(listaDeHallada({ nombre: 'Mi playlist', fuente: 'Playlist de Deezer', temas }).disco).toBeUndefined()
    expect(listaDeHallada({ ...disco, temas: temas.slice(0, 1) }).disco).toBeUndefined()
  })
  it('el primer intento es UNA búsqueda de la carpeta, con la cantidad exacta («12»)', async () => {
    const datos = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-disco-busq-'))
    const csvs: string[] = []
    try {
      await bajarCarpetaEntera(listaDeHallada(disco), {
        datos, carpeta: path.join(datos, 'salida'),
        correr: (csv) => { csvs.push(fs.readFileSync(csv, 'utf8')); return { done: Promise.resolve({ cancelled: false }), cancel: async () => {} } },
      })
    } finally { fs.rmSync(datos, { recursive: true, force: true }) }
    const filas = csvs[0].trim().split(/\r?\n/)
    expect(filas).toHaveLength(2) // la cabecera y una fila: no 12 búsquedas
    expect(filas[0]).toContain('TrackCount')
    expect(filas[1]).toBe('Plan B,,Love and Sex,12')
  })
  it('varios temas del mismo disco en una lista común: carpeta primero, aunque la edición diga «Deluxe» o «Remastered»', () => {
    const mezcla = temas.slice(0, 6).map((t, i) => ({ ...t, album: ['Love and Sex', 'Love and Sex (Deluxe)', 'Love and Sex [Remastered 2014]'][i % 3] }))
    const g = discosDeLista(listRows(mezcla, { sacarRemaster: true, primeros: null }), 3)
    expect(g).toHaveLength(1)
    expect(g[0]).toMatchObject({ artista: 'Plan B', cantidad: '6+' })
  })
  it('con un tema de otro disco en el medio, igual se agrupa el que tiene 3 o más', () => {
    const lista = [...temas.slice(0, 4), { artist: 'Plan B', title: 'Otro', album: 'The Defamation of Strickland Banks', duration: 180 }]
    expect(discosDeLista(lista, 3).map((g) => g.titulo)).toEqual(['Love and Sex'])
  })
})
