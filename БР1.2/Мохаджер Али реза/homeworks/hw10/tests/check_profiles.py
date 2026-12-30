"""Offline checks of the full k6 plans, without starting containers."""
import json
import subprocess

for name, seconds, peak in [('smoke', 60, 0), ('load', 300, 442),
                            ('stress', 360, 1224), ('spike', 180, 1632)]:
    opts = json.loads(subprocess.check_output(
        ['k6', 'inspect', '-e', 'PROFILE=' + name, '-e', 'PREVIEW=0', 'tests/profile.js']))
    scenario = opts['scenarios'][name]
    def duration(value):
        minutes, _, tail = value.removesuffix('s').rpartition('m')
        return 60 * int(minutes or 0) + int(tail)
    if name == 'smoke':
        assert scenario['iterations'] == 34 and scenario['vus'] == 2
        assert duration(scenario['maxDuration']) == seconds
    else:
        assert scenario['maxVUs'] == 5 and duration(scenario['timeUnit']) == 60
        assert 'dropped_iterations' in opts['thresholds']
        if name == 'load':
            assert scenario['rate'] == peak and duration(scenario['duration']) == seconds
            assert 'count>=6000' in str(opts['thresholds']['shop_requests'])
        else:
            stages = scenario['stages']
            assert sum(duration(s['duration']) for s in stages) == seconds
            assert max(s['target'] for s in stages) == peak
            assert scenario['startRate'] == stages[-1]['target'] == 204
    print(name, 'OK')
