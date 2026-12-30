import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'
const name = process.argv[1].split('-')[0]
const port = {identity:3001,catalog:3002,cart:3003,order:3004,review:3005}[name]
assert.equal(process.getuid() > 0,true)
assert.equal(process.env.SERVICE_NAME,process.argv[1])
const get = path => fetch('http://127.0.0.1:'+port+path,{signal:AbortSignal.timeout(2500)})
let health
for(let i=0;i<35;i++){
 try{health=await get('/health');if(health.ok) break}catch{}
 await delay(1000)
}
assert.equal(health?.status,200)
assert.deepEqual(await health.json(),{status:'ok',service:name+'_db'})
if(name==='catalog'){
 const list=await get('/api/v1/carpets')
 assert.equal(list.status,200)
 const data=await list.json()
 assert.equal(data.total,0)
 assert.deepEqual(data.items,[])
 console.log('PASS PostgreSQL catalog query')
}
assert.equal((await get('/api/v1/not-a-route')).status,404)
console.log('PASS',name,'non-root, PostgreSQL startup, health, missing route')
