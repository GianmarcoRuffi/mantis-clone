param(
    [Parameter(Mandatory=$true)][string]$Node,
    [Parameter(Mandatory=$true)][string]$App,
    [Parameter(Mandatory=$true)][string]$Profile
)
$ErrorActionPreference = 'Stop'
$runner = Join-Path $PSScriptRoot 'test-webview2.mjs'
if (!(Test-Path -LiteralPath $Node) -or !(Test-Path -LiteralPath $App) -or !(Test-Path -LiteralPath $runner)) {
    throw 'Runtime Node, launcher o runner WebView2 mancante.'
}
& $Node $runner $App $Profile
if ($LASTEXITCODE -ne 0) { throw "Test funzionale WebView2 fallito con codice $LASTEXITCODE." }
