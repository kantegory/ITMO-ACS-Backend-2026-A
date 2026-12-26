import time,subprocess,json
from urllib.request import urlopen
from pathlib import Path
from email.header import decode_header, make_header
def get(port,path):
    with urlopen(f'http://127.0.0.1:{port}/api/{path}', timeout=5) as r:
        return json.load(r)
def mail():
    return {i['ID']:str(make_header(decode_header(i['Content']['Headers']['Subject'][0]))) for i in get(8025,'v2/messages')['items']}
def run(*a):
    subprocess.run(a,check=True)
old=mail()
assert get(9090,'v1/alertmanagers')['data']['activeAlertmanagers']
assert get(9090,'v1/query?query=up%7Bjob%3D%22review-service%22%7D')['data']['result'][0]['value'][1]=='1'
def waitfor(key,seconds):
    last=None
    for _ in range(seconds//5):
        state=get(9090,'v1/rules')['data']['groups'][0]['rules'][0]['state']
        if last!=state:
            print(time.strftime('%T'),state,flush=True)
            last=state
        for id,subject in mail().items():
            if id not in old and key in subject and 'review-service' in subject:
                print(time.strftime('%T'),subject,flush=True)
                with urlopen('http://127.0.0.1:8025/api/v1/messages/'+id+'/download',timeout=5) as r:
                    Path('/root/lab6/'+key+'.eml').write_bytes(r.read())
                return
        time.sleep(5)
    raise RuntimeError(key)
run('systemd-run','--on-active=210s','/usr/bin/docker','start','carpetshop-review-service-1')
try:
    run('docker','compose','stop','review-service')
    waitfor('FIRING',150)
finally:
    run('docker','compose','start','review-service')
waitfor('RESOLVED',100)
