"""Run the measured block only against a disposable local Compose project."""
import argparse, json, os, secrets, subprocess, tempfile
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('profile', nargs='?', default='block',
                    choices=['block','smoke','load','stress','spike'])
parser.add_argument('--preview', action='store_true', help='Short executor check without SLO verdict')
parser.add_argument('--save', action='store_true', help='Save full k6 output in results/<profile>')
args = parser.parse_args()
root = Path(__file__).resolve().parent
demo = root.parent / 'hw9'
env = dict(os.environ, NO_PROXY='127.0.0.1,localhost')
for key in ('DB', 'KEY', 'JWT', 'MQ'):
    env['DEMO_' + key] = secrets.token_hex(24)
out = Path('results') / (args.profile + ('-preview' if args.preview else ''))
extra = []
if args.save:
    (root / out).mkdir(parents=True, exist_ok=False)
    extra = ['--no-color',
             '--out','json='+(out/'metrics.json.gz').as_posix()]
project = 'hw10-' + secrets.token_hex(6)
with tempfile.TemporaryDirectory(dir=root) as tmp, tempfile.TemporaryDirectory() as private:
    raw = Path(private) / 'summary.json'
    if args.save:
        extra.extend(['--summary-export', str(raw)])
    override = Path(tmp) / 'local.yaml'
    override.write_text("""services:
  docs:
    ports: !override ["127.0.0.1:18929:80"]
    volumes: !override
      - ./demo.conf:/etc/nginx/conf.d/default.conf:ro
""", encoding='utf8')
    cmd = ['docker','--context','desktop-linux','compose','-p',project,
           '-f','compose.demo.yaml','-f',str(override)]
    def compose(*args, data=None):
        subprocess.run(cmd + list(args), cwd=demo, env=env, input=data, check=True)
    try:
        compose('up','-d','--wait','--wait-timeout','150','--pull','never','--no-build')
        sql = (demo / 'seed.sql').read_bytes()
        compose('exec','-T','pg','psql','-v','ON_ERROR_STOP=1','-U','postgres',
                '-d','catalog_db',data=sql)
        result = subprocess.run(['k6','run',*extra,'--no-usage-report','--quiet','-e','HW10_SANDBOX='+project,
                        '-e','PROFILE='+args.profile, '-e','PREVIEW='+str(int(args.preview)),
                        'tests/block.js' if args.profile == 'block' else 'tests/profile.js'],env=env,cwd=root,
                       stdout=subprocess.PIPE if args.save else None, stderr=subprocess.STDOUT)
        if args.save:
            # k6 includes setup credentials in the raw export. Publish only test results.
            if raw.exists():
                report = json.loads(raw.read_text('utf8'))
                public = {key: report[key] for key in ('metrics', 'root_group')}
                (root/out/'summary.json').write_text(json.dumps(public, indent=2) + '\n', encoding='utf8')
            (root/out/'k6.log').write_bytes(result.stdout)
            (root/out/'exit.txt').write_text(str(result.returncode), encoding='ascii')
        raise SystemExit(result.returncode)
    finally:
        compose('down','-v','--timeout','3')
