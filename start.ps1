$listener = Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue |
    Where-Object { $_.LocalAddress -in '127.0.0.1','0.0.0.0','::' }
if ($listener) {
    try {
        $items = Invoke-RestMethod 'http://127.0.0.1:8000/api/auctions' -TimeoutSec 3 -ErrorAction Stop
        if ($null -ne $items) {
            Write-Host 'Bidora zaten calisiyor: http://127.0.0.1:8000'
            return
        }
    } catch { }
    Write-Warning '8000 portu dolu. Bidora API dogrulanamadi.'
    return
}
. "$PSScriptRoot\demo-db.ps1"
try {
    & .venv\Scripts\python.exe -m backend.migrate
    if ($LASTEXITCODE) { throw "Database migration failed" }
    $env:DATABASE_URL = "postgresql://bidora_app:$(Get-Content .app-password)@127.0.0.1:55439/postgres"
    & .venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
} finally {
    if ($startedDemoDb) {
        & "$pg\pg_ctl.exe" -D .pgdemo stop
    }
}

