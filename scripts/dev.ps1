$ErrorActionPreference = 'Stop'

$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

Write-Host '[CloudLedger] Checking Node.js...' -ForegroundColor Cyan
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  Write-Error 'Node.js is not installed or not on PATH. Install Node.js >= 22.12.0 (24.x recommended).'
}
$nodeVersionRaw = (node -v).Trim()
Write-Host "[CloudLedger] Detected Node.js $nodeVersionRaw"

if (-not (Test-Path (Join-Path $RepoRoot 'node_modules'))) {
  Write-Error 'node_modules not found. Run "npm install" at the repository root first.'
}

if (-not (Test-Path (Join-Path $RepoRoot '.env'))) {
  Write-Warning '.env file not found at repository root. Copy .env.example to .env before production use (development defaults will be used).'
}

Write-Host '[CloudLedger] Checking local MongoDB (127.0.0.1:27017)...' -ForegroundColor Cyan
$mongoListening = $false
try {
  $tcp = New-Object System.Net.Sockets.TcpClient
  $async = $tcp.BeginConnect('127.0.0.1', 27017, $null, $null)
  $connected = $async.AsyncWaitHandle.WaitOne(1500, $false)
  if ($connected -and $tcp.Connected) {
    $mongoListening = $true
    $tcp.EndConnect($async)
  }
  $tcp.Close()
} catch {
  $mongoListening = $false
}

if ($mongoListening) {
  Write-Host '[CloudLedger] MongoDB is listening on 127.0.0.1:27017.' -ForegroundColor Green
} else {
  $mongoService = Get-Service -Name 'MongoDB*' -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($mongoService) {
    Write-Warning "MongoDB service '$($mongoService.Name)' is '$($mongoService.Status)' and port 27017 is not reachable. Start it or ensure MONGODB_URI in .env points to a running Atlas/local instance."
  } else {
    Write-Warning 'No local MongoDB detected on 127.0.0.1:27017. Ensure MONGODB_URI in .env points to a running MongoDB instance.'
  }
}

Write-Host '[CloudLedger] Starting server (:5000) and client (:5173)...' -ForegroundColor Cyan
npm run dev
