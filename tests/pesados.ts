// Los tests pesados: los que arman audio con ffmpeg o corren el análisis de verdad, y unos pocos que sin ffmpeg igual tardan.
// Son los que se caen por tiempo con la PC cargada. Todo lo demás es rápido:
//
//   npm run test:rapido   todo menos esta lista: menos de un minuto, no necesita turno. Para correr mientras se escribe.
//   npm test              todo (rápidos y pesados juntos). Es trabajo pesado: mirar `npm run turnos` antes.
//   npm run verificar     primero los rápidos y, si pasan, los pesados y el laboratorio.
//
// Un test nuevo que trae el paquete ffmpeg-static (él o una ayuda de tests/ que importa) tiene que anotarse acá: si no,
// tests/pesados.test.ts falla y dice cuál. Uno sin ffmpeg que tarda (más de unos 5 s con la PC quieta) va además en POR_TIEMPO
// con lo que tardó; `npm run verificar` avisa de los rápidos que pasan de 20 s. Para medir: scripts/tiempos-tests.mjs.
// Medido el 12/12/2026 con la PC quieta: la suite entera, 5 min.

/** Los que no usan ffmpeg y están por lo que tardan: segundos medidos con la PC quieta (12/12/2026). */
export const POR_TIEMPO: Record<string, number> = {
  'tests/analisis-igual.test.ts': 6,
  'tests/bandeja-pasar.test.ts': 5,
  'tests/bitperfect-mpv.test.ts': 6, // mpv de verdad en salida nula, medido el 25/12
  'tests/dj-memoria.test.ts': 48,
  'tests/grilla-vivo-2.test.ts': 20,
  'tests/inspector.test.ts': 7,
  'tests/napia-apartadas.test.ts': 40, // medido el 26/12: casi todo es esperar al sockseek de mentira
  'tests/napia-carpetas.test.ts': 9,
  'tests/napia-cierre-justo.test.ts': 23, // las dos del cierre, medidas el 24/12: casi todo es esperar
  'tests/napia-cierre.test.ts': 32,
  'tests/napia-opciones.test.ts': 14,
  'tests/separar-modelos.test.ts': 36, // medido el 14/12 con la PC cargada
}

