# sockseek con freno (para NAPIA)

**El problema.** Con el puerto de escucha cerrado (lo normal en una casa: el router no deja entrar conexiones), cada usuario de Soulseek que tiene lo que buscás le pide al servidor que lo llames vos. sockseek (con la librería Soulseek.NET) los llama **a todos a la vez**: con un tema popular, unas 5.000 conexiones en 3 segundos. Muchos routers de casa se llenan y dejan de dejar pasar conexiones nuevas (ni internet) por segundos o minutos, y las descargas no arrancan. Medido el 21/10/2026 en una PC hogareña, con el router común que da un proveedor de internet: 0 de 3 temas bajados, internet cortado hasta 2 minutos.

**El freno.** `freno.patch` cambia una sola cosa en Soulseek.NET 10.0.2: esos pedidos del servidor ("conectate con tal usuario", tipo P) pasan por una fila. Hay como mucho 48 en curso y arrancan 25 por segundo como máximo. Los que esperan más de 6 segundos se descartan: se pierden algunos resultados de búsqueda, nunca una descarga. Los usuarios de los que se está bajando pasan sin fila. Se puede ajustar sin rearmar, con `SOULSEEK_SOLICITED_MAX`, `SOULSEEK_SOLICITED_PER_SECOND` y `SOULSEEK_SOLICITED_WAIT_MS` (`SOULSEEK_SOLICITED_MAX=0` lo apaga). Además, el parche hace que sockseek use esa copia de Soulseek.NET en vez del paquete de NuGet.

Resultado en la misma PC: como mucho ~55 conexiones abriéndose a la vez, internet sin un solo corte, 3 de 3 temas bajados (y otras dos listas de prueba, bajadas también).

**Dos arreglos al buscar** (08/12/2026, con la 3.1.0; prueba en `docs/pruebas/napia-a-fondo-2026-12-08.md`, cada uno con su test en `Sockseek.Core.Tests`):
- **El tema justo dentro de un disco que se llama como uno de sus temas.** En "Daddy Yankee - Talento de barrio - 04 - Pose.flac" el título pedido ("Talento de barrio") está en el nombre, pero es el del disco: sockseek elegía "Pose". Ahora, si el título aparece solo antes de un número de tema y más palabras, no cuenta como el título (`FileConditions.TitleOnlyBeforeTrackNumber`). Vale para preferir (`--pref-strict-title`, prendido de fábrica) y para exigir (`--strict-title`).
- **El artista escrito sin espacios.** En la búsqueda más amplia (`--desperate` o `--fallback-level 3`), la búsqueda por el título solo pide el artista sin espacios ni signos en la ruta ("Alma Fuerte" encuentra "Almafuerte/.../08 - Buitres.flac"; `FileConditions.ArtistIgnoringSpaces`). Se probó pedir la duración en vez del artista y trajo temas de otros que duraban casi lo mismo ("Huellas", "Ella", "Galaxy").

