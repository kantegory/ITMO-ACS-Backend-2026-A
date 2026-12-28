const assert = require('node:assert/strict')
const test = require('node:test')
const {assertAdminOrOwner} = require('./services/shared/src/utils/ownership.ts')
const settings = require('./services/catalog-service/src/config/settings.ts').default
test('catalog defaults',()=>{
 assert.equal(settings.DB_NAME,'catalog_db')
 assert.equal(settings.APP_PORT,3002)
})
test('owner allowed',()=>assert.doesNotThrow(()=>assertAdminOrOwner({requesterUserId:1,ownerUserId:1})))
test('admin allowed',()=>assert.doesNotThrow(()=>assertAdminOrOwner({requesterUserId:1,ownerUserId:2,requesterRole:'ADMIN'})))
test('other customer forbidden',()=>assert.throws(()=>assertAdminOrOwner({requesterUserId:1,ownerUserId:2,requesterRole:'CUSTOMER'}),{httpCode:403}))
test('isolated non-root image',()=>{
 assert.notEqual(process.getuid(),0)
 assert.deepEqual(require('node:fs').readdirSync('services').sort(),['catalog-service','shared'])
})
