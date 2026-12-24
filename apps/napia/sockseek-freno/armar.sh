#!/usr/bin/env bash
# Arma "sockseek con freno" para Mac (lo mismo que armar.ps1 en Windows: sockseek 3.1.0 + Soulseek.NET 10.0.2 + freno.patch + conexion.patch + compartir.patch + clave.patch + elegir.patch + busquedas.patch + ritmo.patch + compartir-fuera.patch + cuenta.patch),
# para Apple Silicon (osx-arm64) o Intel (osx-x64). Lo usa el armado para Mac en GitHub (.github/workflows/mac.yml).
# Uso: bash armar.sh <osx-arm64|osx-x64> <carpeta de salida> [carpeta de trabajo]
# Necesita el SDK de .NET 10 y git. Deja <salida>/sockseek (versión 3.1.0-napia.13, no necesita instalar .NET; comprimido por
# dentro, porque el .dmg no lo comprime tanto como el instalador de Windows). Ver LEEME.md.
set -euo pipefail
rid="${1:?Falta el procesador: osx-arm64 u osx-x64}"
salida="$(mkdir -p "${2:?Falta la carpeta de salida}" && cd "$2" && pwd)"
trabajo="${3:-$HOME/sockseek-freno-$rid}"
aqui="$(cd "$(dirname "$0")" && pwd)"
parche="$aqui/freno.patch"
conexion="$aqui/conexion.patch"
compartir="$aqui/compartir.patch"
clave="$aqui/clave.patch"
elegir="$aqui/elegir.patch"
busquedas="$aqui/busquedas.patch"
ritmo="$aqui/ritmo.patch"
# lo que nunca se comparte (18/12/2026): «_PAILA», proyectos de Ableton, notas de voz y --share-exclude
fuera="$aqui/compartir-fuera.patch"
# la cuenta de Soulseek por el ambiente (22/12/2026): SOCKSEEK_USERNAME y SOCKSEEK_PASSWORD pisan la config y se borran del proceso
cuenta="$aqui/cuenta.patch"
mkdir -p "$trabajo"
cd "$trabajo"

bajar() { # repositorio commit huella carpeta: el código de ese commit justo, revisado con su huella (SHA-256) antes de abrirlo
  rm -rf "$4"
  curl -fsSL "https://codeload.github.com/$1/tar.gz/$2" -o "$4.tar.gz"
  tiene="$(shasum -a 256 "$4.tar.gz" | cut -c1-64)"
  if [ "$tiene" != "$3" ]; then echo "$1 $2 no es el que está fijado (huella $tiene, se esperaba $3): ver ACTUALIZAR.md" >&2; exit 1; fi
  tar xzf "$4.tar.gz"
  mv "${1#*/}-$2" "$4"
  rm "$4.tar.gz"
}
# La versión fijada (la que manda; ver LEEME.md y ACTUALIZAR.md): sockseek v3.1.0 y Soulseek.NET 10.0.2, por su commit y su huella.
# Los parches están hechos sobre estas. Para cambiarlas: ACTUALIZAR.md (y los mismos números en armar.ps1; lo revisa un test).
bajar fiso64/sockseek baaf223f6a95545640558531ca1ef835b5918374 990688ff00fc5d3a870367626f73b64f46ddc36ecd0837a3150e6c99fa9eb96d sockseek
bajar jpdillingham/Soulseek.NET 94fba7d4056796af067e6d7b2a8628099723cd26 680de365b25377b7f37dd80a46761269bc70cb18bf9168ad39d8de84d9465cf4 Soulseek.NET

git apply --ignore-whitespace --whitespace=nowarn "$parche"
git apply --ignore-whitespace --whitespace=nowarn "$conexion"
git apply --ignore-whitespace --whitespace=nowarn "$compartir"
git apply --ignore-whitespace --whitespace=nowarn "$clave"
git apply --ignore-whitespace --whitespace=nowarn "$elegir"
git apply --ignore-whitespace --whitespace=nowarn "$busquedas"
git apply --ignore-whitespace --whitespace=nowarn "$ritmo"
git apply --ignore-whitespace --whitespace=nowarn "$fuera"
git apply --ignore-whitespace --whitespace=nowarn "$cuenta"
# dentro de una carpeta de git, git apply saltea sin avisar lo que no está debajo de la carpeta actual (pasó el 08/12)
if [ ! -f Soulseek.NET/src/Network/SolicitedConnectionThrottle.cs ] || ! grep -q 'NAPIA patch' sockseek/Sockseek.Core/Matching/Conditions/FileConditions.cs \
  || ! grep -q 'workflow-id' sockseek/Sockseek.Cli/Settings/RemoteSettings.cs \
  || [ ! -f sockseek/Sockseek.Core/Soulseek/NapiaShare.cs ] || ! grep -q 'RequireNapiaApiKey' sockseek/Sockseek.Server/ServerHost.cs \
  || [ ! -f sockseek/Sockseek.Core/Search/SearchProjection/CopyChoice.cs ] || [ ! -f Soulseek.NET/src/SolicitedConnections.cs ] || [ ! -f sockseek/Sockseek.Core/Search/SearchWindow.cs ] \
  || ! grep -q 'share-exclude' sockseek/Sockseek.Core/Settings/EngineSettings.cs || [ ! -f sockseek/Sockseek.Cli/Services/NapiaAccount.cs ]; then
  echo 'freno.patch, conexion.patch, compartir.patch, clave.patch, elegir.patch, busquedas.patch, ritmo.patch, compartir-fuera.patch o cuenta.patch no quedó aplicado: usá una carpeta de trabajo fuera de cualquier repositorio de git' >&2; exit 1
fi

export DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1
dotnet restore sockseek/Sockseek.HelpGenerator/Sockseek.HelpGenerator.csproj
dotnet publish sockseek/Sockseek.Cli/Sockseek.Cli.csproj -c Release -f net10.0 -r "$rid" -o publicado \
  -p:VersionSuffix=napia.13 -p:PublishSingleFile=true -p:PublishTrimmed=false -p:DebugType=embedded \
  -p:IncludeSymbolsInSingleFile=false -p:OpenApiGenerateDocuments=false -p:EnableCompressionInSingleFile=true --self-contained=true
cp publicado/sockseek "$salida/sockseek"
chmod +x "$salida/sockseek"
echo "Listo: $salida/sockseek"
