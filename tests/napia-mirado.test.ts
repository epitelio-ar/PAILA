// «Bajar lo ya mirado» (core/sockseek/mirado.ts; G10, boceto aprobado el 13/12): lo que «Ver qué hay en la red» encontró hace
// menos de 10 minutos va derecho al archivo (`slsk://usuario/ruta`, probado en modo simulado el 13/12) en vez de buscarse de
// nuevo. Se prueba: qué archivos se leen de la búsqueda, cuál se elige según la calidad, el renglón de la lista, que el avance
// reconozca el tema por el nombre del archivo (así lo informa sockseek) y que lo mirado venza a los 10 minutos.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { candidatosRed, elegirMirado, enlaceDe, nombreDe, type Candidato } from '@paila/core/sockseek/mirado'
import { escribirEntrada } from '@paila/core/sockseek/entrada'
import { Progress } from '@paila/core/sockseek/progress'
import { ColaRed } from '@paila/core/sockseek/enlared'
import { Presupuesto } from '@paila/core/sockseek/presupuesto'

const grupo = (u: string, lugar: boolean, Filename: string, mas: object = {}) => ({ User: { Username: u, HasFreeUploadSlot: lugar }, File: { Filename, ...mas } })
const salida = JSON.stringify([
  grupo('ana', false, 'Musica\\Soda\\07 Persiana Americana.flac'),
  grupo('beto', true, 'mp3\\Persiana Americana.mp3', { Bitrate: 320 }),
  grupo('caro', true, 'x\\Persiana.mp3', { Bitrate: 128 }),
  grupo('dani', true, 'hi\\Persiana Americana.flac', { BitDepth: 24 }),
  grupo('eva', true, 'tapas\\cover.jpg'),
  grupo('fede', true, 'raro\\Persi"ana.flac'),
])

