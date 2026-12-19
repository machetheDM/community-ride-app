<#
.SYNOPSIS
  The owner's live test of sign-in codes through BulkSMS (gaps items 23 and 24, ADR 0016).

.DESCRIPTION
  Reads the BulkSMS API token from apps/api/.env.local, a file git ignores, which
  you type the two values into yourself. Nothing here prints, copies or commits them.

  Without -To: checks the token with BulkSMS and shows the credit balance. Free; sends
  nothing.

  With -To: sends ONE sign-in message, the same words and the same code path as a real
  sign-in, to that number. It costs one credit and reaches a real phone: use your own
  number. The code in it is random and stored nowhere; it signs nobody in.

  The first run creates apps/api/.env.local with two empty lines and opens it in
  Notepad, if it does not exist yet. It refuses to read a keys file git would commit.

.PARAMETER To
  Your own South African mobile number, e.g. "082 123 4567" or "+27821234567".

.EXAMPLE
  .\scripts\sms-smoke.ps1

.EXAMPLE
  .\scripts\sms-smoke.ps1 -To "+27821234567"
#>
param(
  [string]$To = ""
)

# "Continue", not "Stop": Windows PowerShell 5.1 turns any stderr line from a native
# command (an npm warning) into a terminating error. Exit codes are checked instead.
$ErrorActionPreference = "Continue"

$root = Split-Path -Parent $PSScriptRoot
$keysFile = Join-Path $root "apps\api\.env.local"

# 1. The keys file must be one git ignores, before it holds anything.
Push-Location $root
git check-ignore -q -- "apps/api/.env.local"
$ignored = ($LASTEXITCODE -eq 0)
Pop-Location
if (-not $ignored) {
  Write-Host "apps/api/.env.local is not ignored by git here, so a key typed into it could be committed. Stopping." -ForegroundColor Red
  exit 1
}

# 2. First run: an empty template for you to fill in.
if (-not (Test-Path $keysFile)) {
  $template = "# BulkSMS API token (bulksms.com > Settings > Developers > API Tokens).`r`n" +
    "# Git ignores this file. Never paste these values into a chat, an issue or a commit.`r`n" +
    "BULKSMS_TOKEN_ID=`r`n" +
    "BULKSMS_TOKEN_SECRET=`r`n"
  # UTF-8 without a byte-order mark, which the reader would otherwise take as part of the first name.
  [System.IO.File]::WriteAllText($keysFile, $template, (New-Object System.Text.UTF8Encoding($false)))
  Write-Host "Created apps\api\.env.local. Type the token id and secret after the = signs, save, close Notepad, and run this again."
  Start-Process notepad.exe -ArgumentList "`"$keysFile`""
  exit 0
}

# 3. Check, or send one message.
$script = Join-Path $root "packages\db\scripts\sms-smoke.ts"
Push-Location (Join-Path $root "packages\db")
if ($To -eq "") {
  npx tsx $script $keysFile check
  $code = $LASTEXITCODE
} else {
  $answer = Read-Host "Send ONE SMS to $To ? It costs one BulkSMS credit. Type yes to send"
  if ($answer -ne "yes") {
    Write-Host "Nothing sent."
    Pop-Location
    exit 0
  }
  npx tsx $script $keysFile send $To
  $code = $LASTEXITCODE
}
Pop-Location
exit $code
