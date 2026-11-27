# Run in a disposable Windows user profile. All data created here is synthetic.
param([Parameter(Mandatory=$true)][string]$Setup)
$ErrorActionPreference = 'Stop'
$profileDir = Join-Path $env:LOCALAPPDATA 'Mantis 2.0'
$app = Join-Path $env:LOCALAPPDATA 'Programs\Mantis 2.0'
if ((Test-Path $profileDir) -or (Test-Path $app)) { throw 'Serve un profilo di test pulito.' }
$exe = Join-Path $app 'Mantis.exe'
$node = Join-Path $app 'node.exe'
$log = Join-Path $profileDir 'log\avvio.log'
$script:qaStep = 'inizio'
$script:qaDeadline = [datetime]::UtcNow.AddMinutes(12)
function Set-QAStep([string]$Step) {
    $script:qaStep = $Step
    Write-Output "QA_STEP $Step"
}
function Assert-QADeadline {
    if ([datetime]::UtcNow -gt $script:qaDeadline) {
        throw "Collaudo oltre 12 minuti fermo alla fase: $script:qaStep"
    }
}
Set-QAStep 'profilo test pronto'
$desktopShortcut = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Mantis 2.0.lnk'
$startMenuShortcut = Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs\Mantis 2.0.lnk'
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class MantisWindow {
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern IntPtr SendMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);
}
'@

function Install([string]$TasksArgument) {
    Assert-QADeadline
    Set-QAStep "installazione $TasksArgument"
    $result = Start-Process $Setup -ArgumentList '/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/CURRENTUSER',$TasksArgument -Wait -PassThru
    if ($result.ExitCode -ne 0) { throw "Setup: $($result.ExitCode)" }
}
function Uninstall {
    $uninstall = Start-Process (Join-Path $app 'unins000.exe') -ArgumentList '/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART' -Wait -PassThru
    if ($uninstall.ExitCode -ne 0) { throw "Disinstallazione: $($uninstall.ExitCode)" }
}
function Assert-ShortcutState([bool]$ExpectDesktop, [bool]$ExpectStartMenu) {
    $hasDesktop = Test-Path $desktopShortcut
    $hasStartMenu = Test-Path $startMenuShortcut
    if ($hasDesktop -ne $ExpectDesktop -or $hasStartMenu -ne $ExpectStartMenu) {
        throw "Scorciatoie inattese. Desktop=$hasDesktop StartMenu=$hasStartMenu"
    }
}
function Get-ServerProcessId([int]$ParentId) {
    $process = Get-CimInstance Win32_Process -Filter "ParentProcessId = $ParentId" |
        Where-Object { $_.Name -ieq 'node.exe' -and $_.ExecutablePath -eq $node } |
        Select-Object -First 1
    if ($process) { return [int]$process.ProcessId }
    return $null
}
function Start-Mantis {
    Assert-QADeadline
    Set-QAStep 'avvio Mantis'
    if (Test-Path $log) { Remove-Item -LiteralPath $log }
    $script:launcher = Start-Process $exe -PassThru
    $script:serverProcessId = $null
    $end = [datetime]::UtcNow.AddMinutes(2)
    while ([datetime]::UtcNow -lt $end) {
        Assert-QADeadline
        if (!$script:serverProcessId -and !$launcher.HasExited) {
            $script:serverProcessId = Get-ServerProcessId $launcher.Id
        }
        if (Test-Path $log) {
            $line = Get-Content -Encoding UTF8 $log | Select-String '^MANTIS_READY (http://127\.0\.0\.1:\d+)$' | Select-Object -Last 1
            if ($line) {
                if (!$script:serverProcessId) { throw 'node.exe non rilevato come figlio del launcher.' }
                return $line.Matches[0].Groups[1].Value
            }
            if (Select-String '^MANTIS_ERROR' $log -Quiet) { break }
        }
        if ($launcher.HasExited) { break }
        Start-Sleep -Milliseconds 300
    }
    if (Test-Path $log) { Get-Content $log -Tail 12 | Out-Host }
    throw 'Avvio del gestionale fallito.'
}
function Assert-EndpointUnavailable([string]$Url) {
    Test-Node @('-e', "const url=process.argv[1];const timeout=setTimeout(()=>process.exit(2),2000);fetch(url).then(()=>process.exit(1)).catch(()=>process.exit(0)).finally(()=>clearTimeout(timeout));", $Url)
}
function Stop-Mantis([string]$Url, [switch]$AllowHandleFallback) {
    Assert-QADeadline
    Set-QAStep 'chiusura Mantis'
    $end = [datetime]::UtcNow.AddSeconds(10)
    $handle = [IntPtr]::Zero
    while ([datetime]::UtcNow -lt $end) {
        Assert-QADeadline
        $launcher.Refresh()
        $handle = $launcher.MainWindowHandle
        if ($handle -ne [IntPtr]::Zero) { break }
        Start-Sleep -Milliseconds 100
    }
    $usedWindowHandle = $handle -ne [IntPtr]::Zero
    if ($handle -ne [IntPtr]::Zero) {
        [MantisWindow]::SendMessage($handle, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero)
    } else {
        if (!$AllowHandleFallback) { throw 'MainWindowHandle non disponibile per la chiusura WM_CLOSE.' }
        Start-Process $exe -ArgumentList '--exit' -Wait
    }
    if (!$launcher.WaitForExit(30000)) {
        Get-Content -Encoding UTF8 $log -Tail 15 | Out-Host
        throw 'Il launcher non si è chiuso.'
    }
    if ($serverProcessId) {
        $nodeEnd = [datetime]::UtcNow.AddSeconds(30)
        while ([datetime]::UtcNow -lt $nodeEnd) {
            Assert-QADeadline
            if (!(Get-Process -Id $serverProcessId -ErrorAction SilentlyContinue)) { break }
            Start-Sleep -Milliseconds 200
        }
        if (Get-Process -Id $serverProcessId -ErrorAction SilentlyContinue) {
            throw 'node.exe non si è chiuso.'
        }
    }
    Assert-EndpointUnavailable $Url
    [pscustomobject]@{ UsedWindowHandle = $usedWindowHandle }
}
function Test-Node([string[]]$Arguments) {
    & $node @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Verifica Node fallita: $($Arguments[0])" }
}

