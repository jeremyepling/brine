#Requires -Version 7
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet('1.21.1','26.1.2','26.3','26.4.1')][string]$Target,
    [Parameter(Mandatory)][ValidateSet('fabric','neoforge')][string]$Loader,
    [string]$Version,
    [switch]$Offline,
    [string]$Gradle
)
$ErrorActionPreference = 'Stop'
$root = Join-Path (Split-Path $PSScriptRoot) 'pack-client'
if (!$Version) { $Version = (Get-Content -Raw -LiteralPath "$root/version.txt").Trim() }
if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw 'Expected a numeric Studio version.' }
if (!$Gradle) {
    $cache = if ($env:GRADLE_USER_HOME) { $env:GRADLE_USER_HOME } else { "$HOME/.gradle" }
    $Gradle = Get-ChildItem "$cache/wrapper/dists/gradle-9.8.1-bin/*/gradle-9.8.1/bin/gradle.bat" -ErrorAction SilentlyContinue |
        Select-Object -First 1 -ExpandProperty FullName
    if (!$Gradle) { $Gradle = (Get-Command gradle).Source }
}
$options = @('-p',$root,"-Pmc=$Target","-Pplatform=$Loader","-PstudioVersion=$Version",'packClient','--console=plain')
if ($Offline) { $options += '--offline' }
& $Gradle @options
if ($LASTEXITCODE) { throw "Studio $Target $Loader build failed ($LASTEXITCODE)." }
$jar = Join-Path $root "build/libs/worldstudio_menu-$Target-$Loader-$Version.jar"
if (!(Test-Path -LiteralPath $jar -PathType Leaf)) { throw "Missing package $jar" }
Write-Output $jar
