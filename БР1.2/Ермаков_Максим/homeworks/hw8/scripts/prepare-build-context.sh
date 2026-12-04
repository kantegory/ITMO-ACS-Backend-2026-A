#!/usr/bin/env bash
# Copy only the files needed to build the Lab 7 image.
set -euo pipefail

if [[ $# != 2 ]]; then
  printf 'Usage: %s REPOSITORY NEW_CONTEXT_DIRECTORY\n' "$0" >&2
  exit 1
fi

app="$1/БР1.2/Ермаков_Максим/labs/lab4"
dependencies="$1/БР1.2/Ермаков_Максим/labs/lab7/dependencies"
context=$2

mkdir -- "$context"
mkdir -- "$context/scripts"
cp -- "$app/docker/Dockerfile.gateway" "$context/Dockerfile"
cp -- "$app/tsconfig.json" "$context/"
cp -- "$app/scripts/smoke-test.mjs" "$context/scripts/"
cp -- "$dependencies/package.json" "$dependencies/package-lock.json" "$context/"
cp -R -- "$app/src" "$context/"
