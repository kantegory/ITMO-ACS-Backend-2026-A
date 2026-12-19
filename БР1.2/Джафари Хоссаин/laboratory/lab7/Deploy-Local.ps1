param([string]$ProjectPath = (Join-Path $PSScriptRoot "..\fitness-deployment"))
$ErrorActionPreference = 'Stop'
function Invoke-Checked {
    param([string]$Program, [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program exited with code $LASTEXITCODE" }
}

$namespace = 'fitness-lab7'
$kube = @('--context', 'docker-desktop', '-n', $namespace)
Invoke-Checked kubectl ($kube + @('--request-timeout=10s', 'get', 'nodes'))
Invoke-Checked docker @('info', '--format', '{{.ServerVersion}}')

$project = (Resolve-Path -LiteralPath $ProjectPath).Path
foreach ($name in @('api-gateway', 'auth-service', 'user-service')) {
    Invoke-Checked docker @('build', '-t', "fitness-local/${name}:lab7", '-f', "$project/apps/$name/Dockerfile", $project)
}

$manifest = Get-Content -Raw (Join-Path $PSScriptRoot 'fitness.template.json') | ConvertFrom-Json -AsHashtable
$manifest.items = @(@{apiVersion='v1'; kind='Namespace'; metadata=@{name=$namespace}}) + @($manifest.items)
foreach ($item in $manifest.items) {
    if ($item.kind -eq 'Namespace') { continue }
    $item.metadata.namespace = $namespace
    if ($item.kind -ne 'Deployment') { continue }
    $item.spec.replicas = 1
    $item.spec.strategy = @{type='Recreate'}
    $pod = $item.spec.template.spec
    $pod.Remove('volumes')
    $pod.Remove('topologySpreadConstraints')
    $container = $pod.containers[0]
    $container.Remove('volumeMounts')
    $container.env = @($container.env | Where-Object name -ne 'DB_SSL_CA_FILE')
    $container.image = "fitness-local/$($item.metadata.name):lab7"
    $container.imagePullPolicy = 'Never'
}
function New-LocalSecretValue {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
}
$sharedJwt = New-LocalSecretValue
foreach ($service in @('auth', 'user')) {
    $app = "$service-service"
    $db = "$service-db"
    $secretName = "$app-env"
    $existing = & kubectl @kube get secret $secretName --ignore-not-found -o name 2>$null
    if ($existing) {
        $encoded = & kubectl @kube get secret $secretName -o 'jsonpath={.data.JWT_SECRET_KEY}'
        if ($LASTEXITCODE -ne 0) { throw 'Unable to read existing local secret' }
        $sharedJwt = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($encoded))
        break
    }
}
foreach ($service in @('auth', 'user')) {
    $app = "$service-service"
    $db = "$service-db"
    $secretName = "$app-env"
    $labels = @{app=$db}
    $manifest.items += @{
        apiVersion='v1'; kind='Secret'; metadata=@{name=$secretName; namespace=$namespace}
        stringData=@{DB_HOST=$db; DB_USER='fitness'; DB_PASSWORD=(New-LocalSecretValue); JWT_SECRET_KEY=$sharedJwt}
    }
    $manifest.items[-1].metadata.annotations = @{}
    $manifest.items += @{
        apiVersion='v1'; kind='Service'; metadata=@{name=$db; namespace=$namespace}
        spec=@{clusterIP='None'; selector=$labels; ports=@(@{port=5432; targetPort=5432})}
    }
    $manifest.items += @{
        apiVersion='apps/v1'; kind='StatefulSet'; metadata=@{name=$db; namespace=$namespace}
        spec=@{
            serviceName=$db; replicas=1; selector=@{matchLabels=$labels}
            template=@{metadata=@{labels=$labels}; spec=@{containers=@(@{
                name='postgres'; image='postgres:16-alpine'
                ports=@(@{containerPort=5432})
                env=@(
                    @{name='POSTGRES_DB'; value="${service}_db"},
                    @{name='POSTGRES_USER'; value='fitness'},
                    @{name='POSTGRES_PASSWORD'; valueFrom=@{secretKeyRef=@{name=$secretName; key='DB_PASSWORD'}}},
                    @{name='PGDATA'; value='/var/lib/postgresql/data/pgdata'}
                )
                readinessProbe=@{exec=@{command=@('pg_isready','-U','fitness','-d',"${service}_db")}; periodSeconds=5}
                volumeMounts=@(@{name='data'; mountPath='/var/lib/postgresql/data'})
            })}}
            volumeClaimTemplates=@(@{metadata=@{name='data'}; spec=@{accessModes=@('ReadWriteOnce'); resources=@{requests=@{storage='1Gi'}}}})
        }
    }
}
# Create credentials once so reruns preserve access to the existing databases.
$namespaceObject = $manifest.items[0]
$namespaceObject | ConvertTo-Json -Depth 10 | & kubectl @kube apply -f -
if ($LASTEXITCODE -ne 0) { throw 'Namespace creation failed' }
foreach ($secret in @($manifest.items | Where-Object kind -eq 'Secret')) {
    $existing = & kubectl @kube get secret $secret.metadata.name --ignore-not-found -o name
    if ($LASTEXITCODE -ne 0) { throw 'Secret lookup failed' }
    if (!$existing) {
        $secret | ConvertTo-Json -Depth 10 | & kubectl @kube create -f -
        if ($LASTEXITCODE -ne 0) { throw 'Secret creation failed' }
    }
}
$manifest.items = @($manifest.items | Where-Object kind -notin @('Namespace','Secret'))
$manifest | ConvertTo-Json -Depth 35 | & kubectl @kube apply -f -
if ($LASTEXITCODE -ne 0) { throw 'Manifest application failed' }
foreach ($name in @('auth-db','user-db')) {
    Invoke-Checked kubectl ($kube + @('rollout','status',"statefulset/$name",'--timeout=180s'))
}
foreach ($name in @('user-service','auth-service','api-gateway')) {
    Invoke-Checked kubectl ($kube + @('rollout','status',"deployment/$name",'--timeout=180s'))
}
Invoke-Checked kubectl ($kube + @('get','pods,services,pvc'))
