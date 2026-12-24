// La conexión única de NAPIA (core/sockseek/servidor.ts): prende `sockseek daemon` una vez, le da a cada trabajo su número,
// lo cancela en el servidor, y si no arranca, lo echan o se cae dos veces, devuelve null (la forma de siempre). Con un
// servidor de mentira (sin procesos). De verdad, en modo simulado: tests/napia-servidor-real.test.ts.
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import type { ChildProcess } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { ServidorSockseek, adentroDe, ambiente, argsMotor, hechoDe, sinComandos, type EstadoServidor } from '@paila/core/sockseek/servidor'
import { SockseekRun } from '@paila/core/sockseek/run'

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'napia-servidor-'))

/**
 * Un servidor de mentira: cada proceso abierto, lo que se le pidió por la red y cómo se lo mató. Como el sockseek con clave.patch,
 * rechaza lo que no trae la clave con la que se lo prendió (`pideClave: false`: uno viejo, que no la pide). `adentro`: qué dice
 * /api/server/status de la conexión con Soulseek (`estado`: lo que contesta entero, para ver cada estado de la conexión; undefined: un error).
 */
function mentira(o: { contesta?: boolean; pideClave?: boolean; adentro?: boolean; estado?: () => unknown; jobs?: unknown[] } = {}) {
  const hijos: (ChildProcess & { stdout: PassThrough })[] = [], pedidos: string[] = [], muertos: number[] = [], avisos: EstadoServidor[] = [], claves: (string | undefined)[] = []
  let pid = 1000
  const spawn = ((_exe: string, args: string[], opts: { env?: NodeJS.ProcessEnv }) => {
    const h = Object.assign(new EventEmitter(), { pid: ++pid, stdout: new PassThrough(), stderr: new PassThrough(), args, env: opts.env }) as unknown as ChildProcess & { stdout: PassThrough }
    hijos.push(h)
    return h
  }) as never
  const fetch = (async (url: string, init?: { method?: string; headers?: Record<string, string> }) => {
    const clave = init?.headers?.['X-Sockseek-Key']
    pedidos.push(`${init?.method ?? 'GET'} ${new URL(url).pathname}`); claves.push(clave)
    if (o.contesta === false) throw new Error('no contesta')
    const esperada = (hijos.at(-1) as unknown as { env?: NodeJS.ProcessEnv } | undefined)?.env?.SOCKSEEK_DAEMON_API_KEY
    if (o.pideClave !== false && clave !== esperada) return { ok: false, status: 401, json: async () => ({}) }
    if (new URL(url).pathname === '/api/server/status') {
      const e = o.estado ? o.estado() : { soulseekClient: { isReady: !!o.adentro } }
      return e === undefined ? { ok: false, status: 500, json: async () => ({}) } : { ok: true, json: async () => e }
    }
    if (new URL(url).pathname === '/api/jobs' && o.jobs) return { ok: true, json: async () => o.jobs }
    if (/^\/api\/jobs\/[^/]+\/(cancel|next-candidate)$/.test(new URL(url).pathname) && !(o.jobs ?? []).some((j) => new URL(url).pathname.includes((j as { jobId: string }).jobId))) return { ok: false, status: 404, json: async () => ({}) }
    return { ok: true, json: async () => ({}) }
  }) as never
  const matar = (p: number) => { muertos.push(p); const h = hijos.find((x) => x.pid === p); if (h) setImmediate(() => h.emit('close', 1)) }
  return { hijos, pedidos, muertos, avisos, claves, deps: { spawn, fetch, matar, esSockseek: () => true, avisar: (e: EstadoServidor) => avisos.push(e), esperaArranque: 500 } }
}

const MOTOR = { exe: 'sockseek.exe', listenPort: 50000, descargas: 2, busquedas: 2 }

