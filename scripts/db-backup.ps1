# NFR-17: back up the project-owned local database, and optionally prove that the backup restores.
#   ./scripts/db-backup.ps1            writes .local/backups/qualitygate_dev-<time>.dump
#   ./scripts/db-backup.ps1 -Drill     also restores it into a temporary database and compares row counts
param([switch]$Drill, [string]$PgBin)
$ErrorActionPreference = 'Stop'
$project = Split-Path $PSScriptRoot
if (!$PgBin) { $PgBin = (Get-ChildItem "$env:ProgramFiles/PostgreSQL/*/bin/pg_dump.exe" | Sort-Object FullName -Descending | Select-Object -First 1).DirectoryName }
$config = Get-Content (Join-Path $project 'backend/.env') | Where-Object { $_ -match '^DATABASE_URL=' }
$uri = [Uri]($config -replace '^DATABASE_URL=', '').Trim('"')
if ($uri.Host -ne '127.0.0.1') { throw 'Only the local database is supported.' }
$name = $uri.AbsolutePath.Trim('/')
$folder = Join-Path $project '.local/backups'
New-Item -ItemType Directory -Force $folder | Out-Null
$file = Join-Path $folder ("$name-" + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.dump')
$user, $secret = $uri.UserInfo -split ':', 2
$server = @('-h', $uri.Host, '-p', $uri.Port, '-U', $user)
$previous = $env:PGPASSWORD
$copy = 'qualitygate_drill_' + [Guid]::NewGuid().ToString('N').Substring(0, 8)
$created = $false
function Get-RowCount([string]$Database) {
    $tables = & "$PgBin/psql.exe" @server -d $Database -Atc "SELECT quote_ident(tablename) FROM pg_tables WHERE schemaname='public' ORDER BY 1"
    if ($LASTEXITCODE) { throw 'Reading tables failed' }
    foreach ($t in $tables) { "$t=" + (& "$PgBin/psql.exe" @server -d $Database -Atc "SELECT count(*) FROM $t") }
}
try {
    $env:PGPASSWORD = [Uri]::UnescapeDataString($secret)
    & "$PgBin/pg_dump.exe" @server -Fc -f $file $name
    if ($LASTEXITCODE) { throw 'Backup failed' }
    Write-Host "Backup written: $file"
    if ($Drill) {
        & "$PgBin/createdb.exe" @server $copy
        if ($LASTEXITCODE) { throw 'Could not create the drill database' }
        $created = $true
        & "$PgBin/pg_restore.exe" @server --exit-on-error -d $copy $file
        if ($LASTEXITCODE) { throw 'Restore failed' }
        $before = Get-RowCount $name
        $after = Get-RowCount $copy
        if (Compare-Object $before $after) { throw 'Restored row counts differ (stop the API while running the drill).' }
        Write-Host "Restore drill passed: $($before.Count) tables with matching row counts."
    }
} finally {
    if ($created) { & "$PgBin/dropdb.exe" @server $copy }
    $env:PGPASSWORD = $previous
}
