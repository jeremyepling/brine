#Requires -Version 7
# Per-user optional English recognition. No profile files, microphone or account required.
param([ValidateSet('Cpu','Balanced')][string]$Backend='Cpu', [string]$Cache = (Join-Path (Split-Path $PSScriptRoot) 'local/asr-eval'))
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
if (!$IsWindows -or [Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne 'X64') {
    throw 'This optional speech pack requires Windows x64.'
}
$root = Join-Path $env:LOCALAPPDATA 'brine\speech'
$null = New-Item -ItemType Directory -Path $Cache,$root -Force
function Get-SpeechAsset($Name,$Url,$Hash) {
    $file = Join-Path $Cache $Name
    if (!(Test-Path -LiteralPath $file)) { curl.exe -fsSL --retry 2 --max-time 300 $Url -o $file }
    if ((Get-FileHash -LiteralPath $file).Hash -ne $Hash) { throw "Unexpected digest for $file" }
    return $file
}
function Install-SpeechEngine([bool]$Cuda) {
    $target = Join-Path $root 'whisper-b5907-small-en'
    if ($Cuda) {
        $target += '-cuda'
        $engine = Get-SpeechAsset cuda-b5907.zip 'https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-win-cuda-12.4.0-x64.zip' 34f872ce724ca1ff0a4afca481853e5ee74250f8cb22153e499f953562846039
    } else {
        $engine = Get-SpeechAsset engine.zip 'https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip' ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b
    }
    $model = Get-SpeechAsset small.en.bin 'https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-small.en-q5_1.bin' bfdff4894dcb76bbf647d56263ea2a96645423f1669176f4844a1bf8e478ad30
    $stage = Join-Path $root ([guid]::NewGuid().ToString('N'))
    $null = New-Item -ItemType Directory -Path $stage
    try {
        $zip = [IO.Compression.ZipFile]::OpenRead($engine)
        try {
            foreach ($entry in $zip.Entries) {
                if ($entry.FullName -match '^Release/(whisper-cli\.exe|whisper\.dll|(?:ggml|cublas|cudart)[-_a-zA-Z0-9]*\.dll)$') {
                    [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,(Join-Path $stage $entry.Name))
                }
            }
        } finally { $zip.Dispose() }
        Copy-Item -LiteralPath $model -Destination $stage
        & "$stage\whisper-cli.exe" --version
        if (Test-Path -LiteralPath $target) {
            foreach ($file in Get-ChildItem -File -LiteralPath $stage) {
                if ((Get-FileHash -LiteralPath (Join-Path $target $file.Name)).Hash -ne (Get-FileHash -LiteralPath $file.FullName).Hash) {
                    throw "Speech installation differs. Move $target aside and retry."
                }
            }
        } else {
            # Windows can hold the just-verified executable while its image unloads.
            for ($attempt = 0; ; $attempt++) {
                try { [IO.Directory]::Move($stage,$target); break }
                catch [UnauthorizedAccessException], [IO.IOException] {
                    if ($attempt -ge 8) { throw }
                    Start-Sleep -Milliseconds 500
                }
            }
        }
        Write-Output "Local Whisper ready at $target"
    } finally {
        if ((Test-Path -LiteralPath $stage) -and (Resolve-Path -LiteralPath $stage).Path -eq $stage -and
            (Split-Path $stage) -eq $root -and (Split-Path $stage -Leaf) -match '^[a-f0-9]{32}$') {
            Remove-Item -LiteralPath $stage -Recurse -Force
        }
    }
}
Install-SpeechEngine $false
if ($Backend -eq 'Balanced') { Install-SpeechEngine $true }
[IO.File]::WriteAllText((Join-Path $root 'backend.txt'),$Backend)
Write-Output "Speech preference: $Backend"