describe('el servidor de sockseek de NAPIA', () => {
  it('arma lo que fija al arrancar y el ambiente cerrado a esta PC', () => {
    expect(argsMotor(MOTOR)).toEqual(['--listen-port', '50000', '--concurrent-jobs', '2', '--concurrent-searches', '2'])
    expect(ambiente({ A: '1' }, 'k')).toEqual({ A: '1', AllowedHosts: '127.0.0.1', SOCKSEEK_DAEMON_API_KEY: 'k', SOCKSEEK_DAEMON_NO_ACTIONS: '1', SOCKSEEK_DAEMON_KICKED_STAY_OUT: '1', SOCKSEEK_RECONNECT_MAX_SECONDS: '300' })
    // los renglones de verdad (D:\PAILA-trabajo\conexion-larga, 13/12)
    expect(hechoDe('2026-12-13 18:59:14 [error] [soulseek] Soulseek server kicked this client, probably because the same account logged in elsewhere. Stopping this run.')).toBe('echado')
    expect(hechoDe('2026-12-13 18:16:27 [info] [soulseek] Logging in as Alguien..')).toBe('entra')
    expect(hechoDe('[info] [soulseek] Reconnected successfully.')).toBe('reconecto')
    expect(hechoDe('[warn] [soulseek] Connection lost. Retrying in 4s...')).toBe('corte')
    expect(hechoDe('[critical] [soulseek] Permanent Soulseek error. Stopping reconnection attempts')).toBe('permanente')
    expect(hechoDe('[error] [daemon] Engine instance failed, restarting supervisor loop')).toBe('motor')
    expect(hechoDe('[info] [soulseek] nada')).toBeNull()
  })

  it('se prende una sola vez, da un número a cada trabajo y cancela en el servidor', async () => {
    const m = mentira(), s = new ServidorSockseek({ carpeta: tmp(), ...m.deps })
    const [a, b] = await Promise.all([s.url(MOTOR), s.url(MOTOR)])
    expect(a).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
    expect(b).toBe(a)
    expect(m.hijos).toHaveLength(1)
    expect((m.hijos[0] as unknown as { args: string[] }).args.slice(0, 2)).toEqual(['daemon', '--server-port'])
    const t = s.trabajo(a!)
    expect(t.args.slice(0, 3)).toEqual(['--remote', a, '--workflow-id'])
    await t.cancelar()
    expect(m.pedidos).toContain(`POST /api/workflows/${t.args[3]}/cancel`)
    t.terminado()
    await t.cancelar() // ya terminado: no vuelve a pedir
    expect(m.pedidos.filter((p) => p.startsWith('POST'))).toHaveLength(1)
    await s.apagar()
    expect(m.muertos).toEqual([m.hijos[0].pid])
    expect(s.estado).toBe('apagado')
  })

  it('si lo echan (la misma cuenta en otro programa), se apaga y queda la forma de siempre', async () => {
    const m = mentira(), s = new ServidorSockseek({ carpeta: tmp(), ...m.deps })
    await s.url(MOTOR)
    m.hijos[0].stdout.write('2026-12-13 18:59:14 [error] [soulseek] Soulseek server kicked this client, probably because the same account logged in elsewhere. Stopping this run.\n')
    await new Promise((r) => setTimeout(r, 20))
    expect(s.estado).toBe('echado')
    expect(m.muertos).toHaveLength(1)
    expect(await s.url(MOTOR)).toBeNull()
    expect(m.avisos).toEqual(['arrancando', 'listo', 'echado'])
  })

  // revisión del 13/12, M5: un nombre de archivo o de usuario de Soulseek que dice «kicked this client» no apaga la conexión
  it('una frase de «te echaron» que viene de afuera (un nombre de archivo) no apaga nada', async () => {
    const lineas = [
      '2026-12-13 18:57:10 [info] [jobs] [9] SongJob: succeeded: Soulseek server kicked this client - Permanent Soulseek error.mp3',
      '2026-12-13 18:57:10 [info] [jobs] [9] Downloading "Engine instance failed (Remix).flac" from Soulseek server kicked this client',
      'Soulseek server kicked this client, probably because the same account logged in elsewhere.',
      '      Soulseek server kicked this client',
      'x 2026-12-13 18:59:14 [error] [soulseek] Soulseek server kicked this client',
    ]
    for (const l of lineas) expect(hechoDe(l), l).toBeNull()
    const m = mentira(), s = new ServidorSockseek({ carpeta: tmp(), ...m.deps })
    await s.url(MOTOR)
    for (const l of lineas) m.hijos[0].stdout.write(l + '\n')
    await new Promise((r) => setTimeout(r, 20))
    expect(s.estado).toBe('listo')
    expect(m.muertos).toEqual([])
  })

  it('un renglón con la forma de verdad se confirma con la API: si sigue adentro de Soulseek, no se apaga', async () => {
    const m = mentira({ adentro: true }), s = new ServidorSockseek({ carpeta: tmp(), ...m.deps })
    await s.url(MOTOR)
    m.hijos[0].stdout.write('2026-12-13 18:59:14 [error] [soulseek] Soulseek server kicked this client, probably because the same account logged in elsewhere.\n')
    await new Promise((r) => setTimeout(r, 20))
    expect(m.pedidos).toContain('GET /api/server/status')
    expect(s.estado).toBe('listo')
    expect(m.muertos).toEqual([])
  })

  // revisión del 13/12, M1: una clave por sesión, en el ambiente (no en la línea de comandos) y en cada pedido
  it('cada vez que se prende inventa una clave, la pasa al servidor y la manda en cada pedido y en cada trabajo', async () => {
    const m = mentira(), s = new ServidorSockseek({ carpeta: tmp(), ...m.deps })
    const a = await s.url(MOTOR)
    expect(a).not.toBeNull()
    const env = (m.hijos[0] as unknown as { env: NodeJS.ProcessEnv }).env
    const clave = env.SOCKSEEK_DAEMON_API_KEY!
    expect(clave).toMatch(/^[\w-]{32}$/)
    expect(env.SOCKSEEK_DAEMON_NO_ACTIONS).toBe('1')
    expect((m.hijos[0] as unknown as { args: string[] }).args.join(' ')).not.toContain(clave)
    const t = s.trabajo(a!)
    expect(t.env.SOCKSEEK_REMOTE_API_KEY).toBe(clave)
    expect(t.args.join(' ')).not.toContain(clave)
    await t.cancelar()
    expect(m.pedidos.at(-1)).toMatch(/^POST \/api\/workflows\/.+\/cancel$/)
    expect(m.claves.at(-1)).toBe(clave)
    t.terminado()
    // otra vez: otra clave
    await s.apagar()
    await s.url(MOTOR)
    expect((m.hijos[1] as unknown as { env: NodeJS.ProcessEnv }).env.SOCKSEEK_DAEMON_API_KEY).not.toBe(clave)
  })

  it('un sockseek que contesta sin la clave (sin clave.patch) no se usa: lo cierra y queda la forma de siempre', async () => {
    const m = mentira({ pideClave: false }), s = new ServidorSockseek({ carpeta: tmp(), ...m.deps })
    expect(await s.url(MOTOR)).toBeNull()
    expect(s.estado).toBe('roto')
    expect(m.muertos).toEqual([m.hijos[0].pid])
  })

  it('a un trabajo por el servidor no le llegan opciones que corren comandos', () => {
    expect(sinComandos(['lista.csv', '--on-complete', 'when=success -- cmd /c rem', '-o', 'x', '--oc', '-- calc', '--on-complete=-- calc', '--progress-json']))
      .toEqual(['lista.csv', '-o', 'x', '--progress-json'])
  })

  it('lo privado (D215): misma config y otra huella de compartir-fuera.txt, se rearma; la misma huella, no', async () => {
    const m = mentira(), s = new ServidorSockseek({ carpeta: tmp(), ...m.deps })
    await s.url({ ...MOTOR, config: 1, fuera: 'aaaa' })
    await s.url({ ...MOTOR, config: 1, fuera: 'aaaa' })
    expect(m.hijos).toHaveLength(1)
    expect(s.prendido?.motor.fuera).toBe('aaaa')
    await s.url({ ...MOTOR, config: 1, fuera: 'bbbb' }, true) // marcaron algo privado: sockseek lee la lista solo al prender
    expect(m.hijos).toHaveLength(2)
    expect(m.muertos).toEqual([m.hijos[0].pid])
    expect(s.prendido?.motor.fuera).toBe('bbbb')
    await s.apagar()
  })

  it('dos pedidos a la vez con otro motor prenden un solo servidor nuevo', async () => {
    const m = mentira(), s = new ServidorSockseek({ carpeta: tmp(), ...m.deps })
    await s.url(MOTOR)
    const otro = { ...MOTOR, descargas: 4 }
    const [a, b] = await Promise.all([s.url(otro), s.url(otro)])
    expect(a).toBe(b)
    expect(m.hijos).toHaveLength(2)
    expect(m.muertos).toEqual([m.hijos[0].pid])
  })

  it('si no contesta al arrancar, lo cierra y devuelve null', async () => {
    const m = mentira({ contesta: false }), s = new ServidorSockseek({ carpeta: tmp(), ...m.deps })
    expect(await s.url(MOTOR)).toBeNull()
    expect(s.estado).toBe('roto')
    expect(m.muertos).toHaveLength(1)
  })

  it('si se cae solo lo vuelve a prender una vez; a la segunda, la forma de siempre', async () => {
    const m = mentira(), s = new ServidorSockseek({ carpeta: tmp(), ...m.deps })
    await s.url(MOTOR); m.hijos[0].emit('close', 1)
    expect(s.estado).toBe('apagado')
    expect(await s.url(MOTOR)).not.toBeNull()
    m.hijos[1].emit('close', 1)
    expect(s.estado).toBe('roto')
    expect(await s.url(MOTOR)).toBeNull()
  })

  it('si cambia lo que fija al arrancar, lo rearma solo cuando no hay nada andando (y si sigue andando un rato largo, usa el que hay)', async () => {
    const m = mentira(), s = new ServidorSockseek({ carpeta: tmp(), ...m.deps, esperaLibre: 30 })
    const a = await s.url(MOTOR), t = s.trabajo(a!)
    expect(await s.url({ ...MOTOR, descargas: 4 })).toBe(a) // hay un trabajo que no termina: pasado el rato, sigue el mismo
    expect(m.hijos).toHaveLength(1)
    t.terminado()
    await s.url({ ...MOTOR, descargas: 4 })
    expect(m.hijos).toHaveLength(2)
    expect((m.hijos[1] as unknown as { args: string[] }).args).toContain('4')
  })

  // revisión de código del 13/12, m3: «Ver qué hay en la red» prendía el servidor sin puerto y una bajada que arrancaba mientras
  // tanto lo usaba así (el puerto abierto en el router, pero sockseek sin escuchar ahí)
  it('una bajada que pide su puerto mientras anda una consulta sin puerto espera a que termine y lo rearma con su puerto', async () => {
    const m = mentira(), s = new ServidorSockseek({ carpeta: tmp(), ...m.deps })
    const consulta = s.trabajo((await s.url({ exe: MOTOR.exe }))!)
    const bajada = s.url({ ...MOTOR, listenPort: 50123 })
    await new Promise((ok) => setTimeout(ok, 20))
    expect(m.hijos).toHaveLength(1) // espera: no usa el de la consulta ni prende otro encima
    consulta.terminado()
    expect(await bajada).toBeTruthy()
    expect(m.hijos).toHaveLength(2)
    expect((m.hijos[1] as unknown as { args: string[] }).args).toContain('50123')
  })

  it('cierra el que quedó de una vez anterior, solo si es un sockseek', async () => {
    const carpeta = tmp()
    fs.writeFileSync(path.join(carpeta, 'sockseek-servidor.pid'), '4242')
    const m = mentira(), s = new ServidorSockseek({ carpeta, ...m.deps, esSockseek: (p) => p === 4242 })
    await s.url(MOTOR)
    expect(m.muertos).toContain(4242)
    fs.writeFileSync(path.join(carpeta, 'sockseek-servidor.pid'), '4343')
    await s.apagar(); m.muertos.length = 0
    fs.writeFileSync(path.join(carpeta, 'sockseek-servidor.pid'), '4343')
    await s.url(MOTOR)
    expect(m.muertos).not.toContain(4343) // ese número ya es de otro programa
  })

  // bajada real del 14/12: el vigía del router trabado abría una conexión a Soulseek cada 5 s (~720 por hora)
  it('el vigía de la conexión usa el estado del servidor, sin abrir conexiones; sin servidor, lo dice para mirar como antes', async () => {
    // lo que contesta sockseek (EngineSupervisor.GetStatus): el estado, sus partes y si está listo
    const est = (state: string, isReady = false) => ({ soulseekClient: { state, flags: state === 'None' ? [] : state.split(', '), isReady } })
    let ahora: unknown = est('None')
    const m = mentira({ estado: () => ahora }), s = new ServidorSockseek({ carpeta: tmp(), ...m.deps })
    expect(await s.conexion()).toBe('sinServidor') // apagado: el vigía prueba como antes
    await s.url(MOTOR)
    expect(await s.conexion()).toBeNull() // todavía no entró (entra con el primer trabajo): esa vuelta no cuenta
    ahora = est('Connecting'); expect(await s.conexion()).toBeNull() // entrando por primera vez
    ahora = est('Connected, LoggedIn', true); expect(await s.conexion()).toBe(true)
    ahora = est('Disconnected'); expect(await s.conexion()).toBe(false) // se cortó
    ahora = est('Connecting'); expect(await s.conexion()).toBe(false) // volviendo a entrar después de haber estado adentro
    ahora = est('Connected, LoggedIn', true); expect(await s.conexion()).toBe(true)
    expect(m.pedidos.filter((p) => p === 'GET /api/server/status')).toHaveLength(6)
    await s.apagar()
    expect(await s.conexion()).toBe('sinServidor')
  })

  it('un servidor que no contesta el estado no cuenta como «sin conexión»: se mira como antes', async () => {
    const m = mentira({ estado: () => undefined }), s = new ServidorSockseek({ carpeta: tmp(), ...m.deps })
    await s.url(MOTOR)
    expect(await s.conexion()).toBe('sinServidor')
    // y la forma vieja del estado (con mayúscula) también se entiende
    expect(adentroDe({ SoulseekClient: { IsReady: true } }, false)).toBe(true)
    expect(adentroDe({ SoulseekClient: { State: 'Disconnected' } }, true)).toBe(false)
    expect(adentroDe(null, true)).toBeNull()
  })

  it('quieto un rato, se apaga solo (suelta la cuenta)', async () => {
    const m = mentira(), s = new ServidorSockseek({ carpeta: tmp(), ...m.deps, quieto: 30 })
    const a = await s.url(MOTOR)
    s.trabajo(a!).terminado()
    await new Promise((r) => setTimeout(r, 80))
    expect(m.muertos).toHaveLength(1)
    expect(s.estado).toBe('apagado')
  })
})

