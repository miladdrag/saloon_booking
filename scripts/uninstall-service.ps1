# uninstall-service.ps1
# حذف Windows Service (دیتابیس و فایل‌ها دست‌نخورده می‌مونن)

#Requires -RunAsAdministrator

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$NodeExe = "C:\Program Files\nodejs\node.exe"
if (-not (Test-Path $NodeExe)) {
    $NodeExe = (Get-Command node -ErrorAction SilentlyContinue).Source
}

if (-not $NodeExe) {
    Write-Host "[خطا] Node.js پیدا نشد" -ForegroundColor Red
    exit 1
}

Push-Location $ProjectRoot
& $NodeExe "scripts\uninstall-service.js"
Pop-Location
