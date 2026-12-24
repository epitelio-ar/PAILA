// Lo que NAPIA aprendió de cada usuario de Soulseek (la lógica en packages/core/sockseek/fama.ts): lee y guarda las fichas en
// los datos de NAPIA (`fuentes.json`) y mantiene al día el archivo que sockseek lee mientras busca (`fuentes-notas.txt`, con
// --user-notes: a quién preferir, a quién dejar al fondo y a quién no usar). Las dos cosas quedan en esta compu: no van al
// enlace con PAILA, ni a las notas de uso, ni a ningún otro lado. Lo mismo las notas de cada elección (apuntes.ts, 13/12): en la
// carpeta `apuntes/` de los datos, sin nombres (`apuntesDe`, `escuchaDeLista`).
import fs from 'node:fs'
import path from 'node:path'
import { ArchivoCuidado } from '@paila/core/datos/archivo-cuidado'
import { FUENTES, Fama, esSinConexion, type Hecho } from '@paila/core/sockseek/fama'
import { Apuntes } from '@paila/core/sockseek/apuntes'
import type { EventoIntento } from '@paila/core/sockseek/intento'
import type { ClaseUsuario, CuentaFama, TrackProgress } from '@paila/shared/napia'

/** Cada cuánto se guardan las fichas mientras baja (también al cerrar). */
const GUARDAR_MS = 5_000

export interface Fuentes {
  /** El archivo de notas para sockseek. */
  notas: string
  /** Anota lo que pasó con un usuario. Devuelve su clase si cambió con esto (para decirlo en el registro), o undefined. */
  anotar: (usuario: string, hecho: Hecho) => ClaseUsuario | null | undefined
  /**
   * Lo que el control de calidad avisa de cada archivo revisado (ControlOpciones.fama): lo anota, y a `decir` (el registro de la
   * bajada) va solo el usuario que pasa a evitarse: que uno entregó bien pasa con casi todos y lo llenaría.
   */
  alControl: (decir: (clase: 'dudoso' | 'vetado') => void) => (usuario: string, hecho: Hecho) => void
  /** Cómo está el puerto (la prueba desde afuera): si cambió desde la última vez, se olvida quién conectaba y quién no. */
  verPuerto: (estado: 'abierto' | 'cerrado') => void
  cuenta: () => CuentaFama
  /** Guarda ya lo que falte (al cerrar NAPIA). */
  cerrar: () => void
}

export function fuentesDe(datos: string): Fuentes {
  const notas = path.join(datos, 'fuentes-notas.txt')
  // si al abrir está tomado por otro programa no se pisa: lo de antes se suma cuando se deja leer (core/datos/archivo-cuidado.ts)
  const disco = new ArchivoCuidado(path.join(datos, 'fuentes.json'), FUENTES, (habia) => { entera = true; fama.sumar(Fama.de(habia)); escribirNotas() })
  const fama = Fama.de(disco.leer())
  let entera = disco.sabido
  let timer: NodeJS.Timeout | null = null
  const escribirNotas = () => { try { fs.mkdirSync(datos, { recursive: true }); fs.writeFileSync(notas, fama.notas()) } catch { /* sin permiso: sockseek sigue con las de antes */ } }
  const guardar = () => { timer = null; if (!fama.sucia) return; fama.sucia = false; disco.cambiar({ ...fama.fichas(), ...(entera ? {} : { parcial: true }) }) }
  escribirNotas()
  const anotar: Fuentes['anotar'] = (usuario, hecho) => {
    const clase = fama.anotar(usuario, hecho)
    if (clase !== undefined) escribirNotas()
    timer ??= setTimeout(guardar, GUARDAR_MS)
    return clase
  }
  return {
    notas,
    anotar,
    alControl: (decir) => (usuario, hecho) => { const clase = anotar(usuario, hecho); if (clase === 'dudoso' || clase === 'vetado') decir(clase) },
    verPuerto: (estado) => { if (fama.verPuerto(estado)) escribirNotas(); timer ??= setTimeout(guardar, GUARDAR_MS) },
    cuenta: () => fama.cuenta(),
    cerrar: () => { if (timer) clearTimeout(timer); guardar() },
  }
}

/** Las notas de cada elección (core/sockseek/apuntes.ts), en `apuntes/` de los datos; `contexto`: el puerto y el servidor ahora. */
export const apuntesDe = (datos: string, contexto: ConstructorParameters<typeof Apuntes>[0]['contexto']) => new Apuntes({ carpeta: path.join(datos, 'apuntes'), contexto })

/**
 * Lo que escucha cada lista: cada archivo revisado (para el control de calidad: `fama`) y cada intento de sockseek (`alEvento`),
 * a las notas y a la memoria de servicio: quien no conecta, sin que se haya cortado el servidor, suma para ir al fondo.
 * `decir`: al registro de la bajada, solo cuando alguien pasa a evitarse.
 */
export function escuchaDeLista(f: Fuentes, ap: Apuntes, nombre: string, rows: { artist: string; title: string; duration?: number | null }[], decir: (por: 'dudoso' | 'vetado' | 'sinConexion') => void) {
  const clave = (t: { artist: string; title: string }) => `${t.artist}|${t.title}`.toLowerCase()
  const duraciones = new Map(rows.map((r) => [clave(r), r.duration ?? null]))
  const alControl = f.alControl(decir), escuchar = ap.escuchar(nombre, (t) => duraciones.get(clave(t)) ?? null)
  return {
    fama: (usuario: string, hecho: Hecho, tema?: TrackProgress, nota?: string | null) => { ap.calidad(tema, usuario, hecho, nota); alControl(usuario, hecho) },
    alEvento: (servidorCaido: () => boolean) => (e: EventoIntento) => {
      escuchar(e)
      if (e.tipo === 'fallo' && esSinConexion(e, servidorCaido()) && f.anotar(e.usuario, { tipo: 'sinConexion' }) === 'dudoso') decir('sinConexion')
    },
  }
}