describe('lo que va alrededor del servidor', () => {
  it('el servidor prendido sirve si es el mismo sockseek y la misma cuenta; el puerto y la velocidad, solo si se piden', async () => {
    const { sirve } = await import('@paila/core/sockseek/servidor')
    const actual = { ...MOTOR, config: 1, extra: [] }
    expect(sirve(actual, { exe: 'sockseek.exe', config: 1 })).toBe(true) // una carpeta entera: el que esté
    expect(sirve(actual, { ...actual })).toBe(true)
    expect(sirve(actual, { ...actual, descargas: 4 })).toBe(false)
    expect(sirve(actual, { ...actual, config: 2 })).toBe(false) // cambió la cuenta
    expect(sirve(actual, { ...actual, exe: 'otro.exe' })).toBe(false)
  })

  it('una corrida que espera al servidor se puede cancelar antes de arrancar (y le avisa al servidor)', async () => {
    let soltar: (s: { command: string; args: string[]; cancelarAntes: () => Promise<void> }) => void = () => {}
    let avisado = false
    const r = new SockseekRun(new Promise((res) => { soltar = res }), [{ artist: 'A', title: 'B' }], () => {})
    const fin = r.cancel()
    soltar({ command: 'no-existe.exe', args: [], cancelarAntes: async () => { avisado = true } })
    expect(await fin).toEqual({ exitCode: null, cancelled: true })
    expect(r.progress.tracks[0].state).toBe('cancelado')
    expect(avisado).toBe(true)
  })

  it('si el servidor no se pudo preparar, la corrida lo dice como un sockseek que no abrió', async () => {
    const r = new SockseekRun(Promise.reject(new Error('sin servidor')), [], () => {})
    expect(await r.done).toEqual({ exitCode: null, cancelled: false })
    expect(r.progress.problem?.kind).toBe('noArranco')
  })

  it('«lo echaron» se reconoce igual con o sin servidor', async () => {
    const { problemOf } = await import('@paila/core/sockseek/progress')
    expect(problemOf('Kicked from server')?.kind).toBe('echado')
    expect(problemOf('[error] Soulseek server kicked this client, probably because the same account logged in elsewhere.')?.kind).toBe('echado')
  })
})

