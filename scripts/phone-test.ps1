<#
.SYNOPSIS
  Prepares this laptop for a phone test (docs/phone-testing.md).

.DESCRIPTION
  1. Starts the local Postgres in Docker (docker-compose.yml), checks it answers, and
     creates a database of its own there, ride_phone.
  2. Points every command at that local database, never at the Supabase database
     in .env: DATABASE_URL is set in this window only.
  3. Applies the migrations and seeds the demo accounts, stores, event and trips
     around the testers' area (-Center).
  4. Finds this laptop's Wi-Fi address, the one the phones must reach.
  5. Prints the exact command for each window: the API, the portal and both apps.

  It creates nothing billable and needs no credential. Sign-in codes come back in
  the app (development only), and Maps answers from the development stand-in.

.PARAMETER Center
  "lat,lng" of where the testers are, e.g. "-25.5310,28.0950". Long-press the spot
  in Google Maps on a phone to copy it. Stores, the event and the TEST places are
  put around it, so the testers' phones are near them.

.PARAMETER ResetSignInCodes
  Deletes the sign-in codes in ride_phone, and the per-address sign-in counters, and
  stops. The API allows a number only a few codes a day, and an address ten sign-in
  requests a minute, so a long session of testing can run out; this clears both counts.
  Local database only, and nothing else in it changes.

.EXAMPLE
  .\scripts\phone-test.ps1 -Center "-25.5310,28.0950"

.EXAMPLE
  .\scripts\phone-test.ps1 -Center "-25.5310,28.0950" -ResetSignInCodes
#>
param(
  [Parameter(Mandatory = $true)][string]$Center,
  [switch]$SkipSeed,
  [switch]$ResetSignInCodes
)

# "Continue", not "Stop": Windows PowerShell 5.1 turns any stderr line from a native
# command (a Docker or npm warning) into a fatal error under "Stop". Every native
# command below is checked by its exit code instead.
$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

if ($Center -notmatch '^\s*-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?\s*$') {
  throw "Give -Center as 'lat,lng', for example '-25.5310,28.0950'."
}

# ── 1. The local database ──────────────────────────────────────────
docker info *> $null
if ($LASTEXITCODE -ne 0) { throw "Docker is not running. Start Docker Desktop, wait for it, and run this again." }
docker compose up -d postgres | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Could not start the local database. Is port 5432 taken by another project's container? (docker ps)" }
# Other projects on this machine also map 5432. Seed only when 5432 is this project's
# container, so demo data can never land in another project's database.
$holders = @(docker ps --filter "publish=5432" --format "{{.Names}}")
if ($holders.Count -ne 1 -or $holders[0] -ne "community-ride-db") {
  throw "Port 5432 is held by '$($holders -join ', ')', not community-ride-db. Stop that container (docker stop <name>) and run this again."
}
$ready = $false
for ($i = 0; $i -lt 30; $i++) {
  docker exec community-ride-db pg_isready -U ride -d community_ride *> $null
  if ($LASTEXITCODE -eq 0) { $ready = $true; break }
  Start-Sleep -Seconds 2
}
if (-not $ready) { throw "The local database did not start (container community-ride-db)." }

# Its own database, ride_phone, beside community_ride: the older local database there
# predates the migrations, and nothing here should change or delete it.
$exists = docker exec community-ride-db psql -U ride -d postgres -tAc "select 1 from pg_database where datname = 'ride_phone'"
if ("$exists".Trim() -ne "1") {
  docker exec community-ride-db psql -U ride -d postgres -qc "create database ride_phone" | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Could not create the ride_phone database." }
}

if ($ResetSignInCodes) {
  # Through stdin: Windows PowerShell 5.1 strips the inner double quotes from a native
  # command's argument, so -c 'delete from ride."OtpCode"' reached psql as ride.OtpCode.
  # The portal's codes (9r) and the address counter (9h) only if this database has them yet.
  'delete from ride."OtpCode"; do $$ begin if to_regclass(''ride."PortalOtpCode"'') is not null then delete from ride."PortalOtpCode"; end if; if to_regclass(''ride."RateCounter"'') is not null then delete from ride."RateCounter" where scope = ''auth.address''; end if; end $$;' |
    docker exec -i community-ride-db psql -U ride -d ride_phone -q | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Could not clear the sign-in codes in ride_phone." }
  Write-Host "Sign-in codes cleared in ride_phone (local only). Every demo number can sign in again." -ForegroundColor Green
  return
}

