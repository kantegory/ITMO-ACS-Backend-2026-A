"""Checks that deliberately restart components on the disposable local cluster."""
import json
import subprocess
import time


def kubectl(*args):
    return subprocess.check_output(["kubectl", "-n", "recipes", *args], text=True).strip()


def require_local_cluster():
    if kubectl("config", "current-context") != "k3d-itmo-lr7":
        raise RuntimeError("The recovery test requires the local k3d-itmo-lr7 context")


def counters():
    code = """
import base64, json, os, urllib.request
req = urllib.request.Request('http://127.0.0.1:15672/api/queues/%2F/interaction.recipe-deleted')
credentials = 'recipes:' + os.environ['RABBITMQ_DEFAULT_PASS']
req.add_header('Authorization', 'Basic ' + base64.b64encode(credentials.encode()).decode())
with urllib.request.urlopen(req, timeout=5) as response:
    stats = json.load(response).get('message_stats', {})
print(json.dumps([stats.get('deliver', 0), stats.get('ack', 0)]))
"""
    return json.loads(kubectl("exec", "rabbitmq-0", "--", "python3", "-c", code))


def likes(recipe_id):
    sql = f"SELECT count(*) FROM recipe_likes WHERE recipe_id = {int(recipe_id)}"
    return int(kubectl("exec", "interaction-db-0", "--", "psql", "-U",
                       "interaction_db", "-Atc", sql))


def verify_delivery(recipe_id, before):
    for _ in range(20):
        after = counters()
        if all(new > old for old, new in zip(before, after)) and likes(recipe_id) == 0:
            print(f"recipe {recipe_id}: queue deliver/ack {before} -> {after}, likes 1 -> 0")
            return
        time.sleep(2)
    raise RuntimeError("Queue delivery, acknowledgment or database cleanup not observed")


def replace_ready_pod(app):
    def identity():
        return kubectl("get", "pod", "-l", "app=" + app, "-o",
                       "jsonpath={.items[0].metadata.name}{' '}{.items[0].metadata.uid}").split()
    old_name, old_uid = identity()
    kubectl("delete", "pod", old_name, "--timeout=120s")
    kubectl("rollout", "status", ("sts/" if app.endswith("-db") else "deploy/") + app,
            "--timeout=180s")
    kubectl("wait", "--for=condition=Ready", "pod", "-l", "app=" + app, "--timeout=180s")
    new_name, new_uid = identity()
    assert new_uid != old_uid
    print(f"{app}: {old_name} ({old_uid}) -> {new_name} ({new_uid}), Ready")
