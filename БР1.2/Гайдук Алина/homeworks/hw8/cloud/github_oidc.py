"""Create a temporary kubeconfig and provide GitHub OIDC credentials to client-go."""

from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import sys
from urllib.request import Request, urlopen


def credential():
    url = os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"]
    request = Request(
        url + ("&" if "?" in url else "?") + "audience=recipehub-hw8-k3s",
        headers={"Authorization": "Bearer " + os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"]},
    )
    with urlopen(request, timeout=15) as response:
        token = json.load(response)["value"]
    # Re-request before the five-minute token lifetime, including during long Helm waits.
    expires = datetime.now(timezone.utc) + timedelta(minutes=3)
    return {
        "apiVersion": "client.authentication.k8s.io/v1",
        "kind": "ExecCredential",
        "status": {"token": token, "expirationTimestamp": expires.strftime("%Y-%m-%dT%H:%M:%SZ")},
    }


def config():
    namespace = os.environ["KUBE_NAMESPACE"]
    server = os.environ["KUBE_SERVER"]
    ca = os.environ["KUBE_CA_B64"]
    if not server.startswith("https://") or not ca or namespace != "recipehub-hw8":
        raise ValueError("Check KUBE_SERVER, KUBE_CA_B64 and KUBE_NAMESPACE in recipehub-cloud")
    return {
        "apiVersion": "v1",
        "kind": "Config",
        "clusters": [{"name": "k3s", "cluster": {
            "server": server, "certificate-authority-data": ca,
        }}],
        "contexts": [{"name": namespace, "context": {
            "cluster": "k3s", "namespace": namespace, "user": "actions",
        }}],
        "current-context": namespace,
        "users": [{"name": "actions", "user": {"exec": {
            "apiVersion": "client.authentication.k8s.io/v1",
            "interactiveMode": "Never",
            "command": sys.executable,
            "args": [str(Path(__file__).resolve()), "--credential"],
        }}}],
    }


if __name__ == "__main__":
    if sys.argv[1:] == ["--credential"] and "KUBERNETES_EXEC_INFO" in os.environ:
        json.dump(credential(), sys.stdout)
    elif len(sys.argv) == 1:
        os.umask(0o077)
        with Path(os.environ["KUBECONFIG"]).open("x", encoding="utf-8") as file:
            json.dump(config(), file)
    else:
        sys.exit("Run without arguments to create the CI kubeconfig")
