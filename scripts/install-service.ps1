# install-service.ps1
# نصب برنامه به عنوان سرویس ویندوز (با node-windows، بدون NSSM)
# باید با PowerShell ادمین اجرا بشه

#Requires -RunAsAdministrator

$ErrorActionPreference = "Stop"

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$NodeExe     = "C:\Program Files\nodejs\node.exe"

Write-Host ""
Write-Host "=== نصب سرویس Salon Booking ===" -ForegroundColor Cyan
Write-Host "پوشه پروژه: $ProjectRoot"
Write-Host ""

# --- چک پیش‌نیازها ---
if (-not (Test-Path $NodeExe)) {
    $NodeExe = (Get-Command node -ErrorAction SilentlyContinue).Source
    if (-not $NodeExe) {
        Write-Host "[خطا] Node.js پیدا نشد. اول Node.js 22 LTS رو از nodejs.org نصب کن." -ForegroundColor Red
        exit 1
    }
}

if (-not (Test-Path (Join-Path $ProjectRoot ".env"))) {
    Write-Host "[خطا] فایل .env پیدا نشد. اول .env.example رو کپی کن به .env و پرش کن." -ForegroundColor Red
    exit 1
}

if (-not (Test-Path (Join-Path $ProjectRoot "node_modules\node-windows"))) {
    Write-Host "[خطا] node_modules نصب نیست یا node-windows پیدا نشد." -ForegroundColor Red
    Write-Host "اول این رو اجرا کن: npm install --omit=dev" -ForegroundColor Yellow
    exit 1
}

# --- init دیتابیس و ساخت ادمین (در صورت اولین اجرا) ---
$dbPath = Join-Path $ProjectRoot "data\salon.db"
if (-not (Test-Path $dbPath)) {
    Write-Host "دیتابیس پیدا نشد. در حال ساخت اولیه..." -ForegroundColor Cyan
    Push-Location $ProjectRoot
    & $NodeExe "src\scripts\init-db.js"
    & $NodeExe "src\scripts\create-admin.js"
    Pop-Location
    Write-Host ""
}

# --- نصب سرویس از طریق node-windows ---
Write-Host "در حال نصب سرویس..." -ForegroundColor Cyan
Push-Location $ProjectRoot
& $NodeExe "scripts\install-service.js"
$exitCode = $LASTEXITCODE
Pop-Location

if ($exitCode -ne 0) {
    Write-Host "[خطا] نصب سرویس شکست خورد. خطای بالا رو ببین." -ForegroundColor Red
    exit $exitCode
}

# node-windows سرویس رو به صورت async نصب می‌کنه — یه کم صبر می‌کنیم
Start-Sleep -Seconds 5

# --- چک سلامت ---
$port = "3000"
$envLine = (Get-Content (Join-Path $ProjectRoot ".env") -ErrorAction SilentlyContinue) | Where-Object { $_ -match "^\s*PORT\s*=\s*(\d+)" }
if ($envLine) { $port = $Matches[1] }

$healthy = $false
for ($i = 1; $i -le 6; $i++) {
    try {
        $r = Invoke-WebRequest -Uri "http://localhost:$port/api/health" -UseBasicParsing -TimeoutSec 3
        if ($r.StatusCode -eq 200) { $healthy = $true; break }
    } catch { Start-Sleep -Seconds 2 }
}

Write-Host ""
if ($healthy) {
    Write-Host "============================================" -ForegroundColor Green
    Write-Host " ✓ نصب موفق! برنامه روی http://localhost:$port در حال اجراست" -ForegroundColor Green
    Write-Host "============================================" -ForegroundColor Green

    $ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
           Where-Object { $_.IPAddress -notmatch "^(127\.|169\.254\.)" -and $_.PrefixOrigin -ne "WellKnown" } |
           Select-Object -ExpandProperty IPAddress
    if ($ips) {
        Write-Host ""
        Write-Host " از شبکه:" -ForegroundColor Cyan
        foreach ($ip in $ips) { Write-Host "   http://$ip`:$port" -ForegroundColor Cyan }
    }
    Write-Host ""
    Write-Host " وضعیت:  Get-Service SalonBooking" -ForegroundColor Gray
    Write-Host " ری‌استارت:  Restart-Service SalonBooking" -ForegroundColor Gray
    Write-Host " لاگ‌ها: %ProgramData%\salon-booking\daemon\" -ForegroundColor Gray
} else {
    Write-Host "[هشدار] سرویس نصب شد ولی health check جواب نداد." -ForegroundColor Yellow
    Write-Host "وضعیت سرویس:" -ForegroundColor Yellow
    Get-Service SalonBooking -ErrorAction SilentlyContinue | Format-Table -AutoSize
    Write-Host "لاگ‌ها رو ببین:" -ForegroundColor Yellow
    Write-Host "  Get-Content `"$env:ProgramData\salon-booking\daemon\salonbooking.err.log`" -Tail 50" -ForegroundColor Gray
}
