# Run from Windows after copying the lab5 playbooks to /root/lab5.
$ErrorActionPreference = 'Stop'
$archive = Join-Path $env:TEMP ("carpetshop-" + [guid]::NewGuid() + ".tgz")
Push-Location (Join-Path $PSScriptRoot '../lab3')
try {
    tar.exe -czf $archive --exclude=node_modules --exclude='.env*' docker docker-compose.yml services package.json package-lock.json tsconfig.json
    if ($LASTEXITCODE) { throw 'Packaging failed' }
    scp.exe -P 2222 $archive root@127.0.0.1:/root/lab5/app.tgz
    if ($LASTEXITCODE) { throw 'Upload failed' }
} finally {
    Pop-Location
    if (Test-Path -LiteralPath $archive) { Remove-Item -LiteralPath $archive }
}
