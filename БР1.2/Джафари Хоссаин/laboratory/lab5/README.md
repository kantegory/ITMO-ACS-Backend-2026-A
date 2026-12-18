# Ansible VM provisioning lab

This directory configures the local Ubuntu VM used for the backend course.

## Connection

- VirtualBox networking: NAT
- Host forwarding: `127.0.0.1:2222` -> guest port `22`
- Remote user: `deploy`
- SSH key in WSL: `~/.ssh/backend_monitoring`

## First-time setup in WSL

Open Ubuntu (WSL) and run:

```bash
sudo apt update
sudo apt install -y ansible
mkdir -p ~/.ssh
cp /mnt/c/Users/Hossain/.ssh/backend_monitoring ~/.ssh/backend_monitoring
chmod 600 ~/.ssh/backend_monitoring
cd /mnt/d/ITMO/2026_ITMO_UNIVERSITY/7-sem/backend/ansible-lab
ansible-galaxy collection install -r requirements.yml
```

Accept the SSH host key once:

```bash
ssh -i ~/.ssh/backend_monitoring -p 2222 deploy@127.0.0.1
```

## Run

Test connectivity:

```bash
ansible all -i inventory/hosts.yml -m ping
```

Check the playbook without changing the VM:

```bash
ansible-playbook -i inventory/hosts.yml site.yml --check --ask-become-pass
```

Apply the configuration:

```bash
ansible-playbook -i inventory/hosts.yml site.yml --ask-become-pass
```

The become password is the Linux password of the `deploy` user. The playbook is
idempotent and can be run repeatedly.

After the first successful run, reconnect over SSH so the new `docker` group
membership is applied, then verify:

```bash
docker --version
docker compose version
docker run --rm hello-world
```

The same playbook also starts a resource-limited monitoring foundation:
Prometheus, node-exporter, cAdvisor, Loki, Grafana Alloy, and Grafana. Metrics
are retained for three days with a 1 GB Prometheus size limit.
