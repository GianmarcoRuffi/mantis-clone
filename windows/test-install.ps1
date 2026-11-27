# Run in a disposable Windows user profile. All data created here is synthetic.
param([Parameter(Mandatory=$true)][string]$Setup)
$ErrorActionPreference = 'Stop'
$profileDir = Join-Path $env:LOCALAPPDATA 'Mantis 2.0'
$app = Join-Path $env:LOCALAPPDATA 'Programs\Mantis 2.0'
if ((Test-Path $profileDir) -or (Test-Path $app)) { throw 'Serve un profilo di test pulito.' }
$exe = Join-Path $app 'Mantis.exe'
$node = Join-Path $app 'node.exe'
$log = Join-Path $profileDir 'log\avvio.log'
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class MantisWindow {
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern IntPtr SendMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);
}
'@

function Install {
    $result = Start-Process $Setup -ArgumentList '/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/CURRENTUSER','/TASKS=desktopicon,startmenuicon' -Wait -PassThru
    if ($result.ExitCode -ne 0) { throw "Setup: $($result.ExitCode)" }
}
function Start-Mantis {
    if (Test-Path $log) { Remove-Item -LiteralPath $log }
    $script:launcher = Start-Process $exe -PassThru
    $end = [datetime]::UtcNow.AddMinutes(2)
    while ([datetime]::UtcNow -lt $end) {
        if (Test-Path $log) {
            $line = Get-Content -Encoding UTF8 $log | Select-String '^MANTIS_READY (http://127\.0\.0\.1:\d+)$' | Select-Object -Last 1
            if ($line) { return $line.Matches[0].Groups[1].Value }
            if (Select-String '^MANTIS_ERROR' $log -Quiet) { break }
        }
        if ($launcher.HasExited) { break }
        Start-Sleep -Milliseconds 300
    }
    if (Test-Path $log) { Get-Content $log -Tail 12 | Out-Host }
    throw 'Avvio del gestionale fallito.'
}
function Stop-Mantis {
    $end = [datetime]::UtcNow.AddSeconds(10)
    $handle = [IntPtr]::Zero
    while ([datetime]::UtcNow -lt $end) {
        $launcher.Refresh()
        $handle = $launcher.MainWindowHandle
        if ($handle -ne [IntPtr]::Zero) { break }
        Start-Sleep -Milliseconds 100
    }
    if ($handle -ne [IntPtr]::Zero) {
        [MantisWindow]::SendMessage($handle, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero)
    } else {
        Start-Process $exe -ArgumentList '--exit' -Wait
    }
    if (!$launcher.WaitForExit(30000)) {
        Get-Content -Encoding UTF8 $log -Tail 15 | Out-Host
        throw 'Il launcher non si è chiuso.'
    }
}
function Test-Node([string[]]$Arguments) {
    & $node @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Verifica Node fallita: $($Arguments[0])" }
}

Install
$desktopShortcut = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Mantis 2.0.lnk'
$startMenuShortcut = Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs\Mantis 2.0.lnk'
if (!(Test-Path $desktopShortcut) -or !(Test-Path $startMenuShortcut)) {
    throw 'Le scorciatoie Desktop/menu Start richieste non sono state create.'
}
$occupied = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 3000)
$occupied.Start()
try {
    $url = Start-Mantis
    if ($url -eq 'http://127.0.0.1:3000') { throw 'Gestione porta occupata fallita.' }
    $second = Start-Process $exe -PassThru
    if (!$second.WaitForExit(10000) -or $launcher.HasExited) { throw 'Seconda istanza non gestita.' }
    Test-Node @('-e', "const db=new(require('node:sqlite').DatabaseSync)(process.argv[1]);if(db.prepare('SELECT count(*) AS n FROM Player').get().n||db.prepare('SELECT count(*) AS n FROM Tournament').get().n)process.exit(1)", (Join-Path $profileDir 'data\mantis.db'))
    Stop-Mantis
    Test-Node @((Join-Path $PSScriptRoot 'test-database.mjs'), $app)
    $testPort = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
    $testPort.Start()
    $port = $testPort.LocalEndpoint.Port
    $testPort.Stop()
    @{ RATING_SERVICE_URL="http://127.0.0.1:$port"; RATING_TOKEN='fixture' } | ConvertTo-Json | Set-Content -Encoding UTF8 (Join-Path $profileDir 'classifica.json')
    $url = Start-Mantis
    Test-Node @((Join-Path $PSScriptRoot 'test-tournament.mjs'), $url, 'create', "$port")
    Stop-Mantis
    Install
    $url = Start-Mantis
    Test-Node @((Join-Path $PSScriptRoot 'test-tournament.mjs'), $url, 'persist')
    Stop-Mantis
    $uninstall = Start-Process (Join-Path $app 'unins000.exe') -ArgumentList '/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART' -Wait -PassThru
    if ($uninstall.ExitCode -ne 0 -or !(Test-Path (Join-Path $profileDir 'data\mantis.db'))) { throw 'Dati persi dopo la disinstallazione.' }
    Write-Output 'OK installazione, archivio vuoto, porta occupata, istanza singola, aggiornamento e disinstallazione'
} finally {
    $occupied.Stop()
    if ($launcher -and !$launcher.HasExited) { Stop-Mantis }
}
