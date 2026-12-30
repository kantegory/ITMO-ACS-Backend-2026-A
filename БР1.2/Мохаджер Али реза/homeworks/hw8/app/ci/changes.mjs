import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {appendFileSync} from 'node:fs'
const nodes=['identity','catalog','cart','order','review'].map(x=>x+'-service')
const all=[...nodes,'api-gateway']
function select(files){
 return all.filter(s=>files.some(f=>
   ['.dockerignore','compose.build.yaml'].includes(f) ||
   (s==='api-gateway' ? f.startsWith('docker/nginx/') || f==='docker/Dockerfile.gateway' :
    f.startsWith('services/'+s+'/') || f.startsWith('services/shared/') ||
    ['package.json','package-lock.json','tsconfig.json','docker/Dockerfile.service'].includes(f))))
}
assert.deepEqual(select(['services/shared/src/a.ts']),nodes)
assert.deepEqual(select(['docker/nginx/default.conf']),['api-gateway'])
assert.deepEqual(select(['services/cart-service/src/x','services/order-service/y']),['cart-service','order-service'])
assert.deepEqual(select(['README.md']),[])
assert.deepEqual(select(['.dockerignore']),all)
const base=process.argv[2]
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'})
let files=[]
if(base && !/^0+$/.test(base)){
 assert.match(base,/^[a-f0-9]{40}$/)
 files=git('diff','--relative','--no-renames','--name-only','-z',base,'HEAD','--','.').split('\0')
}
const deploy=select(files)
const build=!files.length || files.some(f=>f.startsWith('ci/')) ? all : deploy
console.log({build,deploy})
if(process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT,
 'build='+JSON.stringify(build)+'\ndeploy='+JSON.stringify(deploy)+'\n')
