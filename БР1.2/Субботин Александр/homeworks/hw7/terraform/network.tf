# --- VPC: одна сеть, по подсети на зону; ноды и БД без публичных адресов ---
resource "yandex_vpc_network" "main" {
  name = "${var.env}-net"
}

# исходящий интернет для нод (pull образов, внешние API) — через NAT-шлюз
resource "yandex_vpc_gateway" "nat" {
  name = "${var.env}-nat"
  shared_egress_gateway {}
}

resource "yandex_vpc_route_table" "private" {
  name       = "${var.env}-rt"
  network_id = yandex_vpc_network.main.id

  static_route {
    destination_prefix = "0.0.0.0/0"
    gateway_id         = yandex_vpc_gateway.nat.id
  }
}

locals {
  subnet_cidrs = {
    "ru-central1-a" = "10.10.1.0/24"
    "ru-central1-b" = "10.10.2.0/24"
    "ru-central1-d" = "10.10.3.0/24"
  }
}

resource "yandex_vpc_subnet" "private" {
  for_each = toset(var.zones)

  name           = "${var.env}-${each.key}"
  zone           = each.key
  network_id     = yandex_vpc_network.main.id
  v4_cidr_blocks = [local.subnet_cidrs[each.key]]
  route_table_id = yandex_vpc_route_table.private.id
}

# статический публичный IP для Ingress (балансировщик ingress-nginx), на него — DNS
resource "yandex_vpc_address" "ingress" {
  name = "${var.env}-ingress-ip"

  external_ipv4_address {
    zone_id = var.zones[0]
  }
}

# --- Security groups ---
# кластер: служебный трафик мастера и нод, проверки здоровья балансировщика
resource "yandex_vpc_security_group" "k8s_main" {
  name       = "${var.env}-k8s-main"
  network_id = yandex_vpc_network.main.id

  ingress {
    description       = "Проверки здоровья сетевого балансировщика"
    protocol          = "TCP"
    predefined_target = "loadbalancer_healthchecks"
    from_port         = 0
    to_port           = 65535
  }
  ingress {
    description       = "Трафик внутри группы (мастер <-> ноды)"
    protocol          = "ANY"
    predefined_target = "self_security_group"
    from_port         = 0
    to_port           = 65535
  }
  ingress {
    description    = "Pod-to-pod и service CIDR"
    protocol       = "ANY"
    v4_cidr_blocks = ["10.112.0.0/16", "10.96.0.0/16"]
    from_port      = 0
    to_port        = 65535
  }
  ingress {
    description    = "ICMP для диагностики внутри VPC"
    protocol       = "ICMP"
    v4_cidr_blocks = ["10.10.0.0/16"]
  }
  egress {
    description    = "Исходящий трафик"
    protocol       = "ANY"
    v4_cidr_blocks = ["0.0.0.0/0"]
    from_port      = 0
    to_port        = 65535
  }
}

# публичный вход: только 80/443 на ноды через NodePort балансировщика ingress
resource "yandex_vpc_security_group" "k8s_public" {
  name       = "${var.env}-k8s-public"
  network_id = yandex_vpc_network.main.id

  ingress {
    description    = "HTTP/HTTPS к ingress-nginx (NodePort)"
    protocol       = "TCP"
    v4_cidr_blocks = ["0.0.0.0/0"]
    from_port      = 30000
    to_port        = 32767
  }
}

# API Kubernetes — только с доверенных адресов (CI, администратор)
resource "yandex_vpc_security_group" "k8s_api" {
  name       = "${var.env}-k8s-api"
  network_id = yandex_vpc_network.main.id

  ingress {
    description    = "kubectl / CI"
    protocol       = "TCP"
    v4_cidr_blocks = ["0.0.0.0/0"] # в проде — адреса CI-раннеров/VPN администратора
    port           = 443
  }
}

# Managed PostgreSQL: 6432 (Odyssey) только из подсетей кластера
resource "yandex_vpc_security_group" "db" {
  name       = "${var.env}-db"
  network_id = yandex_vpc_network.main.id

  ingress {
    description    = "PostgreSQL из подсетей нод"
    protocol       = "TCP"
    v4_cidr_blocks = values(local.subnet_cidrs)
    port           = 6432
  }
}
