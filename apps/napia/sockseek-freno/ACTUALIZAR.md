# Nuestra copia de sockseek: cómo se fija y cómo se trae un arreglo de ellos

Decisión del 13/12/2026: **el sockseek de NAPIA es nuestra copia**, y la que manda. NAPIA usa solo esa. Lo que cambia en
sockseek o en Soulseek.NET entra **solo revisado y probado**, nunca solo porque salió. No escribimos un cliente propio desde
cero (comparación en `docs/pruebas/2026-12-13-conexion-unica.md`, sección 8).

## Qué está fijado

| Pieza | Etiqueta | Commit | Huella (SHA-256) de lo que se baja |
|---|---|---|---|
| sockseek (fiso64/sockseek, AGPL-3.0) | `v3.1.0` | `baaf223f6a95545640558531ca1ef835b5918374` | `990688ff00fc5d3a870367626f73b64f46ddc36ecd0837a3150e6c99fa9eb96d` |
| Soulseek.NET (jpdillingham/Soulseek.NET, GPL-3.0) | `10.0.2` | `94fba7d4056796af067e6d7b2a8628099723cd26` | `680de365b25377b7f37dd80a46761269bc70cb18bf9168ad39d8de84d9465cf4` |

- Se baja **por el commit**, no por la etiqueta: una etiqueta se puede mover y un commit no. La huella es la del `.tar.gz`
  de `https://codeload.github.com/<repositorio>/tar.gz/<commit>`. `armar.ps1`, `armar.sh` y `scripts/fuentes-gpl.mjs`
  frenan si no coincide.
- Encima van nuestros parches, en este orden: `freno.patch`, `conexion.patch`, `compartir.patch`, `clave.patch`, `elegir.patch`, `busquedas.patch`, `ritmo.patch`, `compartir-fuera.patch` y `cuenta.patch`. El resultado es **`3.1.0-napia.13`**
  (`VERSION_SOCKSEEK` en `scripts/preparar-instalador.mjs`). El instalador lleva solo esa versión.
- Los números viven en `SOCKSEEK_FIJADO` (`scripts/preparar-instalador.mjs`), y los mismos en `armar.ps1`, `armar.sh`, esta
  tabla, `AVISO.txt` y la versión que arman los dos scripts. `tests/sockseek-fijado.test.ts` revisa que coincidan.

## Si la huella no coincide

GitHub arma el `.tar.gz` en el momento y, alguna vez, cambió cómo lo comprime: el contenido es el mismo, pero la huella no.
Antes de anotar una huella nueva:
1. Bajar el commit con git (`git clone`, `git checkout <commit>`).
2. Comparar con lo que se bajó (`diff -r`): tiene que ser idéntico.
3. Recién ahí, cambiar la huella en los cinco lugares de arriba.

Si el contenido es distinto, no se arma: avisar.

## Traer un arreglo de ellos

Se hace en una rama propia (`claude/sockseek-<tema>` o `berna/sockseek-<tema>`), nunca directo en `main`.

1. **Mirar qué trae.** Leer la nota de la versión y el diff entre nuestro commit y el suyo:
   `https://github.com/fiso64/sockseek/compare/<nuestro commit>...<el suyo>`. Lo mismo con Soulseek.NET si cambia.
   Anotar en la bitácora qué arregla, qué cambia de paso, y si toca lo que NAPIA usa:
   - las opciones que pasa (`tests/fixtures/sockseek-opciones.txt`);
   - lo que lee de `--progress-json` (`packages/core/sockseek/progress.ts`);
   - el modo servidor (`daemon`, `--remote`, la API);
   - lo que tocan nuestros parches.
2. **Elegir el camino.**
   - Si es un arreglo chico y nos alcanza con eso: sumarlo como parche propio (`<tema>.patch`, aplicado después de los
     otros en `armar.ps1` y `armar.sh`), sin mover lo fijado.
   - Si conviene subir de versión entera: cambiar commit, etiqueta y huella, y rehacer los parches sobre la versión nueva.
     Cada parche tiene que aplicar sin errores; con `git apply --check` se ve antes. Ejemplo de cómo se acomodó uno:
     `freno-4.patch`, el freno para la 4.0 beta.
3. **Armar y probar.**
   - `armar.ps1` en una carpeta nueva, fuera de cualquier repositorio de git.
   - Los tests de sockseek: `dotnet test` en `Sockseek.Core.Tests` y `Sockseek.Cli.Tests`, con los nuestros incluidos.
   - `sockseek --help all` contra `tests/fixtures/sockseek-opciones.txt`, regenerándola si cambió.
   - En NAPIA: `npm run verificar`, y una corrida supervisada con bajadas reales, tema por tema y con su bitácora en
     `docs/pruebas/`.
   - Si toca la conexión o el modo servidor, una prueba larga con `scripts/conexion-larga.ts`.
4. **Subir la versión nuestra.** El número de abajo sube siempre: `napia.5`, `napia.6`… Cambia junto en
   `VersionSuffix` (`armar.ps1` y `armar.sh`), `VERSION_SOCKSEEK`, `AVISO.txt`, `scripts/licencias.ts` (con
   `npm run licencias`) y `LEEME.md`, que dice qué cambió y por qué. Si subió la base (3.1.0 a otra), también
   `aceptaComodin`, `aceptaDatos` y lo que mire la versión en `packages/core/sockseek/config.ts`.
5. **Unir** como cualquier rama: con todo lo de arriba pasado. El instalador siguiente lleva la versión nueva.

## Lo que no se hace

- No se usa el último publicado ni el que haya en la PC. El instalador lleva el nuestro (`apps/napia/recursos/sockseek`) y
  NAPIA usa solo ese (o uno copiado en su carpeta de datos, `%APPDATA%\NAPIA\sockseek`): ni la carpeta de programas, ni el
  PATH, ni uno elegido a mano, que ya no está en la pantalla (`findSockseek`, `packages/core/sockseek/config.ts`).
- **Para probar otro** (una versión nueva antes de fijarla, la 4.0 beta): solo con la variable `NAPIA_SOCKSEEK=<ruta al .exe>`
  al abrir NAPIA, sin interfaz. NAPIA lo usa con lo que esa versión entienda (`aceptaComodin`, `aceptaDatos`), y la
  conexión única, solo si es napia.4 o más nueva (`aceptaConexion`). PAILA mira la misma variable en su chequeo.
- No se pasa a una beta para el instalador. La 4.0 se prueba aparte (`freno-4.patch`, `tests/napia-sockseek4.test.ts`).
- No se mezcla un arreglo de ellos con un cambio nuestro en el mismo parche: cada cosa en su parche y con su nota.
