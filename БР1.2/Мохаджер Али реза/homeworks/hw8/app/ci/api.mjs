import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'
const get = path => fetch('http://127.0.0.1:3002'+path,{signal:AbortSignal.timeout(2500)})
let health
for(let i=0;i<35;i++){
 try{health=await get('/health');if(health.ok) break}catch{}
 await delay(1000)
}
assert.equal(health?.status,200)
assert.deepEqual(await health.json(),{status:'ok',service:'catalog_db'})
const list=await get('/api/v1/carpets')
assert.equal(list.status,200)
const data=await list.json()
assert.equal(data.total,0)
assert.deepEqual(data.items,[])
assert.equal((await get('/api/v1/not-a-route')).status,404)
console.log('PASS health, PostgreSQL catalog query, missing route')