describe('un tema de la lista, sin cortarla (la X y otra fuente, 15/12)', () => {
  const jobs = [
    { jobId: 'l1', kind: 'job-list', lifecycleState: 'Running', queryText: 'lista' },
    { jobId: 'j1', kind: 'song', lifecycleState: 'Terminal', queryText: 'Prueba - Uno' },
    { jobId: 'j2', kind: 'song', lifecycleState: 'Pending', queryText: 'Prueba - Dos' },
    { jobId: 'j3', kind: 'song', lifecycleState: 'Running', queryText: 'Prueba - Tres' },
  ]
  it('busca el trabajo del tema en la lista y le pide al servidor cancelarlo o probar otra copia', async () => {
    const m = mentira({ jobs }), s = new ServidorSockseek({ carpeta: tmp(), ...m.deps })
    const a = await s.url(MOTOR), t = s.trabajo(a!)
    expect(await t.tema('Prueba', 'Dos', 'sacar')).toBe(true)
    expect(m.pedidos).toContain('POST /api/jobs/j2/cancel')
    expect(await t.tema('Prueba', 'Tres', 'otraFuente')).toBe(true)
    expect(m.pedidos).toContain('POST /api/jobs/j3/next-candidate')
    // uno ya terminado, o que no está, no se toca
    expect(await t.tema('Prueba', 'Uno', 'sacar')).toBe(false)
    expect(await t.tema('Otro', 'Tema', 'sacar')).toBe(false)
    t.terminado()
    expect(await t.tema('Prueba', 'Dos', 'sacar')).toBe(false) // la lista ya terminó
    expect(m.pedidos.filter((p) => p.startsWith('POST /api/jobs/'))).toHaveLength(2)
    await s.apagar(false)
  })
})
