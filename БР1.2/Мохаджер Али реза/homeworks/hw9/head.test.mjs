import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
const base = 'http://127.0.0.1:3001'
const reg = await fetch(base+'/api/v1/auth/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:randomUUID()+'@example.com',first_name:'Local',last_name:'Test',password:randomUUID()})})
assert.equal(reg.status,200)
const {user,token}=await reg.json()
const path=base+'/internal/v1/users/'+user.id
const headers={'X-Service-Key':process.env.SERVICE_KEY}
assert.equal((await fetch(path,{headers})).status,200)
async function head(label,h){
 const r=await fetch(path+'/exists',{method:'HEAD',headers:h})
 assert.equal((await r.arrayBuffer()).byteLength,0)
 console.log(label,r.status,'empty')
 return r.status
}
const existing=await head('existing',headers)
assert.equal(await head('missing key',{}),403)
assert.equal(await head('wrong key',{'X-Service-Key':'invalid'}),403)
assert.equal((await fetch(base+'/api/v1/users/me',{method:'DELETE',headers:{Authorization:'Bearer '+token}})).status,204)
assert.equal(await head('deleted',headers),404)
assert.equal(existing,200)
