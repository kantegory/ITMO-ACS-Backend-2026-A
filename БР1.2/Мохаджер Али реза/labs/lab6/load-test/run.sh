#!/bin/sh
set -eu
cd "$(dirname "$0")"
image=grafana/k6@sha256:3d8e5c7f1d53ec59408c2ffbd9943602a0985ffcbd4a2430ec00f3ffca89796e
docker run --rm "$image" version
date +%s > start.time
docker run --rm -i --network carpetshop_default "$image" run --quiet - < catalog.js
date +%s > end.time
