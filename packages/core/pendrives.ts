// Los pendrives conectados (USB o tarjeta), con su nombre y su lugar libre, para elegir dónde copiar (Pendrive y celular). Un disco donde
// está tu música no cuenta. La pantalla lo pide cada pocos segundos: preguntarle al sistema por el tipo de cada disco tarda ~2 s, así que se
// pregunta de nuevo solo si se enchufó o se sacó algo, y siempre por detrás. No escribe nada.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import type { Pendrive } from '@paila/shared/types'
import { esExterno } from './sockseek/carpetas'
import { mountOf } from './volumes'
import { plistString } from './volumes-mac'

/** Un disco de afuera, como lo dice el sistema. */
export interface DeAfuera { ruta: string; nombre: string }

/** Lo que contesta Windows: un renglón por letra, «E|USB|Removable|KINGSTON». Todos, y cuáles son de afuera. */
export function leerDiscos(texto: string): (DeAfuera & { externo: boolean })[] {
  return texto.split(/\r?\n/).flatMap((r) => {
    const [letra = '', bus = '', tipo = '', ...nombre] = r.trim().split('|')
    return /^[A-Z]$/i.test(letra) ? [{ ruta: `${letra.toUpperCase()}:\\`, nombre: nombre.join('|').trim(), externo: !!esExterno(bus.trim(), tipo.trim()) }] : []
  })
}
/** Solo los de afuera. */
export const leerUnidades = (texto: string): DeAfuera[] => leerDiscos(texto).filter((d) => d.externo).map(({ ruta, nombre }) => ({ ruta, nombre }))

/** ¿Es un disco de afuera? Lo que dice `diskutil info -plist`: ni el de la Mac ni una imagen .dmg abierta. */
export const externoEnMac = (xml: string): boolean => {
  const bus = plistString(xml, 'BusProtocol')
  return bus !== 'Disk Image' && (/<key>Internal<\/key>\s*<false\/>/.test(xml) || /secure digital/i.test(bus))
}

const correr = (exe: string, args: string[]) => new Promise<string>((ok) => execFile(exe, args, { encoding: 'utf8', windowsHide: true, timeout: 15_000 }, (_e, out) => ok(String(out ?? ''))))
/** Se la hace también la primera pantalla (encontrar-discos.ts). */
export const PREGUNTA_WINDOWS = '[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-Volume | Where-Object { $_.DriveLetter -and $_.Size -gt 0 } | ForEach-Object { $d = Get-Partition -DriveLetter $_.DriveLetter -ErrorAction SilentlyContinue | Get-Disk -ErrorAction SilentlyContinue; "$($_.DriveLetter)|$($d.BusType)|$($_.DriveType)|$($_.FileSystemLabel)" }'

/** El sistema: qué hay enchufado (barato, para saber si cambió), cuáles son de afuera (lento) y cuánto lugar queda. */
export interface Sistema { enchufado(): Promise<string>; deAfuera(): Promise<DeAfuera[]>; libre(ruta: string): Promise<number | null> }

const volumenesMac = async () => (await fs.promises.readdir('/Volumes').catch(() => [] as string[])).filter((n) => !n.startsWith('.')).map((n) => path.posix.join('/Volumes', n))
export const ESTE: Sistema = {
  async enchufado() {
    const donde = process.platform === 'darwin' ? await volumenesMac() : process.platform === 'win32' ? [...'ABDEFGHIJKLMNOPQRSTUVWXYZ'].map((l) => `${l}:\\`) : []
    // con el número de cada uno: otro pendrive en la misma letra también es un cambio
    return (await Promise.all(donde.map((d) => fs.promises.stat(d).then((s) => `${d}${s.dev}`, () => '')))).filter(Boolean).join('|')
  },
  async deAfuera() {
    if (process.platform === 'win32') return leerUnidades(await correr('powershell', ['-NoProfile', '-NonInteractive', '-Command', PREGUNTA_WINDOWS]))
    if (process.platform !== 'darwin') return []
    const todos = await Promise.all((await volumenesMac()).map(async (ruta) => ({ ruta, xml: await correr('diskutil', ['info', '-plist', ruta]) })))
    return todos.filter((v) => externoEnMac(v.xml)).map(({ ruta }) => ({ ruta, nombre: path.posix.basename(ruta) }))
  },
  libre: (ruta) => fs.promises.statfs(ruta).then((s) => Number(s.bavail) * Number(s.bsize), () => null),
}

/** `raices`: las carpetas de la biblioteca. Dos pedidos a la vez esperan la misma respuesta. */
export function mirarPendrives(raices: () => string[], sistema: Sistema = ESTE): () => Promise<Pendrive[]> {
  let antes: string | null = null, afuera: DeAfuera[] = [], pidiendo: Promise<Pendrive[]> | null = null
  const mirar = async () => {
    const ahora = await sistema.enchufado()
    if (ahora !== antes) { afuera = ahora ? await sistema.deAfuera() : []; antes = ahora }
    const conMusica = new Set(raices().map((r) => mountOf(r).toLowerCase()))
    const lista = await Promise.all(afuera.filter((d) => !conMusica.has(d.ruta.toLowerCase())).map(async (d) => ({ ...d, libre: await sistema.libre(d.ruta) })))
    return lista.filter((d): d is Pendrive => d.libre != null)
  }
  return () => (pidiendo ??= mirar().finally(() => { pidiendo = null }))
}
