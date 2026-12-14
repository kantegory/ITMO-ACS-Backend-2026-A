#!/usr/bin/env bash
# Run once on the Ubuntu VM, from the hw8 directory copied from the repository.
set -euo pipefail
target="$HOME/itmo-hw8/bin"
router="$HOME/itmo-hw6/bin/receive"
[[ -f $router ]] || { echo 'Install HW6 forced receiver first' >&2; exit 1; }
install -d -m 700 "$target"
install -m 700 deploy/receive.sh "$target/receive"
python3 - "$router" <<'PY'
from pathlib import Path
import sys
path=Path(sys.argv[1])
source=path.read_text()
marker='revision=${SSH_ORIGINAL_COMMAND:-}'
route='''if [[ ${SSH_ORIGINAL_COMMAND:-} == hw8:* ]]; then
  exec "$HOME/itmo-hw8/bin/receive" "${SSH_ORIGINAL_COMMAND#hw8:}"
fi
'''
if route not in source:
    if source.count(marker) != 1:
        raise SystemExit('HW6 receiver format changed; inspect it before updating')
    backup=path.with_name(path.name+'.before-hw8')
    if not backup.exists():
        backup.write_text(source)
        backup.chmod(0o700)
    path.write_text(source.replace(marker,route+marker))
    path.chmod(0o700)
PY
echo 'HW8 Actions receiver installed; HW6 command remains available.'
