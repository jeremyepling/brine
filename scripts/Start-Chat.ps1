#Requires -Version 7
[CmdletBinding(DefaultParameterSetName='Foreground')]
param(
    [Parameter(ParameterSetName='Background')][switch]$Background,
    [Parameter(ParameterSetName='Stop')][switch]$Stop
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$stateDir = Join-Path $root 'local/chat-loop'
if ($Stop) {
    if (Test-Path -LiteralPath $stateDir) {
        [IO.File]::WriteAllText((Join-Path $stateDir 'stop.request'), '')
        Write-Output 'Requested a graceful stop of the Brine listener.'
    }
    return
}
$node = @("$env:ProgramFiles/nodejs/node.exe", (Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue).Source) |
    Where-Object { $_ -and (Test-Path -LiteralPath $_) -and [version]((& $_ --version).TrimStart('v')) -ge [version]'22.16.0' } |
    Select-Object -First 1
if (!$node) { throw 'The Brine listener needs Node.js 22.16 or newer.' }
$listener = Join-Path $PSScriptRoot 'chat-loop.mjs'
if (!$Background) {
    & $node --experimental-strip-types $listener
    exit $LASTEXITCODE
}
$null = [IO.Directory]::CreateDirectory($stateDir)
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss-ffff'
$stdout = Join-Path $stateDir "listener-$stamp.log"
$stderr = Join-Path $stateDir "listener-$stamp.err"
# A detached lab listener must keep its own hidden console and logs when the
# launching terminal closes. Never attach it to the caller with -NoNewWindow.
$backgroundOptions = @{
    FilePath = $node
    ArgumentList = '--experimental-strip-types "' + $listener + '"'
    WorkingDirectory = $root
    WindowStyle = 'Hidden'
    PassThru = $true
    RedirectStandardOutput = $stdout
    RedirectStandardError = $stderr
}
$process = Start-Process @backgroundOptions
for ($i=0; $i -lt 35; $i++) {
    if ($process.HasExited) {
        $detail = Get-Content -LiteralPath $stderr -Raw
        if ($detail -match 'Another brine listener is active') {
            Write-Output 'The Brine listener is already running for this installation.'
            return
        }
        throw ("Brine listener exited. " + $detail)
    }
    if ((Test-Path -LiteralPath $stdout) -and (Select-String -LiteralPath $stdout -Pattern '^Brine ready' -Quiet)) {
        Write-Output "Brine ready in Minecraft. Listener PID $($process.Id)."
        return
    }
    Start-Sleep -Milliseconds 200
}
Write-Output "Listener PID $($process.Id) is waiting for WorldStudioLab. Log $stdout"
