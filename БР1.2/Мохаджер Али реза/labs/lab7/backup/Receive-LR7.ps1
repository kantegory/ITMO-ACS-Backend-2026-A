param([switch]$Original)
$ErrorActionPreference='Stop'
if(!$env:LR7_HOST){throw "Set LR7_HOST"}; Add-Type -AssemblyName System.Security
$root=Join-Path $env:LOCALAPPDATA 'CarpetShop\LR7-PostgreSQL'
New-Item -ItemType Directory -Force $root | Out-Null
for($d=Get-Item $root;$d;$d=$d.Parent){if(Test-Path (Join-Path $d.FullName '.git')){throw 'Git path refused'}}
$mode=if($Original){'original'}else{'daily'}
$code=@'
import sys,pathlib,subprocess,base64,hashlib,re
root=pathlib.Path.home()/'lr7'/'backups'
p=root/'pg-20261228T003416Z' if sys.argv[1]=='original' else max(x for x in root.glob('daily-*') if re.fullmatch(r'daily-\d{8}T\d{6}Z',x.name))
files=[s+'.dump' for s in ['identity','catalog','cart','order','review']]+['roles-no-passwords.sql']
assert set(x.split()[1] for x in (p/'SHA256SUMS').read_text().splitlines())==set(files)
subprocess.run(['sha256sum','-c','SHA256SUMS'],cwd=p,check=True,stdout=subprocess.DEVNULL)
data=subprocess.check_output(['tar','czf','-','SHA256SUMS',*files],cwd=p)
print(p.name,hashlib.sha256(data).hexdigest())
print(base64.b64encode(data).decode())
'@
$enc=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($code))
for($i=0;$i -lt 12;$i++){
 $lines=@(& "$env:windir\System32\OpenSSH\ssh.exe" -n -o ServerAliveInterval=10 -o ServerAliveCountMax=3 -o BatchMode=yes -o StrictHostKeyChecking=yes -o HostKeyAlias=$env:LR7_HOST -o ConnectTimeout=8 -p 2222 ali-ubuntu@$env:LR7_HOST "echo $enc | base64 -d | python3 - $mode")
 if($LASTEXITCODE -eq 0){break}
 Start-Sleep 2
}
if($LASTEXITCODE -ne 0 -or $lines.Count -ne 2 -or $lines[0] -notmatch '^((?:pg|daily)-\d{8}T\d{6}Z) ([a-f0-9]{64})$'){throw 'Transfer failed'}
$path=Join-Path $root ($Matches[1]+'.tgz.dpapi')
$expected=$Matches[2]
function Get-ArchiveDigest([byte[]]$bytes){[BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($bytes)).Replace('-','')}
$raw=[Convert]::FromBase64String($lines[1])
if((Get-ArchiveDigest $raw) -ne $expected){throw 'Checksum failed'}
if(!(Test-Path $path)){
 $tmp=$path+'.'+[guid]::NewGuid()
 [IO.File]::WriteAllBytes($tmp,[Security.Cryptography.ProtectedData]::Protect($raw,$null,'CurrentUser'))
 [IO.File]::Move($tmp,$path)
}
$check=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($path),$null,'CurrentUser')
if((Get-ArchiveDigest $check) -ne $expected){throw 'DPAPI verification failed'}
"$(Get-Date -Format o) SHA256 + DPAPI OK $path" | Tee-Object -FilePath "$root\verified.log" -Append
