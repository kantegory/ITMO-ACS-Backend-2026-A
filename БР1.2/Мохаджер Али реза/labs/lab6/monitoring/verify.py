import json
from urllib.request import urlopen
from urllib.parse import urlencode

base = 'http://127.0.0.1:9090/api/v1/'
def query(expr):
    with urlopen(base + 'query?' + urlencode({'query': expr}), timeout=8) as r:
        return json.load(r)['data']['result']

targets = query('up')
for row in sorted(targets, key=lambda x: x['metric']['job']):
    print('%-20s %-28s %s' % (row['metric']['job'], row['metric']['instance'],
          'UP' if row['value'][1] == '1' else 'DOWN'))
checks = {
    'CPU cores': 'count(node_cpu_seconds_total{mode="idle"})',
    'RAM GiB': 'node_memory_MemTotal_bytes / 1024^3',
    'Root GiB': 'node_filesystem_size_bytes{mountpoint="/"} / 1024^3',
    'Docker GiB': 'node_filesystem_size_bytes{mountpoint="/var/lib/docker"} / 1024^3',
    'Network RX MiB (enp0s3)': 'node_network_receive_bytes_total{device="enp0s3"} / 1024^2',
    'Disk I/O devices': 'count(node_disk_read_bytes_total{device=~"sda|sdb"})',
    'Services with HTTP metrics': 'count(count by(job)(app_http_requests_total))',
}
ok = len(targets) == 7 and all(x['value'][1] == '1' for x in targets)
for name, expr in checks.items():
    data = query(expr)
    print(name, round(float(data[0]['value'][1]), 2) if data else 'NO DATA')
    ok = ok and bool(data)
if not ok:
    raise SystemExit(1)
