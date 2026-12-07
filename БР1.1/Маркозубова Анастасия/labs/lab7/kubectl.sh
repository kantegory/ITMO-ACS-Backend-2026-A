#!/usr/bin/env bash
k() {
  sudo -n docker exec -i k3d-lab7-server-0 kubectl "$@"
}
