$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
$pg = "$env:ProgramFiles\PostgreSQL\17\bin"
if (!(Test-Path .demo-password)) {
    [guid]::NewGuid().ToString("N") | Set-Content .demo-password -Encoding ascii
}
if (!(Test-Path .pgdemo/PG_VERSION)) {
    & "$pg\initdb.exe" -D .pgdemo -U bidora -E UTF8 --locale=C -A scram-sha-256 --pwfile=.demo-password
    if ($LASTEXITCODE) { throw "initdb failed" }
}
$startedDemoDb = $false
& "$pg\pg_ctl.exe" -D .pgdemo status
if ($LASTEXITCODE) {
    & "$pg\pg_ctl.exe" -D .pgdemo -l demo-postgres.log -o "-p 55439 -h 127.0.0.1" start
    if ($LASTEXITCODE) { throw "PostgreSQL failed" }
    $startedDemoDb = $true
}
$env:DATABASE_URL = "postgresql://bidora:$(Get-Content .demo-password)@127.0.0.1:55439/postgres"

if (!(Test-Path .app-password)) { [guid]::NewGuid().ToString("N") | Set-Content .app-password -Encoding ascii }