# ── 2. This window, and only this window, points at it ─────────────
$localDb = "postgresql://ride:ride_secret@127.0.0.1:5432/ride_phone"
$env:DATABASE_URL = $localDb
$env:DIRECT_URL = $localDb
$env:DEV_CENTER = $Center.Replace(" ", "")
Write-Host "Database: ride_phone in the local Docker container (127.0.0.1:5432), not .env's."

# ── 3. Migrations and the demo data ────────────────────────────────
npm run db:generate -w @ride/db | Out-Null
Push-Location packages/db
try {
  npx prisma migrate deploy
  if ($LASTEXITCODE -ne 0) { throw "Migrations failed." }
  if (-not $SkipSeed) {
    npx tsx prisma/seed.ts
    if ($LASTEXITCODE -ne 0) { throw "The seed failed." }
  }
} finally {
  Pop-Location
}

# ── 4. The address the phones reach ────────────────────────────────
$wifi = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object { $_.InterfaceAlias -match 'Wi-?Fi|Wireless|WLAN' -and $_.IPAddress -notmatch '^169\.254\.' } |
  Select-Object -First 1
if (-not $wifi) {
  Write-Warning "No Wi-Fi address found. Connect this laptop to the same Wi-Fi or hotspot as the phones, then run this again with -SkipSeed."
  $ip = "<this laptop's Wi-Fi address>"
} else {
  $ip = $wifi.IPAddress
}

# ── 5. What to run in each window ──────────────────────────────────
$common = "`$env:DATABASE_URL = '$localDb'; `$env:DIRECT_URL = '$localDb'; `$env:MAPS_DEV_STANDIN = 'true'; `$env:DEV_CENTER = '$($env:DEV_CENTER)'; `$env:CORS_ALLOWED_ORIGINS = 'http://localhost:8081,http://localhost:8082'"
Write-Host ""
Write-Host "Ready. Phones and this laptop must be on the same Wi-Fi or hotspot. Laptop Wi-Fi address: $ip" -ForegroundColor Green
Write-Host ""
Write-Host "Window 1, the API (keep it open; sign-in codes also print here):" -ForegroundColor Cyan
Write-Host "  $common; npm run dev -w @ride/api"
Write-Host ""
Write-Host "Window 2, the merchant and admin portal (open http://localhost:3001 on this laptop):" -ForegroundColor Cyan
Write-Host "  $common; npm run dev -w @ride/merchant-portal"
Write-Host ""
Write-Host "Window 3, the customer app (scan the QR code with Expo Go):" -ForegroundColor Cyan
Write-Host "  cd apps/customer-app; `$env:EXPO_PUBLIC_API_URL = 'http://${ip}:3000'; npx expo start --lan --port 8081"
Write-Host ""
Write-Host "Window 4, the driver and rider app (scan its QR code with Expo Go):" -ForegroundColor Cyan
Write-Host "  cd apps/driver-app; `$env:EXPO_PUBLIC_API_URL = 'http://${ip}:3000'; npx expo start --lan --port 8082"
Write-Host ""
Write-Host "No phone? Run the apps in this laptop's browser instead of windows 3 and 4 (no map; see docs/demo-guide.md):" -ForegroundColor Cyan
Write-Host "  cd apps/customer-app; `$env:EXPO_PUBLIC_API_URL = 'http://localhost:3000'; npx expo start --web --port 8081"
Write-Host "  cd apps/driver-app; `$env:EXPO_PUBLIC_API_URL = 'http://localhost:3000'; npx expo start --web --port 8082"
Write-Host ""
Write-Host "Before the testers arrive, check the server end to end (in a fifth window, once the API is up):" -ForegroundColor Cyan
Write-Host "  node scripts/rehearse-phone-flows.mjs http://127.0.0.1:3000"
Write-Host ""
Write-Host "If a phone cannot reach http://${ip}:3000/api/health in its browser, allow Node through the Windows firewall"
Write-Host "on private networks, in an administrator PowerShell, once:"
Write-Host "  New-NetFirewallRule -DisplayName 'Community Ride phone test' -Direction Inbound -Protocol TCP -LocalPort 3000,3001,8081,8082 -Profile Private -Action Allow"
