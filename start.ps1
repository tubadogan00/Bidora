param([switch]$Demo)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
$port = if ($Demo) {8010} else {8000}
$listener = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
    Where-Object { $_.LocalAddress -in '127.0.0.1','0.0.0.0','::' }
if ($listener) {
    try {
        $items = Invoke-RestMethod "http://127.0.0.1:$port/api/auctions" -TimeoutSec 3 -ErrorAction Stop
        if ($null -ne $items) {
            Write-Host "Bidora zaten calisiyor: http://127.0.0.1:$port"
            return
        }
    } catch { }
    Write-Warning "$port portu dolu. Bidora API dogrulanamadi."
    return
}
if (!(Test-Path .venv\Scripts\python.exe)) {throw "README.md ilk kurulum adimlarini uygulayin."}
if (!(Test-Path frontend\dist\index.html)) {
    npm.cmd run build --prefix frontend
    if ($LASTEXITCODE) {throw "Arayuz derlenemedi. README.md ilk kurulum adimlarini kontrol edin."}
}
. "$PSScriptRoot\demo-db.ps1"
try {
    if ($Demo) {
        & .venv\Scripts\python.exe -m backend.rehearse
        if ($LASTEXITCODE) { throw "Demo failed" }
        return
    }
    & .venv\Scripts\python.exe -m backend.migrate
    if ($LASTEXITCODE) { throw "Database migration failed" }
    $env:DATABASE_URL = "postgresql://bidora_app:$(Get-Content .app-password)@127.0.0.1:55439/postgres"
    & .venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
} finally {
    if ($startedDemoDb -and !(Get-NetTCPConnection -LocalPort 8000,8010 -State Listen -ErrorAction SilentlyContinue)) {
        & "$pg\pg_ctl.exe" -D .pgdemo stop
    }
}