**Búsquedas que el servidor descarta** (10/12/2026, `3.1.0-napia.2`; prueba en `docs/pruebas/2026-12-10-napia-ritmo-busquedas.md`, con tests en `Sockseek.Core.Tests`):
- **El comodín.** El servidor de Soulseek descarta sin avisar las búsquedas con algunas palabras: "gorillaz" (sola o con lo que sea), "prince" con "purple" o "purple rain" (y quizás "summer of 69", que dio 0 en la única prueba). No vuelve ni un archivo, aunque cientos de usuarios lo tengan. Cambiando la primera letra de cada palabra por `*` pasa ("*orillaz *eel *ood inc": 208 archivos, todos de Gorillaz). Con `--wildcard-retry`, una búsqueda que no trae ni un archivo se repite una vez así (`Searcher.RunSearches`, `WildcardSearchText`). No depende de una lista: sirve también para las palabras que nadie anotó. NAPIA lo pasa solo a este sockseek (`aceptaComodin` en `packages/core/sockseek/config.ts`): uno más viejo no arrancaría con una opción que no conoce. Sin la opción, sockseek busca igual que antes.
- **La lista de sockseek, al día.** sockseek ya traía una lista de palabras a las que les pone el comodín de entrada (`bannedTerms`), pero vieja: tenía "purple rain" y no "prince" con "purple" (y "prince *urple rain" tampoco pasa), ni "gorillaz". Se suman solo las dos probadas varias veces y que no están en la lista del servidor ("gorillaz" y "prince" con "purple"), y cada combinación se busca en el texto como estaba (antes, con "purple rain" primero, "prince purple" no se encontraba nunca).
- **La lista de frases del servidor** (mensaje 160). Soulseek.NET la recibía y sockseek no la miraba. Ahora la guarda, anota cuántas llegaron, **les pone el comodín de entrada a las búsquedas que tienen una de esas frases entera** (`Searcher.ServerExcludedPhrases`, `WildcardExcludedPhrases`: "bryan adams summer of 69" → "*ryan *dams summer of 69"), así la lista se mantiene sola, y con `--progress-json` la avisa (`{"type":"excluded_phrases","data":{"count":6,"phrases":[…]}}`). El 10/12 eran 6 ("bryan adams", "village people" y cuatro más) y **no** están Prince ni Gorillaz: no es lo que las deja en cero. Tampoco frena mucho: "Village People YMCA" trajo 58 archivos con "village people" en la ruta.

**Para la 4.0 (beta, solo pruebas).** `freno-4.patch` es el mismo freno acomodado a sockseek 4.0.0-beta.7: las partes de Soulseek.NET son idénticas; cambian solo las líneas de alrededor en el `.csproj` y en `SoulseekClientManager.cs`. Revisado el 08/12 con `git apply --check` sobre el código de la beta.7. No va al instalador mientras la 4.0 sea beta.

**Armarlo.** Hace falta el SDK de .NET 10 (`winget install Microsoft.DotNet.SDK.10`) y git:

```
powershell -ExecutionPolicy Bypass -File armar.ps1 -Trabajo C:\sockseek-freno
```

Baja sockseek v3.1.0 y Soulseek.NET 10.0.2 de GitHub (versiones fijas), aplica el parche y deja `publicado\sockseek.exe` (versión `3.1.0-napia.2`, unos 116 MB, no necesita instalar .NET). Usá una carpeta de ruta corta: con más de 260 caracteres, el armado de .NET falla.

Más fácil, desde la raíz del repositorio: `npm run sockseek:freno` lo arma y lo deja en `apps/napia/recursos/sockseek/sockseek.exe` (o `npm run sockseek:freno -- --desde <exe>` copia uno ya armado). El `.exe` no va al repositorio.

**Dónde lo busca NAPIA.** Primero el que elegiste a mano. Después el que viene con NAPIA: `apps/napia/recursos/sockseek/` (en el programa instalado, `resources/napia/recursos/sockseek/`, si el instalador lo lleva: ver `docs/DECISIONES.md`). Después, uno copiado en su carpeta de datos (`%APPDATA%\NAPIA\sockseek`). Recién al final busca el sockseek de siempre. NAPIA lo reconoce por la versión (`-napia`) y muestra "con freno (versión modificada)". Con un sockseek sin freno, avisa antes de bajar.

**Número de cliente propio.** Soulseek.NET pide que cada programa se identifique ante el servidor de Soulseek con un número propio. sockseek usa 800850000–800859999; esta versión modificada usa **826102100**.

**Licencias.** sockseek es **AGPL-3.0**; Soulseek.NET es **GPL-3.0 con términos adicionales**: decir en la interfaz y en la documentación que es una versión modificada, marcar los archivos cambiados, no hacerse pasar por el original y usar un número de cliente propio. Todo eso está hecho:
- el parche marca cada archivo;
- NAPIA dice "sockseek modificado para NAPIA" y su ⓘ explica que es una versión modificada;
- `apps/napia/recursos/sockseek/AVISO.txt` lleva el aviso y está junto a las tres licencias.

Quien lo reparta tiene que ofrecer el código: el de esas dos versiones más `freno.patch`.

This is a modified version of Soulseek.NET.  It is not maintained by, endorsed by, or affiliated with the Soulseek.NET project or its author(s).
