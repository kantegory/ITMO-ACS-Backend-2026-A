#!/usr/bin/env python3
"""Add only the Grafana location to the existing br-lab4 HTTPS site."""

from pathlib import Path
import subprocess

site = Path("/etc/nginx/sites-available/br-lab4.conf")
snippet = Path("/etc/nginx/snippets/br-lab4-grafana.conf")
source = Path("/opt/br-lab4/deploy/nginx-grafana.conf")
include = "    include /etc/nginx/snippets/br-lab4-grafana.conf;\n"
anchor = "    location / {\n"

old_site = site.read_bytes()
old_snippet = snippet.read_bytes() if snippet.exists() else None
old_text = old_site.decode("utf-8")
if "listen 8443 ssl;" not in old_text or "proxy_pass http://127.0.0.1:13003;" not in old_text:
    raise SystemExit("The existing br-lab4 HTTPS site differs from the expected API proxy")
if include not in old_text:
    if old_text.count(anchor) != 1:
        raise SystemExit("Cannot find exactly one API location in br-lab4.conf")
    new_site = old_text.replace(anchor, include + "\n" + anchor, 1).encode("utf-8")
else:
    new_site = old_site
new_snippet = source.read_bytes()

if new_site != old_site or new_snippet != old_snippet:
    try:
        snippet.write_bytes(new_snippet)
        snippet.chmod(0o644)
        if new_site != old_site:
            site.write_bytes(new_site)
        subprocess.run(["nginx", "-t"], check=True)
        subprocess.run(["systemctl", "reload", "nginx"], check=True)
    except Exception:
        site.write_bytes(old_site)
        if old_snippet is None:
            snippet.unlink(missing_ok=True)
        else:
            snippet.write_bytes(old_snippet)
        subprocess.run(["nginx", "-t"], check=False)
        subprocess.run(["systemctl", "reload", "nginx"], check=False)
        raise
else:
    subprocess.run(["nginx", "-t"], check=True)
