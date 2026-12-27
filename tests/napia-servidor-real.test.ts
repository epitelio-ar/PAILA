// La conexión única de NAPIA (core/sockseek/servidor.ts) de verdad: el sockseek de NAPIA en modo simulado (--mock-files-dir:
// archivos de la PC en vez de Soulseek, sin cuenta ni internet), si está en esta PC. Aparte de tests/napia-servidor.test.ts (el
// servidor de mentira, sin procesos) por el tope de renglones; se sumó la X: sacar un tema que espera sin cortar la lista (15/12).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync, type ChildProcess } from 'node:child_process'
import { describe, expect, it, vi } from 'vitest'
import { ServidorSockseek } from '@paila/core/sockseek/servidor'
import { SockseekRun } from '@paila/core/sockseek/run'

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'napia-servidor-'))

// el sockseek de NAPIA con la conexión única, si está en esta PC (lo arma apps/napia/sockseek-freno/armar.ps1; en Mac, armar.sh)
const EXE = [
  process.env.NAPIA_SOCKSEEK,
  path.join(__dirname, '..', 'apps', 'napia', 'recursos', ...(process.platform === 'win32' ? ['sockseek', 'sockseek.exe'] : ['sockseek-mac', process.arch, 'sockseek'])),
].find((f): f is string => !!f && fs.existsSync(f) && /-napia\.([6-9]|\d\d)/.test(spawnSync(f, ['--version'], { encoding: 'utf8', timeout: 60_000 }).stdout ?? '')) ?? null

describe.skipIf(!EXE)('de verdad, en modo simulado', () => {
  it('baja una lista por el servidor, la cancela y lo apaga sin dejar procesos', async () => {
    const carpeta = tmp(), musica = path.join(carpeta, 'red', 'alguien'), salida = path.join(carpeta, 'bajadas')
    fs.mkdirSync(musica, { recursive: true })
    for (const t of ['Uno', 'Dos']) fs.writeFileSync(path.join(musica, `Prueba - ${t}.mp3`), Buffer.alloc(200_000, 1))
    const s = new ServidorSockseek({ carpeta })
    const base = await s.url({ exe: EXE!, extra: ['--no-config', '--mock-files-dir', path.join(carpeta, 'red')] })
    expect(base).not.toBeNull()
    try {
      const lista = path.join(carpeta, 'lista.csv')
      fs.writeFileSync(lista, 'artist,title\nPrueba,Uno\n')
      const t = s.trabajo(base!)
      const r = new SockseekRun({ command: EXE!, args: [...t.args, '--no-config', lista, '-o', salida, '--progress-json'], env: t.env, cancelarAntes: t.cancelar }, [{ artist: 'Prueba', title: 'Uno' }], () => {})
      const fin = await r.done
      t.terminado()
      expect(fin.exitCode).toBe(0)
      expect(r.progress.tracks[0].state).toBe('bajado')
    } finally {
      const pid = (s as unknown as { hijo: ChildProcess | null }).hijo?.pid
      await s.apagar()
      await new Promise((r) => setTimeout(r, 1500))
      if (pid && process.platform !== 'win32') expect(() => process.kill(pid, 0)).toThrow() // en Mac: ese proceso ya no existe
      else if (pid) expect(spawnSync('tasklist', ['/FI', `PID eq ${pid}`, '/NH'], { encoding: 'utf8' }).stdout).not.toMatch(/sockseek/i)
    }
  }, 120_000)
})

describe.skipIf(!EXE || !/-napia\.(1[1-9]|[2-9]\d)/.test(spawnSync(EXE, ['--version'], { encoding: 'utf8', timeout: 60_000 }).stdout ?? ''))('la X, de verdad (sockseek 3.1.0-napia.11 en modo simulado)', () => {
  it('saca un tema que espera su turno y la lista sigue con los demás', async () => {
    const carpeta = tmp(), musica = path.join(carpeta, 'red', 'alguien')
    fs.mkdirSync(musica, { recursive: true })
    const temas = ['Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco', 'Seis']
    for (const t of temas) fs.writeFileSync(path.join(musica, `Prueba - ${t}.mp3`), Buffer.alloc(300_000, 1))
    const s = new ServidorSockseek({ carpeta })
    // de a un tema y despacio (--mock-files-slow): los últimos esperan su turno
    const base = await s.url({ exe: EXE!, extra: ['--no-config', '--mock-files-dir', path.join(carpeta, 'red'), '--mock-files-slow', '--concurrent-jobs', '1'] })
    try {
      const lista = path.join(carpeta, 'lista.csv')
      fs.writeFileSync(lista, 'artist,title\n' + temas.map((x) => `Prueba,${x}`).join('\n') + '\n')
      const t = s.trabajo(base!)
      const r = new SockseekRun({ command: EXE!, args: [...t.args, '--no-config', lista, '-o', path.join(carpeta, 'sal'), '--progress-json'], env: t.env, cancelarAntes: t.cancelar, tema: t.tema }, temas.map((x) => ({ artist: 'Prueba', title: x })), () => {})
      // hasta que la lista arranca y el servidor la conoce (~1 s) contesta que no; con la PC cargada tardaba más que los 2,5 s fijos
      // que se esperaban (25/12)
      await vi.waitFor(async () => { expect(r.porTema).toBe(true); expect(await r.tema('Prueba', 'Seis', 'sacar')).toBe(true) }, { timeout: 30_000, interval: 200 })
      await r.done
      t.terminado()
      expect(r.progress.tracks.map((x) => x.state)).toEqual(['bajado', 'bajado', 'bajado', 'bajado', 'bajado', 'cancelado'])
    } finally {
      await s.apagar()
    }
  }, 120_000)
})
