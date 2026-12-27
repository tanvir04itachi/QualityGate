param([int]$Port = 55438, [string]$PgBin)
$ErrorActionPreference = 'Stop'
$project = Split-Path $PSScriptRoot
$state = Join-Path $project '.local'
if (!$PgBin) {
    $tool = Get-Command initdb -ErrorAction SilentlyContinue
    if ($tool) { $PgBin = Split-Path $tool.Source }
    else { $PgBin = (Get-ChildItem "$env:ProgramFiles/PostgreSQL/*/bin/initdb.exe" | Sort-Object FullName -Descending | Select-Object -First 1).DirectoryName }
}
if (!$PgBin) { throw 'Install PostgreSQL and pass its bin directory using -PgBin.' }
New-Item -ItemType Directory -Force $state | Out-Null
$cluster = Join-Path $state 'postgres'
$envFile = Join-Path $project 'backend/.env'
function New-Key { [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)) }
if (!(Test-Path (Join-Path $cluster 'PG_VERSION'))) {
    if (Test-Path $envFile) { throw 'Existing backend/.env found. Preserve it and configure the database manually.' }
    $secret = New-Key
    $pw = Join-Path $state 'init-password'
    try {
        [IO.File]::WriteAllText($pw,$secret)
        & "$PgBin/initdb.exe" -D $cluster -U qualitygate --auth=scram-sha-256 --pwfile=$pw --encoding=UTF8 --locale=C
        if ($LASTEXITCODE) { throw 'initdb failed' }
    } finally { if (Test-Path $pw) { Remove-Item -LiteralPath $pw } }
    [IO.File]::WriteAllLines($envFile,@("DATABASE_URL=postgresql://qualitygate:${secret}@127.0.0.1:${Port}/qualitygate_dev","APP_ORIGIN=http://localhost:3000","PORT=4000","JWT_SECRET=$(New-Key)","BOOTSTRAP_KEY=$(New-Key)"))
}
if (!(Test-Path $envFile)) { throw 'Missing backend/.env for existing cluster.' }
$config = Get-Content -Raw $envFile | ConvertFrom-StringData
$dbUri = [Uri]$config.DATABASE_URL
if ($dbUri.Host -ne '127.0.0.1' -or $dbUri.AbsolutePath -ne '/qualitygate_dev' -or $dbUri.Port -ne $Port) { throw 'Local cluster and backend URL disagree.' }
& "$PgBin/pg_ctl.exe" status -D $cluster *> $null
if ($LASTEXITCODE -ne 0) {
    & "$PgBin/pg_ctl.exe" start -D $cluster -l (Join-Path $state 'postgres.log') -o "-h 127.0.0.1 -p $Port" -w
    if ($LASTEXITCODE) { throw 'PostgreSQL failed to start. Inspect .local/postgres.log.' }
}
$previous = $env:PGPASSWORD
try {
    $env:PGPASSWORD = ($dbUri.UserInfo -split ':',2)[1]
    $exists = & "$PgBin/psql.exe" -h 127.0.0.1 -p $Port -U qualitygate -d postgres -Atc "SELECT 1 FROM pg_database WHERE datname='qualitygate_dev'"
    if ($LASTEXITCODE) { throw 'Database connection failed' }
    if ($exists -ne '1') {
        & "$PgBin/createdb.exe" -h 127.0.0.1 -p $Port -U qualitygate qualitygate_dev
        if ($LASTEXITCODE) { throw 'Database creation failed' }
    }
} finally { $env:PGPASSWORD = $previous }
Write-Host "Local database ready on port $Port."

