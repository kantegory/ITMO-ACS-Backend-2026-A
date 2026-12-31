#!/usr/bin/env bash
set -euo pipefail
cd ~/lab8-stage5
for i in {1..120}; do
 grep -q '^TUNED' tune.log && break
 if grep -q 'Traceback' tune.log; then exit 1; fi
 sleep 5
done
grep -q '^TUNED' tune.log
python3 race.py
sudo -n kubectl -n carpetshop-lab8 get deploy,sts -o 'custom-columns=NAME:.metadata.name,READY:.status.readyReplicas,REQ:.spec.template.spec.containers[0].resources.requests,LIMIT:.spec.template.spec.containers[0].resources.limits'
ln -s ../lab8-stage4/k6 k6
cp ../lab8-stage4/fixed/shop.js .
sed 's/trial=fixed/trial=tuned/' ../lab8-stage4/fixed/run.sh > run.sh
bash run.sh smoke
bash run.sh baseline
echo VERIFIED
