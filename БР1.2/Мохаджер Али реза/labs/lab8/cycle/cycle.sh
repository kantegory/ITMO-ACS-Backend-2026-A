#!/bin/bash
set -eu
l(){ sudo -n kubectl -n carpetshop-lab8 "$@"; }
(
for i in {1..78}; do
 echo "$(date +%s) $(l get hpa catalog-service -o jsonpath='{.status.currentReplicas} {.status.desiredReplicas} {.status.currentMetrics[0].resource.current.averageUtilization}') $(l get deploy catalog-service -o jsonpath='{.status.readyReplicas}')" >> cycle.tsv
 sleep 8
done
) &
bash run.sh smoke || echo "pulse exit $?"
date +%s > pulse.end
if [ "$(l get deploy catalog-service -o jsonpath='{.status.readyReplicas}')" = 2 ] && [ "$(tail -1 smoke.guard|awk '{print $3}')" = 200 ]; then bash run.sh baseline || echo "baseline exit $?";date +%s > baseline.end;fi
