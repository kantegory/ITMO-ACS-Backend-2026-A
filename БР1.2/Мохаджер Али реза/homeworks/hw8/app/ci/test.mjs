import {execFileSync} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {readFileSync} from 'node:fs'
const image = process.argv[2] || 'carpetshop/catalog-service:hw8'
const net = 'hw8-' + randomBytes(6).toString('hex')
const db = net + '-pg', app = net + '-catalog'
const password = randomBytes(20).toString('hex')
const docker = (...args) => execFileSync('docker',args,{stdio:'inherit',timeout:150000})
const cleanup = (...args) => {try {docker(...args)} catch {process.exitCode=1}}
const unit = readFileSync(new URL('./unit.cjs',import.meta.url),'utf8')
execFileSync('docker',['run','--rm','-i','--network','none',image,'node','--require','tsx/cjs','-'],{input:unit,stdio:['pipe','inherit','inherit'],timeout:60000})
docker('network','create','--internal',net)
let pg=false, started=false
try {
 docker('run','-d','--network',net,'--name',db,'--tmpfs','/var/lib/postgresql/data','-e','POSTGRES_DB=catalog_db','-e','POSTGRES_PASSWORD='+password,'postgres:16')
 pg=true
 docker('exec',db,'sh','-c','for i in $(seq 1 45); do pg_isready -h 127.0.0.1 -U postgres -d catalog_db && exit 0; sleep 1; done; exit 1')
 docker('run','-d','--network',net,'--name',app,'-e','DB_HOST='+db,'-e','DB_PORT=5432','-e','DB_PASSWORD='+password,image)
 started=true
 docker('exec',app,'node','--input-type=module','-e',readFileSync(new URL('./api.mjs',import.meta.url),'utf8'))
} catch(e) {
 if(started) docker('logs','--tail','30',app)
 console.error('CI failed',e.status); process.exitCode=1
} finally {
 if(started)cleanup('rm','-f',app)
 if(pg)cleanup('rm','-fv',db)
 cleanup('network','rm',net)
}
