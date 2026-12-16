// `npm run uso` (o `npm run uso -- 2026-12-16`, `-- --dias 3`): el resumen del registro de uso del modo creador (packages/core/uso.ts):
// dónde se insistió con los clics, qué se tocó que no era un botón, qué hubo que bajar a buscar y dónde se fue y se volvió con el
// scroll sin tocar nada, en PAILA y en NAPIA. Solo lee. `PAILA_DATOS=<carpeta>` para mirar otra carpeta de datos.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { CARPETA_USO, leerUso, resumirUso } from '../packages/core/uso'

const datos = process.env.PAILA_DATOS ?? path.join(process.env.APPDATA ?? path.join(os.homedir(), '.config'), 'PAILA')
const dos = (n: number) => String(n).padStart(2, '0')
const dia = (d: Date) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`
const args = process.argv.slice(2)
const n = args.includes('--dias') ? Math.max(1, Number(args[args.indexOf('--dias') + 1]) || 1) : 1
const pedidos = args.filter((a) => /^\d{4}-\d{2}-\d{2}$/.test(a))
const dias = pedidos.length ? pedidos : Array.from({ length: n }, (_, i) => dia(new Date(Date.now() - i * 86_400_000)))

const eventos = leerUso(datos, dias)
if (!eventos.length) {
  const hay = fs.existsSync(path.join(datos, CARPETA_USO))
  console.log(hay ? `Sin uso anotado en ${dias.join(', ')}.` : `Todavía no hay registro de uso en ${datos} (se anota con el modo creador prendido, desde la 1.1.7).`)
  process.exit(0)
}
const r = resumirUso(eventos)
const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })
const lista = <T>(titulo: string, xs: T[], linea: (x: T) => string, max = 12) => {
  if (!xs.length) return
  console.log(`\n${titulo}`)
  for (const x of xs.slice(0, max)) console.log(`  ${linea(x)}`)
  if (xs.length > max) console.log(`  … y ${xs.length - max} más`)
}
console.log(`${dias.join(', ')}: ${r.clics} clics y ${r.scrolls} tramos de scroll (${eventos[0].hora.slice(11, 16)}–${eventos.at(-1)!.hora.slice(11, 16)} UTC).`)
lista('Insistió (3 o más clics seguidos en lo mismo):', r.insistio, (x) => `${hora(x.hora)}  ${x.app} · ${x.pantalla}: ${x.que} (${x.veces} veces)`)
lista('Tocó algo que no es un botón:', r.noEsBoton, (x) => `${x.app} · ${x.pantalla}: ${x.que} (${x.veces})`)
lista('Tuvo que bajar para tocarlo (estaba más abajo de la primera pantalla):', r.bajoParaTocar, (x) => `${x.app} · ${x.pantalla}: ${x.que} (${x.veces}, hasta ${x.px} px más abajo)`)
lista('Fue y volvió con el scroll sin tocar nada:', r.idaYVuelta, (x) => `${hora(x.hora)}  ${x.app} · ${x.pantalla}, en ${x.donde}: bajó ${(x.bajo / x.alto).toFixed(1)} pantallas y volvió`)
lista('Dónde se movió más el scroll:', r.masScroll, (x) => `${x.app} · ${x.pantalla}: ${Math.round(x.px / 100) / 10} mil px`)
