import json
import sys
from pathlib import Path

NAMESPACE = "backend-lab7"
SERVICES = ("auth", "profile", "resume", "vacancy", "application", "reference")
PORTS = {name: 8001 + idx for idx, name in enumerate(SERVICES)}
ROOT = Path(__file__).parent

def resource(api, kind, name, **fields):
    return {"apiVersion": api, "kind": kind, "metadata": {"name": name, "namespace": NAMESPACE}, **fields}

def service(name, port, node_port=None):
    spec = {"selector": {"app": name}, "ports": [{"port": port, "targetPort": port}]}
    if node_port:
        spec["type"] = "NodePort"
        spec["ports"][0]["nodePort"] = node_port
    return resource("v1", "Service", name, spec=spec)

def env(values):
    return [{"name": name, "value": str(value)} for name, value in values.items()]

def sources(*items):
    return [{kind: {"name": name}} for kind, name in items]

def pod_spec(name, container, **fields):
    return {"metadata": {"labels": {"app": name}},
            "spec": {"automountServiceAccountToken": False, "containers": [container], **fields}}

def deployment(name, container, **pod_fields):
    return resource("apps/v1", "Deployment", name, spec={
        "replicas": 1, "strategy": {"type": "Recreate"}, "selector": {"matchLabels": {"app": name}},
        "template": pod_spec(name, container, **pod_fields)
    })

def stateful(name, container, **pod_fields):
    return resource("apps/v1", "StatefulSet", name, spec={
        "replicas": 1, "serviceName": name + "-headless", "selector": {"matchLabels": {"app": name}},
        "template": pod_spec(name, container, **pod_fields)
    })

def headless(name, port):
    obj = service(name, port)
    obj["metadata"]["name"] = name + "-headless"
    obj["spec"]["clusterIP"] = "None"
    return obj

def container(name, image, port, cpu, memory, limit, **fields):
    return {"name": name, "image": image, "imagePullPolicy": "IfNotPresent",
            "ports": [{"containerPort": port}], "resources": {
              "requests": {"cpu": cpu, "memory": memory}, "limits": {"memory": limit}}, **fields}

def claim(name, size):
    return resource("v1", "PersistentVolumeClaim", name, spec={
        "accessModes": ["ReadWriteOnce"], "resources": {"requests": {"storage": size}}
    })

def volume(name, kind, value):
    return {"name": name, kind: value}

def mount(name, path):
    return {"name": name, "mountPath": path}

def dependency_objects():
    pg = container("postgres", "postgres:16", 5432, "50m", "96Mi", "256Mi",
        env=env({"POSTGRES_USER": "postgres", "POSTGRES_DB": "postgres",
                 "PGDATA": "/var/lib/postgresql/data/pgdata"}),
        envFrom=sources(("secretRef", "postgres-init-credentials")),
        args=["-c", "shared_buffers=32MB", "-c", "max_connections=60"],
        readinessProbe={"exec": {"command": ["pg_isready", "-h", "127.0.0.1"]}, "periodSeconds": 5},
        volumeMounts=[mount("storage", "/var/lib/postgresql/data"),
                      mount("init", "/docker-entrypoint-initdb.d")])
    rabbit = container("rabbitmq", "rabbitmq:4-management", 5672, "100m", "160Mi", "384Mi",
        env=env({"RABBITMQ_SERVER_ADDITIONAL_ERL_ARGS": "+S 2:2",
                 "RABBITMQ_NODENAME": "rabbit@rabbitmq-0"}),
        envFrom=sources(("secretRef", "rabbitmq-credentials")),
        readinessProbe={"tcpSocket": {"port": 5672}, "periodSeconds": 5},
        volumeMounts=[mount("storage", "/var/lib/rabbitmq")])
    return [
        resource("v1", "ConfigMap", "postgres-init", data={"10-databases.sh": (ROOT / "postgres-init.sh").read_text()}),
        claim("postgres-storage", "2Gi"), service("postgres", 5432), headless("postgres", 5432),
        stateful("postgres", pg, volumes=[volume("storage", "persistentVolumeClaim", {"claimName": "postgres-storage"}),
            volume("init", "configMap", {"name": "postgres-init", "defaultMode": 365})]),
        claim("rabbit-storage", "2Gi"), service("rabbitmq", 5672), headless("rabbitmq", 5672),
        stateful("rabbitmq", rabbit, volumes=[volume("storage", "persistentVolumeClaim", {"claimName": "rabbit-storage"})])
    ]

def app_objects(images):
    config = {"APP_HOST": "0.0.0.0", "DB_HOST": "postgres", "DB_PORT": "5432",
              "DB_RESET_ON_START": "false", "SEED_DEMO_DATA_ON_START": "false",
              "JWT_ACCESS_TOKEN_LIFETIME": "86400"}
    for name in SERVICES:
        config[f"{name.upper()}_SERVICE_URL"] = f"http://{name}-service:{PORTS[name]}/api"
    objs = [resource("v1", "ConfigMap", "backend-config", data=config)]
    for name in SERVICES:
        port = PORTS[name]
        app = name + "-service"
        http = {"httpGet": {"path": "/docs/", "port": port}}
        node = container(app, images[name], port, "50m", "64Mi", "160Mi",
            env=env({"SERVICE_NAME": name, "PUBLIC_BASE_PATH": "/" + name,
                     "APP_PORT": port, "DB_NAME": name + "_db", "DB_USER": name}),
            envFrom=sources(("configMapRef", "backend-config"), ("secretRef", "backend-shared"),
                            ("secretRef", name + "-database")),
            startupProbe={**http, "periodSeconds": 5, "failureThreshold": 30},
            readinessProbe={**http, "periodSeconds": 5},
            livenessProbe={**http, "periodSeconds": 15})
        objs.extend([service(app, port), deployment(app, node)])
    conf = {name: (ROOT / "nginx" / name).read_text() for name in ("default.conf", "index.html")}
    objs.append(resource("v1", "ConfigMap", "nginx-config", data=conf))
    gateway = container("nginx", "nginx:stable-bookworm", 80, "20m", "16Mi", "64Mi",
        volumeMounts=[{"name": "config", "mountPath": "/etc/nginx/conf.d/default.conf", "subPath": "default.conf", "readOnly": True},
                      {"name": "config", "mountPath": "/usr/share/nginx/html/index.html", "subPath": "index.html", "readOnly": True}],
        readinessProbe={"httpGet": {"path": "/", "port": 80}, "periodSeconds": 5})
    objs.extend([service("nginx", 80, 30087),
                 deployment("nginx", gateway, volumes=[volume("config", "configMap", {"name": "nginx-config"})])])
    return objs

if __name__ == "__main__":
    stage = sys.argv[1]
    if stage == "data":
        objects = dependency_objects()
    elif stage == "app":
        images = dict(zip(SERVICES, sys.argv[2:], strict=True))
        objects = app_objects(images)
    else:
        sys.exit("Expected data or app")
    print(json.dumps({"apiVersion": "v1", "kind": "List", "items": objects}))
