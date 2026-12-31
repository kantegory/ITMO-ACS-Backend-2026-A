#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
k(){ sudo -n kubectl -n carpetshop-lab8 "$@"; }
k get pods
k get hpa
k get quota
k exec -i db-0 -- psql -v ON_ERROR_STOP=1 -U catalog_app -d catalog_db < seed.sql
k exec -i deploy/identity-service -- node - <<'JS'
(async()=>{
 for(const [i,svc] of ['identity','catalog','cart','order','review'].entries()){
  const r=await fetch('http://'+svc+'-service:'+(3001+i)+'/health',{signal:AbortSignal.timeout(5000)})
  console.log(svc,r.status); if(!r.ok)process.exitCode=1
 }
 const r=await fetch('http://api-gateway/api/v1/carpets',{signal:AbortSignal.timeout(6000)})
 const j=await r.json()
 console.log('Gateway',r.status,j.total)
 if(r.status!==200||j.total!==20||!j.items.every(x=>x.title.startsWith('Lab8-')))process.exitCode=1
})()
JS
k top pods
sudo -n kubectl top nodes
curl -fsS -o /dev/null -w 'Shop %{http_code}\n' http://127.0.0.1/api/v1/carpets
