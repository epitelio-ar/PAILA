# Arma "sockseek con freno" (sockseek 3.1.0 + Soulseek.NET 10.0.2 + freno.patch + conexion.patch + compartir.patch + clave.patch + elegir.patch + busquedas.patch + ritmo.patch + compartir-fuera.patch + cuenta.patch) en una carpeta de trabajo.
# Uso: powershell -ExecutionPolicy Bypass -File armar.ps1 [-Trabajo C:\carpeta]
# Necesita el SDK de .NET 10 (winget install Microsoft.DotNet.SDK.10) y git (para aplicar el parche).
# Deja sockseek.exe (3.1.0-napia.13) en <Trabajo>\publicado. Ver LEEME.md.
# (una carpeta de ruta corta: con más de 260 caracteres el armado de .NET falla)
param([string]$Trabajo = (Join-Path $env:USERPROFILE 'sockseek-freno'))
$ErrorActionPreference = 'Stop'
$parche = Join-Path $PSScriptRoot 'freno.patch'
# la conexión única (13/12/2026): --workflow-id, no volver a entrar solo si lo echan, el tope de espera al reconectar
$conexion = Join-Path $PSScriptRoot 'conexion.patch'
# compartir una carpeta (13/12/2026): --share, --upload-slots, --upload-speed-limit-kib, --share-pause-file
$compartir = Join-Path $PSScriptRoot 'compartir.patch'
# la clave del modo servidor y nada de comandos en él (13/12/2026, revisión de código M1): SOCKSEEK_DAEMON_API_KEY, SOCKSEEK_DAEMON_NO_ACTIONS
$clave = Join-Path $PSScriptRoot 'clave.patch'
# elegir entre copias del mismo tema (13/12/2026): el FLAC lleno antes que el liviano, lo muy lento al fondo, la nota ~ y lo que cuenta de cada intento
$elegir = Join-Path $PSScriptRoot 'elegir.patch'
# las búsquedas a la vez (14/12/2026): el freno atiende primero lo más nuevo y --retry-starved repite la que perdió respuestas
$busquedas = Join-Path $PSScriptRoot 'busquedas.patch'
# la ventana de búsquedas que se recuerda (15/12/2026): --search-ledger, el límite contado de verdad y anotado en un archivo
$ritmo = Join-Path $PSScriptRoot 'ritmo.patch'
# lo que nunca se comparte (18/12/2026): «_PAILA», proyectos de Ableton, notas de voz y --share-exclude (los inéditos y la producción de PAILA)
$fuera = Join-Path $PSScriptRoot 'compartir-fuera.patch'
# la cuenta de Soulseek por el ambiente (22/12/2026): SOCKSEEK_USERNAME y SOCKSEEK_PASSWORD pisan la config y se borran del proceso
$cuenta = Join-Path $PSScriptRoot 'cuenta.patch'
New-Item -ItemType Directory -Force $Trabajo | Out-Null
Set-Location $Trabajo

# Bajar(repositorio, commit, huella, carpeta): el código de ese commit justo, revisado con su huella (SHA-256) antes de abrirlo.
function Bajar($repo, $commit, $huella, $carpeta) {
  if (Test-Path $carpeta) { Remove-Item -Recurse -Force $carpeta }
  Invoke-WebRequest "https://codeload.github.com/$repo/tar.gz/$commit" -OutFile "$carpeta.tar.gz"
  $tiene = (Get-FileHash -Algorithm SHA256 "$carpeta.tar.gz").Hash.ToLower()
  if ($tiene -ne $huella) { throw "$repo $commit no es el que está fijado (huella $tiene, se esperaba $huella): ver ACTUALIZAR.md" }
  tar xzf "$carpeta.tar.gz"
  $raiz = "$(($repo -split '/')[1])-$commit"
  Rename-Item $raiz $carpeta
  Remove-Item "$carpeta.tar.gz"
}
# La versión fijada (la que manda; ver LEEME.md y ACTUALIZAR.md): sockseek v3.1.0 y Soulseek.NET 10.0.2, por su commit y su huella.
# Los parches están hechos sobre estas. Para cambiarlas: ACTUALIZAR.md (y los mismos números en armar.sh; lo revisa un test).
Bajar 'fiso64/sockseek' 'baaf223f6a95545640558531ca1ef835b5918374' '990688ff00fc5d3a870367626f73b64f46ddc36ecd0837a3150e6c99fa9eb96d' 'sockseek'
Bajar 'jpdillingham/Soulseek.NET' '94fba7d4056796af067e6d7b2a8628099723cd26' '680de365b25377b7f37dd80a46761269bc70cb18bf9168ad39d8de84d9465cf4' 'Soulseek.NET'

