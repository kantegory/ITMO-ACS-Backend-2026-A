import http.server
import json
import subprocess

def status(kind):
    result = subprocess.run(
        ['kubectl', '--request-timeout=3s', '-n', 'apps', 'get', kind,
         'auth-service', '--ignore-not-found', '-o', 'json'],
        capture_output=True, check=True, timeout=4,
    )
    return json.loads(result.stdout).get('status', {}) if result.stdout else {}

class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != '/metrics':
            self.send_error(404)
            return
        try:
            available = status('deployment').get('availableReplicas', 0)
            hpa = status('hpa')
        except (OSError, ValueError, subprocess.SubprocessError):
            self.send_error(503)
            return
        samples = [f'kube_deployment_status_replicas_available{{namespace="apps",deployment="auth-service"}} {available}']
        if 'desiredReplicas' in hpa:
            samples.append(f'kube_horizontalpodautoscaler_status_desired_replicas{{namespace="apps",horizontalpodautoscaler="auth-service"}} {hpa["desiredReplicas"]}')
        self.send_response(200)
        self.send_header('Content-Type', 'text/plain; version=0.0.4')
        self.end_headers()
        self.wfile.write(('\n'.join(samples) + '\n').encode())

    def log_message(self, *_):
        pass

http.server.ThreadingHTTPServer(('127.0.0.1', 18087), Handler).serve_forever()
