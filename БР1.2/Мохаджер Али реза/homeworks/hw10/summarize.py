"""Check saved full k6 runs and export a compact CSV without setup requests."""
import csv
import gzip
import json
import sys
from collections import defaultdict
from datetime import datetime
from pathlib import Path

root = Path(__file__).resolve().parent
dest = root / 'results'
names = [j['name'] for j in json.loads((root/'traffic.json').read_text('utf8'))['journeys']]
windows = {'smoke': None, 'load': 300, 'stress': 360, 'spike': 180}

def percentile(values, p):
    i = (len(values)-1)*p
    lower = int(i)
    return values[lower] + (values[min(lower+1,len(values)-1)]-values[lower])*(i-lower)

def summarize(profile):
    folder = dest / profile
    code = int((folder/'exit.txt').read_text())
    metrics = json.loads((folder/'summary.json').read_text('utf8'))['metrics']
    samples = defaultdict(list)
    errors = defaultdict(int)
    timestamps = []
    with gzip.open(folder/'metrics.json.gz','rt',encoding='utf8') as stream:
        for line in stream:
            if '"shop_ms"' not in line and '"shop_errors"' not in line:
                continue
            point = json.loads(line)
            if point['type'] != 'Point':
                continue
            data = point['data']
            j = data['tags']['journey']
            if point['metric'] == 'shop_ms':
                timestamps.append(datetime.fromisoformat(data['time']))
                samples[j].append(data['value'])
                samples['all'].append(data['value'])
            elif point['metric'] == 'shop_errors':
                errors[j] += int(data['value'])
                errors['all'] += int(data['value'])
    assert len(samples['all']) == metrics['shop_requests']['count']
    assert errors['all'] == metrics['shop_errors']['passes']
    assert set(samples) == set(names) | {'all'}
    print(profile, 'exit', code, 'first/last', min(timestamps), max(timestamps),
          'dropped', metrics.get('dropped_iterations',{}).get('count',0),
          'checks', metrics['checks']['passes'], metrics['checks']['fails'])
    # Use inner windows away from ramps. The first measured completion is t=0.
    windows_by_stage = {
        'load': [('steady', 1, 299)],
        'stress': [('base',1,29),('step20',61,119),('step40',151,209),
                   ('step60',241,299),('recovery',331,359)],
        'spike': [('base',1,59),('peak',66,94),('recovery',101,179)]
    }
    first = min(timestamps)
    for stage, start, stop in windows_by_stage.get(profile, []):
        elapsed = zip(timestamps, samples['all'])
        values = sorted(v for t,v in elapsed if start <= (t-first).total_seconds() < stop)
        if not values:
            raise ValueError('Empty window: ' + stage)
        stages.append([profile,stage,start,stop,len(values),round(len(values)/(stop-start),3),
                       round(percentile(values,.95),3),round(percentile(values,.99),3)])
    for j in ['all'] + names:
        v = sorted(samples[j])
        count = len(v)
        rate = round(count/windows[profile],3) if windows[profile] else ''
        row = [profile,j,count,rate,round(percentile(v,.95),3),round(percentile(v,.99),3),
               errors[j], round(100*errors[j]/count,4)]
        if j == 'all':
            print(row)
            for i,p in [(4,95),(5,99)]:
                assert abs(row[i]-metrics['shop_ms'][f'p({p})']) < .001
        yield row

profiles = sys.argv[1:] or list(windows)
stages = []
rows = [r for profile in profiles for r in summarize(profile)]
if not sys.argv[1:]:
    with (dest/'summary.csv').open('w', newline='', encoding='utf8') as output:
        writer = csv.writer(output)
        writer.writerow(['profile','journey','requests','requests_per_planned_second',
                         'p95_ms','p99_ms','errors','errors_pct'])
        writer.writerows(rows)
    with (dest/'stages.csv').open('w', newline='', encoding='utf8') as output:
        writer = csv.writer(output)
        writer.writerow(['profile','stage','start_s','stop_s','requests','rps','p95_ms','p99_ms'])
        writer.writerows(stages)
