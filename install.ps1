# Install and start the D&D / Baldur's Gate 3 damage simulator on Windows.
# Run from PowerShell inside a clone of the repo:  .\install.ps1
# Or download just this file and run it anywhere: it clones the repo into your home folder first.
# Installs git, uv and Node (LTS, 22 or newer) with winget if they are missing.
$ErrorActionPreference = 'Stop'
$repo = 'https://github.com/AClaybrook/DAndDSimulator.git'

function Ensure-Tool($command, $wingetId) {
    if (Get-Command $command -ErrorAction SilentlyContinue) { return }
    Write-Host "Installing $wingetId with winget..."
    winget install --id $wingetId -e --accept-package-agreements --accept-source-agreements
    if ($LASTEXITCODE -ne 0) { throw "Could not install $wingetId" }
    throw "$wingetId is installed. Open a new PowerShell window so it is on PATH, then run this script again."
}

Ensure-Tool 'git' 'Git.Git'
Ensure-Tool 'uv' 'astral-sh.uv'
Ensure-Tool 'node' 'OpenJS.NodeJS.LTS'

# Use the repo this script sits in, or clone (or update) it in your home folder
if (Test-Path (Join-Path $PSScriptRoot '.git')) {
    $root = $PSScriptRoot
} else {
    $root = Join-Path $HOME 'DAndDSimulator'
    if (Test-Path $root) {
        git -C $root pull --ff-only
    } else {
        git clone $repo $root
    }
    if ($LASTEXITCODE -ne 0) { throw 'git could not get the repository' }
}

# Python environment (uv creates .venv and installs the locked dependencies)
Set-Location $root
uv sync
if ($LASTEXITCODE -ne 0) { throw 'uv sync failed' }

# Web app
Set-Location (Join-Path $root 'frontend')
npm install
if ($LASTEXITCODE -ne 0) { throw 'npm install failed' }
npm run build
if ($LASTEXITCODE -ne 0) { throw 'npm run build failed' }

# Start the server; open the browser once it is up
Set-Location $root
Start-Process 'http://localhost:8000'
uv run python -m api
