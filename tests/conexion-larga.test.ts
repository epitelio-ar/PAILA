// La prueba larga de una sola conexión a Soulseek (scripts/conexion-larga.ts): cómo lee la memoria del servidor, qué hecho dice
// cada línea de su registro, cómo terminó una lista y cuántas copias trajo «Ver qué hay en la red».
import { describe, expect, it } from 'vitest'
import { PARA_BAJAR, PARA_MIRAR, cuentaLista, cuentaResultados, hechoDe, memoriaMb } from '../scripts/conexion-larga'

describe('prueba larga de la conexión única', () => {
  it('lee la memoria de tasklist en castellano y en inglés', () => {
    expect(memoriaMb('"sockseek.exe","16240","Console","1","96.272 KB"')).toBe(94)
    expect(memoriaMb('"sockseek.exe","16240","Console","1","1,048,576 K"')).toBe(1024)
    expect(memoriaMb('INFORMACIÓN: no hay tareas ejecutándose')).toBeNull()
  })

  it('reconoce cortes, reconexiones y que lo echaron', () => {
    expect(hechoDe('2026-12-13 17:45:09 [warn] [soulseek] Connection lost. Retrying in 2s...')).toBe('corte')
    expect(hechoDe('[info] [soulseek] Reconnected successfully.')).toBe('reconecto')
    expect(hechoDe('[error] [soulseek] Soulseek server kicked this client, probably because the same account logged in elsewhere. Stopping this run.')).toBe('echado')
    expect(hechoDe('[info] [soulseek] Logging in as [Random]..')).toBe('entra')
    expect(hechoDe('[error] [daemon] Engine instance failed, restarting supervisor loop')).toBe('motor')
    expect(hechoDe('[info] [jobs] [2] SongJob: searching: Virus Wadu Wadu')).toBeNull()
  })

  it('cuenta bajados y fallados por los avisos de cada tema, sin tropezar con líneas cortadas', () => {
    const lineas = [
      '{"type":"track_list","data":{"total":3}}',
      '{"type":"track_state","data":{"terminalOutcome":"Succeeded"}}',
      '{"type":"track_state","data":{"terminalOutcome":"Failed","failureReason":"NoSearchResults"}}',
      '{"type":"track_state","data":{"terminalOutcome":"None"}}',
      '  Soda Stereo - De Musica Ligera',
      '{"type":"track_st',
    ]
    expect(cuentaLista(lineas)).toEqual({ bajados: 1, fallados: 1 })
  })

  it('cuenta las copias de --print json-all, o null si no hay lista', () => {
    expect(cuentaResultados('[{"User":{"Username":"a"}},{"User":{"Username":"b"}}]')).toBe(2)
    expect(cuentaResultados('[]')).toBe(0)
    expect(cuentaResultados('Error: no se pudo')).toBeNull()
  })

  it('los temas para bajar no se repiten y hay de dónde mirar', () => {
    expect(new Set(PARA_BAJAR.map(([a, t]) => `${a} - ${t}`)).size).toBe(PARA_BAJAR.length)
    expect(PARA_MIRAR.length).toBeGreaterThan(10)
  })
})
