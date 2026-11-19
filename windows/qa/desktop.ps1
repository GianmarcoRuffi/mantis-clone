$ErrorActionPreference = 'Stop'
Start-Transcript -Path (Join-Path $PSScriptRoot 'results.txt') -Force
try {
    $os = Get-CimInstance Win32_OperatingSystem
    Write-Output ($os.Caption + ' ' + $os.Version + ' ' + $os.OSArchitecture)
    $user = [Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()
    if ($user.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Account amministrativo' }
    if (Get-Command node,npm,python -ErrorAction SilentlyContinue | Where-Object Source -NotLike '*WindowsApps*') { throw 'Runtime preinstallato' }
    $media = Get-CimInstance Win32_LogicalDisk | Where-Object VolumeName -eq 'MANTISKIT'
    $root = $media.DeviceID + '\'
    $env:MANTIS_TEST_BROWSER = Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'
    $modernBrowser = Join-Path $root 'chrome-headless-shell-win64\chrome-headless-shell.exe'
    if (Test-Path $modernBrowser) { $env:MANTIS_TEST_BROWSER = $modernBrowser }
    if (!(Test-Path $env:MANTIS_TEST_BROWSER)) { throw 'Browser assente dalla macchina di prova' }
    $browser = Get-Item $env:MANTIS_TEST_BROWSER
    Write-Output ('Browser desktop: ' + $browser.Name + ' ' + $browser.VersionInfo.ProductVersion)
    & (Join-Path $root 'windows\test-install.ps1') -Setup (Join-Path $root 'setup.exe')
    'PASS' | Set-Content (Join-Path $PSScriptRoot 'state.txt')
} catch {
    Write-Output ($_ | Out-String)
    'FAIL' | Set-Content (Join-Path $PSScriptRoot 'state.txt')
} finally {
    Stop-Transcript
    shutdown /s /t 3
}
