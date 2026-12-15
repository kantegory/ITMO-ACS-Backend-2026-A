#!/usr/bin/python3
"""Kubelet image credential provider for the registry attached to this node."""

import json
import os
import sys
from urllib.request import ProxyHandler, Request, build_opener


def main():
    request = json.load(sys.stdin)
    registry = "cr.yandex/" + os.environ["YC_REGISTRY_ID"]
    if not request["image"].startswith(registry + "/recipehub-"):
        raise ValueError("Unexpected image for the RecipeHub registry")

    metadata = Request(
        "http://169.254.169.254/computeMetadata/v1/instance/service-accounts/default/token",
        headers={"Metadata-Flavor": "Google"},
    )
    with build_opener(ProxyHandler({})).open(metadata, timeout=5) as response:
        iam = json.load(response)

    # Only kubelet reads this reply. Refresh before the VM account token expires.
    json.dump({
        "kind": "CredentialProviderResponse",
        "apiVersion": "credentialprovider.kubelet.k8s.io/v1",
        "cacheKeyType": "Registry",
        "cacheDuration": f"{max(0, min(600, int(iam['expires_in']) - 60))}s",
        "auth": {registry: {"username": "iam", "password": iam["access_token"]}},
    }, sys.stdout)


if __name__ == "__main__":
    main()