/** Todos los pesados, en orden alfabético (rutas desde la raíz del proyecto, como las quiere vitest). */
export const PESADOS: string[] = [
  'tests/analisis-igual.test.ts', 'tests/analysis.test.ts', 'tests/anio.test.ts', 'tests/aplicar-anotado.test.ts', 'tests/aplicar-avance.test.ts', 'tests/aplicar-borrar.test.ts', 'tests/aplicar-un-numero.test.tsx', 'tests/aplicar.test.ts', 'tests/arreglar-avisos.test.tsx', 'tests/arreglar-choques.test.ts', 'tests/arreglar-hoy.test.ts', 'tests/arreglar-romper.test.ts', 'tests/audd.test.ts',
  'tests/bandeja-elegidos.test.ts', 'tests/bandeja-pasar.test.ts', 'tests/bandeja-vigilada.test.ts', 'tests/barra-con-archivos.test.ts', 'tests/barra-cuenta-caminos.test.ts', 'tests/barra-cuenta.test.ts', 'tests/barra-pedidos.test.ts', 'tests/barra-respaldo.test.ts', 'tests/bitperfect-mpv.test.ts', 'tests/bloques-anteriores.test.ts', 'tests/bloques-deshacer.test.ts', 'tests/bpm-tono-basura.test.ts',
  'tests/calidad-corte.test.ts', 'tests/calidad-repaso.test.ts', 'tests/calidad-restos.test.ts', 'tests/carpetas-recien.test.ts', 'tests/carry-celular.test.ts',
  'tests/carry.test.ts', 'tests/changes-antes.test.ts', 'tests/changes.test.ts', 'tests/chequeo.test.ts',
  'tests/choques.test.ts', 'tests/chromaprint.test.ts', 'tests/comprimidos-papelera.test.ts', 'tests/comprimidos.test.ts',
  'tests/control-empaquetado.test.ts', 'tests/convert.test.ts', 'tests/core.test.ts', 'tests/cortado.test.ts', 'tests/deshacer-azar.test.ts', 'tests/deshacer-borrado-limites.test.ts',
  'tests/deshacer-borrado-sonido.test.ts', 'tests/deshacer-borrado-tapa.test.ts', 'tests/deshacer-borrado.test.ts',
  'tests/deshacer-cadena.test.ts', 'tests/deshacer-carpeta-quitada.test.ts', 'tests/deshacer-enlaces.test.ts',
  'tests/deshacer-lo-tuyo.test.ts', 'tests/deshacer-lugares.test.ts', 'tests/deshacer-mayusculas.test.ts', 'tests/deshacer-partes.test.ts', 'tests/deshacer-renglones.test.ts', 'tests/deshacer-revision.test.ts', 'tests/desorden.test.ts', 'tests/disco-desconectado.test.ts', 'tests/dj-memoria.test.ts',
  'tests/djexport.test.ts', 'tests/duplicados-ninguna.test.ts', 'tests/duplicados-pedazos.test.ts',
  'tests/duplicados-sonido.test.ts', 'tests/dups-trampa.test.ts', 'tests/energia-estilo.test.ts', 'tests/enginedj.test.ts',
  'tests/errores-conocidos.test.ts', 'tests/escaneo-para-despues.test.ts', 'tests/escribir-webm.test.ts', 'tests/escritura-cuidada.test.ts', 'tests/estado.test.ts', 'tests/etiquetas-intactas.test.ts',
  'tests/export.test.ts', 'tests/extensions.test.ts', 'tests/fecha-archivo.test.ts', 'tests/flac-sin-relleno.test.ts', 'tests/flac-suma.test.ts',
  'tests/folderplaylists.test.ts', 'tests/freno-formatos.test.ts', 'tests/freno-segundo-intento.test.ts', 'tests/generos-varios-escribir.test.ts', 'tests/gridrefold.test.ts',
  'tests/grilla-elegida.test.ts', 'tests/grilla-vivo-2.test.ts', 'tests/grilla-vivo.test.ts', 'tests/heredar.test.ts',
  'tests/historial-carpeta-quitada.test.ts', 'tests/history.test.ts', 'tests/id3-desincronizado.test.ts', 'tests/improve.test.ts', 'tests/inspector.test.ts',
  'tests/intensity.test.ts', 'tests/interrupciones.test.ts', 'tests/licencias.test.ts', 'tests/lista-vista-archivos.test.ts', 'tests/lista-vista-medio-archivos.test.ts', 'tests/listas-rotas.test.ts', 'tests/listas.test.ts',
  'tests/llegada-reemplazo.test.ts', 'tests/llevar-carpetas.test.ts', 'tests/mismo-tema.test.ts', 'tests/missing.test.ts', 'tests/mover-al-dia.test.ts', 'tests/mp3-raros.test.ts',
  'tests/mp5-etapa3-aplicar-400.test.ts',
  'tests/mpv.test.ts', 'tests/mudanza.test.ts', 'tests/musicbrainz.test.ts', 'tests/napia-1-1-6.test.ts',
  'tests/napia-apartadas.test.ts', 'tests/napia-apuntes.test.ts', 'tests/napia-calidad.test.ts', 'tests/napia-carpetas.test.ts', 'tests/napia-cierre-justo.test.ts', 'tests/napia-cierre.test.ts',
  'tests/napia-continua.test.ts',
  'tests/napia-fama-punta.test.ts', 'tests/napia-lentitud.test.ts', 'tests/napia-misma-mezcla.test.ts', 'tests/napia-muestra.test.ts',
  'tests/napia-nadie-lo-tiene.test.ts', 'tests/napia-no-es-musica.test.ts', 'tests/napia-nota-minima.test.ts', 'tests/napia-opciones.test.ts', 'tests/napia-para-escuchar.test.ts',
  'tests/napia-reemplazo.test.ts', 'tests/napia-tramos.test.ts', 'tests/napia-uso-real.test.ts', 'tests/napia-versiones.test.ts', 'tests/nombres-ensayo.test.ts', 'tests/nunca-consigo-mismo.test.ts',
  'tests/oplock.test.ts', 'tests/ops-copia.test.ts', 'tests/ops-respaldo.test.ts', 'tests/ops.test.ts',
  'tests/opus-con-id3.test.ts', 'tests/organizar-barra.test.ts', 'tests/organizar-letras.test.ts', 'tests/organizer.test.ts', 'tests/otra-mezcla.test.ts', 'tests/papelera-lugar.test.ts',
  'tests/playlistops.test.ts', 'tests/playlists.test.ts', 'tests/precise.test.ts', 'tests/prints.test.ts', 'tests/programa-colgado.test.ts',
  'tests/propuestas-rutas.test.ts', 'tests/queue.test.ts', 'tests/reanalysis.test.ts', 'tests/recortar-archivo.test.ts',
  'tests/recortar-silencios.test.ts', 'tests/recovery.test.ts', 'tests/reemplazar-ocupado.test.ts', 'tests/reemplazo-en-espera.test.ts', 'tests/reemplazo-trabado.test.ts', 'tests/rekordbox-pro.test.ts', 'tests/rekordbox.test.ts',
  'tests/repetidos-deshacer.test.ts', 'tests/replace.test.ts', 'tests/respaldo-liviano.test.ts', 'tests/restos-organizar.test.ts', 'tests/resumen-borrados.test.ts', 'tests/revision-internet.test.ts',
  'tests/revision.test.ts', 'tests/roots.test.ts', 'tests/separar-modelos.test.ts', 'tests/separar-tramos.test.ts',
  'tests/separar-voz.test.ts', 'tests/silencios.test.ts', 'tests/sin-avance.test.ts', 'tests/sonido-reemplazos.test.ts', 'tests/space.test.ts',
  'tests/tags-formats.test.ts', 'tests/tags-relleno-id3.test.ts', 'tests/tags-varios-valores.test.ts',
  'tests/tapa-carpeta.test.ts', 'tests/tapa-chica-error.test.ts', 'tests/tapa-de-carpeta.test.ts', 'tests/tapas-volumen.test.ts', 'tests/tasa-archivos.test.ts', 'tests/textosidioma.test.ts', 'tests/tidy-pendrive.test.ts', 'tests/tidy-supervisada.test.ts',
  'tests/tidy.test.ts', 'tests/trackid.test.ts', 'tests/trackinfo.test.ts', 'tests/tracklist-base.test.ts', 'tests/tramo.test.ts',
  'tests/trash.test.ts', 'tests/usabilidad-2b.test.ts', 'tests/version-leida.test.ts', 'tests/vistos.test.ts',
  'tests/wishlist-inbox.test.ts', 'tests/wma-tags.test.ts',
]