describe('bajar lo ya mirado', () => {
  it('lee los archivos de la búsqueda, sin lo que no es audio ni lo que no entra en un renglón', () => {
    const c = candidatosRed('Buscando…\n' + salida)
    expect(c.map((x) => `${x.usuario}:${x.calidad}:${x.lugar}`)).toEqual(['ana:flac:false', 'beto:mp3320:true', 'caro:mp3:true', 'dani:flac24:true'])
    expect(candidatosRed('no pudo entrar')).toEqual([])
  })

  it('elige según la calidad pedida: primero quien tiene lugar, después FLAC antes que 24 bits y que MP3', () => {
    const c = candidatosRed(salida)
    expect(elegirMirado(c, 'buena')?.usuario).toBe('dani') // con lugar: dani (24 bits) y beto (320); FLAC primero
    expect(elegirMirado(c, 'sinperdida')?.usuario).toBe('dani')
    expect(elegirMirado(c.filter((x) => x.usuario !== 'dani'), 'sinperdida')?.usuario).toBe('ana') // sin lugar, pero el único sin pérdida
    expect(elegirMirado(c.filter((x) => x.calidad.startsWith('mp3')), 'buena')?.usuario).toBe('beto')
    expect(elegirMirado(c.filter((x) => x.calidad === 'mp3'), 'buena')).toBeNull() // un MP3 de 128 no alcanza para «buena»
    expect(elegirMirado(c.filter((x) => x.calidad.startsWith('mp3')), 'cualquiera', 'A')).toBeNull() // la nota A pide sin pérdida
    expect(elegirMirado(c, 'buena', null, (u) => u === 'dani')?.usuario).toBe('beto') // un vetado no se elige
  })

  it('el renglón va a ese archivo y el avance reconoce el tema por el nombre del archivo', () => {
    const ana: Candidato = { usuario: 'ana', archivo: 'Musica\\Soda\\07 Persiana Americana.flac', calidad: 'flac', lugar: false }
    expect(enlaceDe(ana)).toBe('slsk://ana/Musica/Soda/07 Persiana Americana.flac')
    expect(nombreDe(ana)).toBe('07 Persiana Americana')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-mirado-'))
    try {
      const lista = escribirEntrada(dir, 'l', [{ artist: 'Virus', title: 'Wadu Wadu' }], [], [enlaceDe(ana), 'slsk://x/"roto'])
      const renglones = fs.readFileSync(lista, 'utf8').trim().split(/\r?\n/)
      expect(renglones).toHaveLength(2)
      expect(renglones[1]).toBe('"slsk://ana/Musica/Soda/07 Persiana Americana.flac"')
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
    const tema = { artist: 'Soda Stereo', title: 'Persiana Americana', state: 'espera' as const, percent: null, detail: null, path: null, format: null, alias: nombreDe(ana) }
    const p = new Progress([tema, { artist: 'Virus', title: 'Wadu Wadu' }])
    p.stdout(JSON.stringify({ type: 'track_state', data: { title: '07 Persiana Americana', lifecycleState: 'Terminal', terminalOutcome: 'Succeeded', downloadPath: 'C:/x/07 Persiana Americana.flac' } }))
    expect(p.tracks).toHaveLength(2) // no aparece un tema nuevo con el nombre del archivo
    expect(tema.state).toBe('bajado')
  })

  it('lo mirado vale 10 minutos', async () => {
    let t = 1_000_000
    const cola = new ColaRed({ ahora: () => t, dormir: async (ms) => { t += ms }, presupuesto: new Presupuesto(), estado: () => 'listo', avisar: () => {}, correr: async () => salida })
    await cola.ver('Soda Stereo - Persiana Americana')
    expect(cola.candidatos('soda stereo - persiana americana ')).toHaveLength(4)
    expect(cola.candidatos('Otro - Tema')).toEqual([])
    t += 10 * 60_000
    expect(cola.candidatos('Soda Stereo - Persiana Americana')).toEqual([])
  })
})

describe('bajar lo ya mirado, en la lista continua (sockseek de mentira)', () => {
  it('lo mirado baja derecho de ese archivo; si no llega, se busca como siempre; lo demás, como siempre', async () => {
    const { bajarContinua } = await import('./fixtures/napia-continua')
    const { hacerAudios } = await import('./fixtures/napia-lista')
    const { LENTITUD, escalar } = await import('@paila/core/sockseek/lentitud')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-mirado-lista-'))
    try {
      const a = hacerAudios(dir)
      const m320 = a('m320.mp3')
      const r = await bajarContinua(path.join(dir, 'l'), 'buena', {
        Uno: [['ana', m320], ['beto', m320]],
        Dos: [['caro', m320]],
        Tres: [['dani', m320]],
      }, {
        jobs: 3, lentitud: escalar(LENTITUD, 0.02), atasco: { espera: 1500 },
        // Uno: lo miró y lo tiene beto; Dos: lo miró, pero «nadie» ya no lo tiene; Tres: no se miró
        dirigir: (t) => (t.title === 'Uno' ? { enlace: `slsk://beto/x/${path.basename(m320)}`, nombre: path.basename(m320, '.mp3') }
          : t.title === 'Dos' ? { enlace: 'slsk://nadie/x/dos.mp3', nombre: 'dos' } : null),
      })
      expect(r.tracks.map((t) => `${t.title}:${t.state}`)).toEqual(['Uno:bajado', 'Dos:bajado', 'Tres:bajado'])
      expect(r.tracks.every((t) => !t.alias)).toBe(true)
      expect(r.porTitulo('Uno').fuente).toBe('beto') // el de lo mirado, aunque ana venía primero en la búsqueda
      // la primera corrida: Tres por búsqueda y los dos mirados derecho; la segunda busca solo Dos, de la forma de siempre
      expect(r.entradas[0]).toMatch(/A,Tres/)
      expect(r.entradas[0]).not.toMatch(/A,(Uno|Dos)/)
      expect(r.entradas[0]).toMatch(/"slsk:\/\/beto\/x\/m320\.mp3" \|\| "slsk:\/\/nadie\/x\/dos\.mp3"/)
      expect(r.entradas[1]).toMatch(/A,Dos/)
      expect(r.entradas[1]).not.toMatch(/slsk:/)
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  }, 120_000)

  it('en el índice, un archivo con ese mismo nombre y sin artista no lo da por llegado: se baja', async () => {
    const { bajarContinua } = await import('./fixtures/napia-continua')
    const { hacerAudios } = await import('./fixtures/napia-lista')
    const { rutasTrabajo } = await import('@paila/core/sockseek/carpetas')
    const { LENTITUD, escalar } = await import('@paila/core/sockseek/lentitud')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-mirado-indice-'))
    try {
      const m320 = hacerAudios(dir)('m320.mp3'), base = path.join(dir, 'l'), { indice } = rutasTrabajo(path.join(base, 'datos'), 'Lista')
      const deOtro = path.join(dir, 'de otro.mp3'); fs.copyFileSync(m320, deOtro)
      fs.mkdirSync(path.dirname(indice), { recursive: true })
      fs.writeFileSync(indice, `filepath,artist,album,title,length,tracktype,state,failurereason\n${deOtro.replace(/\\/g, '/')},,,m320,-1,0,1,0\n`)
      const r = await bajarContinua(base, 'buena', { Uno: [['beto', m320]] }, {
        jobs: 1, lentitud: escalar(LENTITUD, 0.02), atasco: { espera: 1500 }, dirigir: () => ({ enlace: 'slsk://beto/x/m320.mp3', nombre: 'm320' }),
      })
      expect(r.porTitulo('Uno')).toMatchObject({ state: 'bajado', fuente: 'beto' }); expect(fs.existsSync(deOtro)).toBe(true)
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  }, 60_000)
})
