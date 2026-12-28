# Starts the API and the dashboard, waits until both answer, and opens the browser.
#   .\tools\start_demo.ps1           with the Supabase project in .env
#   .\tools\start_demo.ps1 -Local    with the local stand-in, no internet needed (not Supabase)
# Press Ctrl+C or close this window to stop everything it started.
param([switch]$Local, [switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
Set-Location $root
$python = Join-Path $root '.venv\Scripts\python.exe'
$env:PYTHONUTF8 = '1'
$env:MAIL_GUARD = 'on'  # only here: Mail Guard never runs on a host
$env:SENTINEL_ENV_FILE = if ($Local) { '.env.local-demo' } else { '.env' }
$env:SENTINEL_DIST = if ($Local) { '.next-local' } else { '.next' }
$started = @()

function Test-Port($port) { [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) }
function Wait-Url($url, $name, $seconds, $process) {
  $end = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $end) {
    if ($process.HasExited) { throw "$name stopped. See its messages above." }
    try { Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 5 | Out-Null; Write-Host "$name is ready."; return } catch {
      if ($_.Exception.Response) { if ([int]$_.Exception.Response.StatusCode -lt 500) { Write-Host "$name is ready."; return } }
    }
    Start-Sleep -Milliseconds 700
  }
  throw "$name did not start within $seconds seconds."
}

try {
  if (-not $Local -and -not (Test-Path '.env')) { throw 'There is no .env file. Copy .env.example to .env, fill it in and run tools\setup_db.py, or use -Local.' }
  $ports = @(8000, 3000); if ($Local) { $ports += 54321 }
  foreach ($port in $ports) { if (Test-Port $port) { throw "Port $port is already in use. Close the program that uses it first." } }

  if ($Local) {
    $p = Start-Process $python 'tools\local_supabase.py' -NoNewWindow -PassThru; $started += $p
    Wait-Url 'http://127.0.0.1:54321/auth/v1/user' 'Local stand-in' 60 $p
  }
  $p = Start-Process $python '-m uvicorn api.app:app --port 8000 --log-level warning --no-server-header --no-proxy-headers' -NoNewWindow -PassThru; $started += $p
  Wait-Url 'http://127.0.0.1:8000/health' 'Scoring service' 90 $p

  Set-Location (Join-Path $root 'web')
  $lock = 'node_modules\.package-lock.json'  # npm writes it last, so an older one means the packages are out of date
  if (-not (Test-Path $lock) -or (Get-Item $lock).LastWriteTime -lt (Get-Item package-lock.json).LastWriteTime) {
    cmd /c 'npm ci' ; if ($LASTEXITCODE) { throw 'npm ci failed.' }
  }
  # The Supabase address is written into the build, so build again when settings or code are newer.
  # The new build is made beside the old one, so a failed build never takes away a working dashboard.
  $dist = $env:SENTINEL_DIST
  $files = @(Get-ChildItem app, components, lib -Recurse -File) + @(Get-Item middleware.ts, next.config.mjs, tailwind.config.ts, package.json, ..\models\report.json, ..\ml\reports\service.json)
  if (-not $Local) { $files += Get-Item (Join-Path $root '.env') }  # the local address never changes
  $newest = ($files | Sort-Object LastWriteTime -Descending | Select-Object -First 1).LastWriteTime
  $built = Join-Path $dist 'BUILD_ID'
  if (-not (Test-Path $built) -or (Get-Item $built).LastWriteTime -lt $newest) {
    Write-Host 'Building the dashboard. This takes a minute or two.'
    $env:SENTINEL_DIST = "$dist-new"
    cmd /c 'npm run build'
    $failed = $LASTEXITCODE -ne 0
    $env:SENTINEL_DIST = $dist
    if (-not $failed) {
      if (Test-Path $dist) { Remove-Item $dist -Recurse -Force }
      Rename-Item "$dist-new" $dist
    } elseif (Test-Path $built) {
      Write-Warning 'The new build failed (see above). The last working dashboard is used instead.'
    } else { throw 'The dashboard build failed.' }
  }
  $p = Start-Process cmd '/c npm run start' -NoNewWindow -PassThru; $started += $p
  Wait-Url 'http://localhost:3000/login' 'Dashboard' 60 $p
  Set-Location $root
  if ($Local) { Write-Host 'This is the local stand-in, not Supabase. The sign-in details are at the top of tools\local_supabase.py.' }
  Write-Host "Open http://localhost:3000. To send live test messages, open another window here and run:"
  Write-Host "  `$env:SENTINEL_ENV_FILE='$($env:SENTINEL_ENV_FILE)'; .venv\Scripts\python tools\live_stream.py"
  if (-not $NoBrowser) { Start-Process 'http://localhost:3000' }
  Wait-Process -Id ($started | ForEach-Object Id)
} finally {
  $ErrorActionPreference = 'Continue'  # one failed stop must not leave the others running
  # Stop only what this script started, with the children of each process.
  foreach ($p in $started) { if (-not $p.HasExited) { taskkill /PID $p.Id /T /F 2>$null | Out-Null } }
  Set-Location $root
  if ($Local) {
    # The local database runs on its own, so it is closed properly here.
    & '.venv\Lib\site-packages\pgserver\pginstall\bin\pg_ctl.exe' stop -D '.local\pg' -m fast 2>$null | Out-Null
  }
}
