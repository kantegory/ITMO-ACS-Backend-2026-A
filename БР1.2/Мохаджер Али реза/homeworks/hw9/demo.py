import os, secrets, subprocess, sys
from pathlib import Path
os.chdir(Path(__file__).resolve().parent)
for k in ('DB','KEY','JWT','MQ'):
    os.environ['DEMO_'+k] = secrets.token_hex(24)
cmd = ['docker','compose','-f','compose.demo.yaml']
if sys.argv[1:]==['stop']:
    subprocess.run(cmd+['down','-v'],check=True)
else:
    if not subprocess.check_output(cmd+['ps','-aq']).strip():
        subprocess.run(cmd+['up','-d','--wait','--pull','never'],check=True)
        with open('seed.sql','rb') as sql:
            subprocess.run(cmd+['exec','-T','pg','psql','-v','ON_ERROR_STOP=1','-U','postgres','-d','catalog_db'],stdin=sql,check=True)
    else:
        subprocess.run(cmd+['up','-d','--no-recreate','--pull','never','--wait'],check=True)
    print('http://127.0.0.1:18919/swagger/')
