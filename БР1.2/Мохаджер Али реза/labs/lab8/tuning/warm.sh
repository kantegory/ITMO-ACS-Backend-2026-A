#!/usr/bin/env bash
set -euo pipefail
cd ~/lab8-stage5
mkdir warm
cd warm
ln -s ../k6 k6
cp ../shop.js .
sed 's/trial=tuned/trial=warm/' ../run.sh > run.sh
bash run.sh smoke
bash run.sh baseline
