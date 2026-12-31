#!/bin/bash
set -eu
cd /home/ali-ubuntu/lr7
sha256sum -c <<'HASH'
ad6b0a993104a25431e33689048daa021c446e0dbe084da22ab3efe4cea65107  k3s
9bd1081c012605c23abab108706f6b6e6a21901018c7525ae189893dbfe7dc08  k3s-airgap-images-amd64.tar.zst
ed01f89fd977bf20ac1516bbebf8370bf3ddbaa55dac8aba610956a4c78cc00b  install37.sh
HASH
test ! -e /etc/systemd/system/k3s.service
test ! -e /etc/rancher/k3s/config.yaml
install -m 755 k3s /usr/local/bin/k3s
mkdir -p /etc/rancher/k3s /var/lib/rancher/k3s/{server/manifests,agent/images} /etc/systemd/system/k3s.service.d
install -m 600 k3s-airgap-images-amd64.tar.zst /var/lib/rancher/k3s/agent/images/
cat >/etc/rancher/k3s/config.yaml <<'CFG'
disable:
  - servicelb
cluster-cidr: 10.42.0.0/16
service-cidr: 10.43.0.0/16
write-kubeconfig-mode: "0600"
CFG
cat >/var/lib/rancher/k3s/server/manifests/traefik-config.yaml <<'TR'
apiVersion: helm.cattle.io/v1
kind: HelmChartConfig
metadata:
  name: traefik
  namespace: kube-system
spec:
  valuesContent: |-
    service:
      spec:
        type: NodePort
    ports:
      web:
        nodePort: 30080
      websecure:
        expose:
          default: false
TR
cat >/usr/local/sbin/lr7-guard <<'GUARD'
#!/bin/sh
set -eu
for proto in tcp udp;do
 ports=30000:32767,6443,10250,8472
 iptables -t raw -C PREROUTING -i eth0 -d 10.128.0.8 -p "$proto" -m multiport --dports "$ports" -j DROP 2>/dev/null || iptables -t raw -I PREROUTING -i eth0 -d 10.128.0.8 -p "$proto" -m multiport --dports "$ports" -j DROP
done
GUARD
chmod 755 /usr/local/sbin/lr7-guard
cat >/etc/systemd/system/k3s.service.d/guard.conf <<'UNIT'
[Service]
ExecStartPre=/usr/local/sbin/lr7-guard
UNIT
ufw allow in on cni0 from 10.42.0.0/16 to 10.128.0.8 port 6443 proto tcp
ufw allow in on cni0 from 10.42.0.0/16 to 10.128.0.8 port 10250 proto tcp
INSTALL_K3S_SKIP_DOWNLOAD=true INSTALL_K3S_EXEC=server sh install37.sh
k3s kubectl get nodes