Install '/TASKS=desktopicon,startmenuicon'
Assert-ShortcutState $true $true
$occupied = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 3000)
$occupied.Start()
try {
    Set-QAStep 'scenario archivio vuoto'
    $url = Start-Mantis
    if ($url -eq 'http://127.0.0.1:3000') { throw 'Gestione porta occupata fallita.' }
    $second = Start-Process $exe -PassThru
    if (!$second.WaitForExit(10000) -or $launcher.HasExited) { throw 'Seconda istanza non gestita.' }
    Test-Node @('-e', "const db=new(require('node:sqlite').DatabaseSync)(process.argv[1]);if(db.prepare('SELECT count(*) AS n FROM Player').get().n||db.prepare('SELECT count(*) AS n FROM Tournament').get().n)process.exit(1)", (Join-Path $profileDir 'data\mantis.db'))
    $shutdown = Stop-Mantis $url
    if (!$shutdown.UsedWindowHandle) { throw 'La chiusura principale non ha verificato WM_CLOSE tramite MainWindowHandle.' }
    Test-Node @((Join-Path $PSScriptRoot 'test-database.mjs'), $app)
    $testPort = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
    $testPort.Start()
    $port = $testPort.LocalEndpoint.Port
    $testPort.Stop()
    Set-QAStep 'scenario configurazione classifica'
    @{ RATING_SERVICE_URL="http://127.0.0.1:$port"; RATING_TOKEN='fixture' } | ConvertTo-Json | Set-Content -Encoding UTF8 (Join-Path $profileDir 'classifica.json')
    $url = Start-Mantis
    Test-Node @((Join-Path $PSScriptRoot 'test-tournament.mjs'), $url, 'create', "$port")
    $shutdown = Stop-Mantis $url
    if (!$shutdown.UsedWindowHandle) { throw 'La chiusura torneo non ha verificato WM_CLOSE tramite MainWindowHandle.' }
    Set-QAStep 'scenario persistenza reinstallazione'
    Install '/TASKS=desktopicon,startmenuicon'
    Assert-ShortcutState $true $true
    $url = Start-Mantis
    Test-Node @((Join-Path $PSScriptRoot 'test-tournament.mjs'), $url, 'persist')
    $shutdown = Stop-Mantis $url
    if (!$shutdown.UsedWindowHandle) { throw 'La chiusura persistenza non ha verificato WM_CLOSE tramite MainWindowHandle.' }
    Uninstall
    if (!(Test-Path (Join-Path $profileDir 'data\mantis.db'))) { throw 'Dati persi dopo la disinstallazione.' }
    Set-QAStep 'scenario solo desktop'
    Install '/TASKS=desktopicon'
    Assert-ShortcutState $true $false
    Uninstall
    if (!(Test-Path (Join-Path $profileDir 'data\mantis.db'))) { throw 'Dati persi dopo la verifica desktop-only.' }
    Set-QAStep 'scenario solo menu Start'
    Install '/TASKS=startmenuicon'
    Assert-ShortcutState $false $true
    Uninstall
    if (!(Test-Path (Join-Path $profileDir 'data\mantis.db'))) { throw 'Dati persi dopo la verifica startmenu-only.' }
    Write-Output 'OK installazione, archivio vuoto, porta occupata, istanza singola, aggiornamento, scorciatoie e disinstallazione'
} finally {
    $occupied.Stop()
    if ($launcher -and !$launcher.HasExited) { Stop-Mantis 'http://127.0.0.1:9' -AllowHandleFallback | Out-Null }
}