git apply --ignore-whitespace --whitespace=nowarn $parche
if ($LASTEXITCODE -ne 0) { throw 'No se pudo aplicar freno.patch' }
git apply --ignore-whitespace --whitespace=nowarn $conexion
if ($LASTEXITCODE -ne 0) { throw 'No se pudo aplicar conexion.patch' }
git apply --ignore-whitespace --whitespace=nowarn $compartir
if ($LASTEXITCODE -ne 0) { throw 'No se pudo aplicar compartir.patch' }
git apply --ignore-whitespace --whitespace=nowarn $clave
if ($LASTEXITCODE -ne 0) { throw 'No se pudo aplicar clave.patch' }
git apply --ignore-whitespace --whitespace=nowarn $elegir
if ($LASTEXITCODE -ne 0) { throw 'No se pudo aplicar elegir.patch' }
git apply --ignore-whitespace --whitespace=nowarn $busquedas
if ($LASTEXITCODE -ne 0) { throw 'No se pudo aplicar busquedas.patch' }
git apply --ignore-whitespace --whitespace=nowarn $ritmo
if ($LASTEXITCODE -ne 0) { throw 'No se pudo aplicar ritmo.patch' }
git apply --ignore-whitespace --whitespace=nowarn $fuera
if ($LASTEXITCODE -ne 0) { throw 'No se pudo aplicar compartir-fuera.patch' }
git apply --ignore-whitespace --whitespace=nowarn $cuenta
if ($LASTEXITCODE -ne 0) { throw 'No se pudo aplicar cuenta.patch' }
# dentro de una carpeta de git, git apply saltea sin avisar lo que no está debajo de la carpeta actual (pasó el 08/12)
if (-not (Test-Path 'Soulseek.NET/src/Network/SolicitedConnectionThrottle.cs') -or -not (Select-String -Quiet -Path 'sockseek/Sockseek.Core/Matching/Conditions/FileConditions.cs' -Pattern 'NAPIA patch') -or -not (Select-String -Quiet -Path 'sockseek/Sockseek.Cli/Settings/RemoteSettings.cs' -Pattern 'workflow-id') -or -not (Test-Path 'sockseek/Sockseek.Core/Soulseek/NapiaShare.cs') -or -not (Select-String -Quiet -Path 'sockseek/Sockseek.Server/ServerHost.cs' -Pattern 'RequireNapiaApiKey') -or -not (Test-Path 'sockseek/Sockseek.Core/Search/SearchProjection/CopyChoice.cs') -or -not (Test-Path 'Soulseek.NET/src/SolicitedConnections.cs') -or -not (Test-Path 'sockseek/Sockseek.Core/Search/SearchWindow.cs') -or -not (Select-String -Quiet -Path 'sockseek/Sockseek.Core/Settings/EngineSettings.cs' -Pattern 'share-exclude') -or -not (Test-Path 'sockseek/Sockseek.Cli/Services/NapiaAccount.cs')) {
  throw 'freno.patch, conexion.patch, compartir.patch, clave.patch, elegir.patch, busquedas.patch, ritmo.patch, compartir-fuera.patch o cuenta.patch no quedó aplicado: usá una carpeta de trabajo fuera de cualquier repositorio de git'
}

$env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'; $env:DOTNET_NOLOGO = '1'
dotnet restore sockseek/Sockseek.HelpGenerator/Sockseek.HelpGenerator.csproj
dotnet publish sockseek/Sockseek.Cli/Sockseek.Cli.csproj -c Release -f net10.0 -r win-x64 -o publicado `
  -p:VersionSuffix=napia.13 -p:PublishSingleFile=true -p:PublishTrimmed=false -p:DebugType=embedded `
  -p:IncludeSymbolsInSingleFile=false -p:OpenApiGenerateDocuments=false --self-contained=true
if ($LASTEXITCODE -ne 0) { throw 'No se pudo armar sockseek' }
& (Join-Path $Trabajo 'publicado\sockseek.exe') --version
