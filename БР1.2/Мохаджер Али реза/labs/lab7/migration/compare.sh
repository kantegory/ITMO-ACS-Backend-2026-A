#!/usr/bin/env bash
set -euo pipefail
k(){ sudo kubectl -n carpetshop "$@"; }
digest(){ sed -E '/^\\(un)?restrict /d;/^--/d' | sha256sum |cut -d' ' -f1; }
for n in identity catalog cart order review;do
 args=(pg_dump -U postgres --data-only --no-owner --no-acl "${n}_db")
 a=$(docker exec carpetshop-db-1 "${args[@]}" | digest)
 b=$(k exec db-0 -- "${args[@]}" | digest)
 test "$a" = "$b" || { echo "Mismatch $n";exit 1; }
 echo "$n data and sequences match"
done
for q in 'docker exec carpetshop-rabbitmq-1' 'k exec rabbitmq-0 --';do
 $q rabbitmqctl list_queues name messages | grep -E '^cart.order-events[[:space:]]+0$'
done
