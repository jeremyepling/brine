#Requires -Version 7
param([string]$Clients, [string]$TestHome, [string]$Projects)
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
$repo=Split-Path $PSScriptRoot
$version=(Get-Content "$repo/pack-client/version.txt" -Raw).Trim()
if (!$Projects) {
    $Projects=Split-Path $repo
    if ((Split-Path $Projects -Leaf) -eq 'brine-worktrees') { $Projects=Split-Path $Projects }
}
if (!$Clients) { $Clients="$repo/pack-client/build/libs" }
$build="$repo\local\companion"
$cache="$build/cache"
$work=Join-Path $build ([guid]::NewGuid().ToString('N'))
try {
$app="$work\payload"
$null=New-Item -ItemType Directory -Force -Path $cache,"$app/scripts/voice","$app/Clients","$app/companion"
function Get-PinnedFile($Name,$Url,$Digest) {
    $path=Join-Path $cache $Name
    if (!(Test-Path -LiteralPath $path)) { curl.exe -fsSL --retry 2 --max-time 180 $Url -o $path }
    if ((Get-FileHash -LiteralPath $path).Hash -ne $Digest) { throw "Wrong SHA-256 for $Name" }
    return $path
}
# Node distribution SHASUMS256.txt and electron-builder-binaries release asset digests.
$node=Get-PinnedFile node.zip https://nodejs.org/dist/v24.24.0/node-v24.24.0-win-x64.zip 97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc
$nsis=Get-PinnedFile nsis.tar.gz 'https://github.com/electron-userland/electron-builder-binaries/releases/download/nsis%402.0.4/nsis-bundle-3.13.tar.gz' c18e9ad9684cf4c5bbd7b768cbf1b056d40771d7bd9ae1b513346452decf89d2
tar.exe -xf $node -C $work node-v24.24.0-win-x64/node.exe node-v24.24.0-win-x64/LICENSE
tar.exe -xf $nsis -C $work nsis-bundle/windows nsis-bundle/LICENSE
Copy-Item "$work/node-v24.24.0-win-x64/node.exe" $app
Copy-Item "$work/node-v24.24.0-win-x64/LICENSE" "$app/Node-LICENSE.txt"
Copy-Item "$work/nsis-bundle/LICENSE" "$app/NSIS-LICENSE.txt"
Copy-Item "$repo/LICENSE" "$app/brine-LICENSE.txt"
Copy-Item "$PSScriptRoot/Getting started.txt" $app
Copy-Item "$PSScriptRoot/desktop.mjs" "$app/companion"
foreach($name in 'pack-voice','brine-supplies','brine-voice','codex-runtime'){
    Copy-Item "$repo/scripts/$name.mjs" "$app/scripts"
}
# Package only these reviewed, dependency-free campaign modules. Normalize
# checkout line endings before checking the content pins and writing the copy.
function Copy-CampaignModule($Project,$Name,$Hash) {
    $text=[IO.File]::ReadAllText((Join-Path $Projects "$Project/$Name")).Replace("`r`n","`n")
    $bytes=[Text.Encoding]::UTF8.GetBytes($text)
    if ([Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)) -ne $Hash) {
        throw "Unexpected $Project/$Name. Check the pinned revision in companion/README.md."
    }
    $null=New-Item -ItemType Directory -Force -Path "$app/modules/$Project"
    [IO.File]::WriteAllBytes("$app/modules/$Project/$Name",$bytes)
}
Copy-CampaignModule quest-atlas campaign-tools.mjs 8d4624139b2b552dd7578c8484d1296da22a0d2e69963542534d136aa46fbad1
Copy-CampaignModule modpack-toolkit campaign-index.mjs f30b4d7295638046590c182c4f448628621ba51e42e0dff41ee75482c5ac3f80
$manifest=[ordered]@{}
$legacy=foreach($minecraft in '1.21.1','26.1.2','26.3','26.4.1'){
    foreach($loader in 'fabric','neoforge'){
        'Delete "$INSTDIR\Clients\brine-'+$minecraft+'-'+$loader+'-0.1.8.jar"'
    }
}
$legacy | Set-Content "$work/remove-legacy.nsh"
foreach($minecraft in '1.21.1','26.1.2','26.3','26.4.1'){
    foreach($loader in 'fabric','neoforge'){
        $file="brine-$minecraft-$loader-$version.jar"
        $jar=Join-Path $Clients $file
        $zip=[IO.Compression.ZipFile]::OpenRead($jar)
        try {
            $reader=[IO.StreamReader]::new($zip.GetEntry('brine.properties').Open())
            $meta=ConvertFrom-StringData $reader.ReadToEnd()
            $reader.Dispose()
            $descriptor=if($loader -eq 'fabric'){'fabric.mod.json'}else{'META-INF/neoforge.mods.toml'}
            if (!$zip.GetEntry($descriptor) -or $meta.version -ne $version -or $meta.minecraft -ne $minecraft -or $meta.loader -ne $loader) {
                throw "Wrong client $file"
            }
        } finally { $zip.Dispose() }
        Copy-Item -LiteralPath $jar "$app/Clients"
        $hash=(Get-FileHash -LiteralPath "$app/Clients/$file" -Algorithm SHA512).Hash.ToLowerInvariant()
        $manifest[$hash]=@{minecraft=$minecraft;loader=$loader;version=$version}
    }
}
if($manifest.Count -ne 8){throw 'Expected eight distinct clients'}
$manifest | ConvertTo-Json | Set-Content "$app/companion/clients.json" -Encoding utf8
# Generate a small pixel-art cube for the tray and setup icon.
Add-Type -AssemblyName System.Drawing
$bmp=[Drawing.Bitmap]::new(32,32)
for($y=0;$y -lt 32;$y++){
    for($x=0;$x -lt 32;$x++){
        $d=[Math]::Abs($x-15.5)
        if($d -gt 13 -or $y -lt 2+$d/2 -or $y -gt 30-$d/2){continue}
        $color=if($y -lt 16-$d/2){'#97F5CC'}elseif($x -lt 16){'#149E96'}else{'#16526D'}
        $bmp.SetPixel($x,$y,[Drawing.ColorTranslator]::FromHtml($color))
    }
}
$icon=[Drawing.Icon]::FromHandle($bmp.GetHicon())
$stream=[IO.File]::Create("$work/brine.ico")
try{$icon.Save($stream)}finally{$stream.Dispose();$icon.Dispose();$bmp.Dispose()}
$csc="$env:windir/Microsoft.NET/Framework64/v4.0.30319/csc.exe"
$speech="$env:windir\Microsoft.NET\assembly\GAC_MSIL\System.Speech\v4.0_4.0.0.0__31bf3856ad364e35\System.Speech.dll"
& $csc /nologo /optimize+ /platform:x64 /target:exe "/out:$app\scripts\voice\brine-voice.exe" "/reference:$speech" /reference:System.Management.dll /reference:System.Web.Extensions.dll "$repo\scripts\voice\WindowsAudio.cs" "$repo\scripts\voice\WindowsVoiceHost.cs"
& $csc /nologo /optimize+ /platform:x64 /target:winexe "/out:$app\Brine.exe" "/win32icon:$work\brine.ico" /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.Web.Extensions.dll "$PSScriptRoot\Tray.cs"
Copy-Item "$PSScriptRoot/Setup.nsi" $work
$remove=foreach($item in Get-ChildItem $app -File -Recurse){
    'Delete "$INSTDIR\'+[IO.Path]::GetRelativePath($app,$item.FullName)+'"'
}
$remove+=foreach($item in Get-ChildItem $app -Directory -Recurse | Sort-Object FullName -Descending){
    'RMDir "$INSTDIR\'+[IO.Path]::GetRelativePath($app,$item.FullName)+'"'
}
$remove|Set-Content "$work/remove-files.nsh"
$out="$build\brine-companion-1.0.1-windows-x64.exe"
$defines=@()
if($TestHome){
    $TestHome=(Resolve-Path -LiteralPath $TestHome).Path
    $id=Split-Path $TestHome -Leaf
    if($id -notmatch '^[a-f0-9]{32}$'){throw 'Expected a unique test folder'}
    $defines=@("/DTESTHOME=$TestHome","/DTESTID=$id")
    $out="$TestHome\fixture.exe"
}
$oldNSIS=$env:NSISDIR
$env:NSISDIR="$work\nsis-bundle\windows"
try { & "$env:NSISDIR\makensis.exe" /V2 "/DOUTPUT=$out" @defines "$work\Setup.nsi"
} finally { $env:NSISDIR=$oldNSIS }
Get-FileHash -LiteralPath $out
} finally {
    if ((Test-Path -LiteralPath $work) -and (Get-Item -LiteralPath $work).FullName -eq $work -and
        (Split-Path $work) -eq $build -and (Split-Path $work -Leaf) -match '^[a-f0-9]{32}$') {
        Remove-Item -LiteralPath $work -Force -Recurse
    }
}
