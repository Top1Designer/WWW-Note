$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$portable = Get-ChildItem -Path (Join-Path $root '.tools\node-*-win-x64\node.exe') -ErrorAction SilentlyContinue | Select-Object -First 1
if ($portable) { $env:Path = $portable.DirectoryName + ';' + $env:Path }
if (!(Get-Command node -ErrorAction SilentlyContinue)) { throw 'Install Node.js 24 LTS or place the portable Windows version in .tools' }
$env:ELECTRON_RUN_AS_NODE = $null
Set-Location $root
if ($args.Count -eq 0) { & npm.cmd start } else { & npm.cmd @args }
exit $LASTEXITCODE
