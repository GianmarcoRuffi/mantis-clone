# Run in a disposable Windows administrator profile. All data created here is synthetic.
param(
    [Parameter(Mandatory=$true)][string]$Setup,
    [string]$InstallDir
)
$ErrorActionPreference = 'Stop'
$profileDir = Join-Path $env:LOCALAPPDATA 'Mantis 2.0'
if ([string]::IsNullOrWhiteSpace($InstallDir)) {
    $app = Join-Path $env:ProgramFiles 'Mantis 2.0'
} else {
    $InstallDir = [IO.Path]::GetFullPath($InstallDir)
    $app = $InstallDir
}
if ((Test-Path $profileDir) -or (Test-Path $app)) { throw 'Serve un profilo di test pulito.' }
New-Item -ItemType Directory -Path $profileDir | Out-Null
$sentinel = Join-Path $profileDir 'installer-preserved.txt'
Set-Content -LiteralPath $sentinel -Value 'preserve'
$exe = Join-Path $app 'Mantis.exe'
$node = Join-Path $app 'node.exe'
$webView2Test = Join-Path $PSScriptRoot 'test-webview2.ps1'
$log = Join-Path $profileDir 'log\avvio.log'
$script:qaStep = 'inizio'
$script:qaDeadline = [datetime]::UtcNow.AddMinutes(12)
function Set-QAStep([string]$Step) {
    $script:qaStep = $Step
    Write-Host "QA_STEP $Step"
}
function Assert-QADeadline {
    if ([datetime]::UtcNow -gt $script:qaDeadline) {
        throw "Collaudo oltre 12 minuti fermo alla fase: $script:qaStep"
    }
}
Set-QAStep 'profilo test pronto'
$desktopShortcut = Join-Path ([Environment]::GetFolderPath('CommonDesktopDirectory')) 'Mantis 2.0.lnk'
$startMenuShortcut = Join-Path ([Environment]::GetFolderPath('CommonStartMenu')) 'Programs\Mantis 2.0.lnk'
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class MantisWindow {
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern IntPtr SendMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);
}
'@

function Install {
    Assert-QADeadline
    Set-QAStep 'installazione all-users'
    $arguments = @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/TASKS=desktopicon,startmenuicon')
    if ($InstallDir) { $arguments += ('/DIR="' + $InstallDir + '"') }
    $result = Start-Process -FilePath $Setup -ArgumentList $arguments -Verb RunAs -Wait -PassThru
    if ($result.ExitCode -ne 0) { throw "Setup: $($result.ExitCode)" }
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

Install
if (!(Test-Path $exe)) { throw "Launcher assente dalla directory di installazione: $app" }
Assert-ShortcutState $true $true
try {
    Set-QAStep 'avvio archivio vuoto'
    $url = Start-Mantis
    $database = Join-Path $profileDir 'data\mantis.db'
    if (!(Test-Path $database)) { throw 'Database locale non creato.' }
    Test-Node @('-e', "const db=new(require('node:sqlite').DatabaseSync)(process.argv[1]);if(db.prepare('SELECT count(*) AS n FROM Player').get().n||db.prepare('SELECT count(*) AS n FROM Tournament').get().n)process.exit(1)", $database)
    $shutdown = Stop-Mantis $url
    if (!$shutdown.UsedWindowHandle) { throw 'La chiusura non ha verificato WM_CLOSE tramite MainWindowHandle.' }
    if (!(Test-Path $sentinel)) { throw "I dati per utente sono stati rimossi durante l'installazione." }
    if ((Get-Content -LiteralPath $sentinel) -ne 'preserve') { throw 'I dati per utente sono stati modificati durante l’installazione.' }
    Write-Output "OK installazione all-users, database, scorciatoie comuni e chiusura pulita: $app"
    Set-QAStep 'regressione frontend WebView2'
    & $webView2Test -Node $node -App $exe -Profile $profileDir
    if ($LASTEXITCODE -ne 0) { throw 'Test funzionale WebView2 fallito.' }
} finally {
    if ($launcher -and !$launcher.HasExited) { Stop-Mantis 'http://127.0.0.1:9' -AllowHandleFallback | Out-Null }
}
