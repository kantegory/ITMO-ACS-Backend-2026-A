"""Convert k6 JSON points to a Loki push payload; no requests or credentials."""
import json
import sys
from datetime import datetime
from pathlib import Path

def nanoseconds(value):
    base, fraction = value.rstrip('Z').split('.')
    seconds = int(datetime.fromisoformat(base + '+00:00').timestamp())
    return seconds * 10**9 + int(fraction.ljust(9, '0'))

run, source = sys.argv[1:]
values = []
for line in Path(source).open():
    point = json.loads(line)
    if point['type'] != 'Point' or point['metric'] != 'http_req_duration':
        continue
    data = point['data']
    tags = data['tags']
    if tags.get('phase') == 'load':
        values.append([str(nanoseconds(data['time'])), json.dumps({
            'ms': round(data['value'], 4), 'route': tags['name'], 'status': tags['status']
        })])
values.sort(key=lambda pair: int(pair[0]))
if not values:
    raise SystemExit('Прикладные запросы отсутствуют')
json.dump({'streams':[{'stream':{'job':'itmo_lr8_k6','run':run}, 'values':values}]}, sys.stdout)
