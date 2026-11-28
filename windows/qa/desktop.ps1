$ErrorActionPreference = 'Stop'
Start-Transcript -Path (Join-Path $PSScriptRoot 'results.txt') -Force
try {
    $os = Get-CimInstance Win32_OperatingSystem
    Write-Output ($os.Caption + ' ' + $os.Version + ' ' + $os.OSArchitecture)
    $user = [Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()
    if (!$user.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Account non amministrativo' }
    if (Get-Command node,npm,python -ErrorAction SilentlyContinue | Where-Object Source -NotLike '*WindowsApps*') { throw 'Runtime preinstallato' }
    $media = Get-CimInstance Win32_LogicalDisk | Where-Object VolumeName -eq 'MANTISKIT'
    $root = $media.DeviceID + '\'
    $installDir = $null
    if ($os.Caption -match 'Windows 11') {
        $installDir = Join-Path $env:SystemDrive 'Mantis QA\Selected Install Path'
    }
    $testInstall = Join-Path $root 'windows\test-install.ps1'
    if ($installDir) {
        & $testInstall -Setup (Join-Path $root 'setup.exe') -InstallDir $installDir
    } else {
        & $testInstall -Setup (Join-Path $root 'setup.exe')
    }
    'PASS' | Set-Content (Join-Path $PSScriptRoot 'state.txt')
} catch {
    Write-Output ($_ | Out-String)
    'FAIL' | Set-Content (Join-Path $PSScriptRoot 'state.txt')
} finally {
    Stop-Transcript
    shutdown /s /t 3
}
