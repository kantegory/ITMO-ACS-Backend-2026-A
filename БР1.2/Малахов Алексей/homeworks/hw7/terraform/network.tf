resource "yandex_vpc_network" "rental" {
  name = "rental-vpc"
}

resource "yandex_vpc_subnet" "zone" {
  for_each       = toset(local.zones)
  name           = "rental-${each.key}"
  zone           = each.key
  network_id     = yandex_vpc_network.rental.id
  v4_cidr_blocks = [var.subnets[each.key]]
}

# статический IP для ingress-nginx (Service type=LoadBalancer, loadBalancerIP)
resource "yandex_vpc_address" "ingress" {
  name = "rental-ingress"
  external_ipv4_address {
    zone_id = var.zones[0]
  }
}

# мастер и ноды: внутрикластерный трафик и healthcheck-и балансировщика
resource "yandex_vpc_security_group" "k8s_main" {
  name       = "sg-k8s-main"
  network_id = yandex_vpc_network.rental.id

  ingress {
    description       = "мастер <-> ноды, ноды <-> ноды"
    protocol          = "ANY"
    predefined_target = "self_security_group"
    from_port         = 0
    to_port           = 65535
  }

  ingress {
    description    = "поды и сервисы"
    protocol       = "ANY"
    v4_cidr_blocks = [var.pod_cidr, var.service_cidr]
    from_port      = 0
    to_port        = 65535
  }

  ingress {
    description       = "healthcheck-и Network Load Balancer"
    protocol          = "TCP"
    predefined_target = "loadbalancer_healthchecks"
    from_port         = 0
    to_port           = 65535
  }

  ingress {
    description    = "ICMP внутри VPC"
    protocol       = "ICMP"
    v4_cidr_blocks = values(var.subnets)
  }

  egress {
    description    = "весь исходящий"
    protocol       = "ANY"
    v4_cidr_blocks = ["0.0.0.0/0"]
    from_port      = 0
    to_port        = 65535
  }
}

# ноды: NodePort для NLB
resource "yandex_vpc_security_group" "k8s_public" {
  name       = "sg-k8s-public"
  network_id = yandex_vpc_network.rental.id

  ingress {
    description    = "NodePort (ingress-nginx за NLB)"
    protocol       = "TCP"
    v4_cidr_blocks = ["0.0.0.0/0"]
    from_port      = 30000
    to_port        = 32767
  }
}

# мастер: API Kubernetes для администратора и CI
resource "yandex_vpc_security_group" "k8s_api" {
  name       = "sg-k8s-api"
  network_id = yandex_vpc_network.rental.id

  ingress {
    protocol       = "TCP"
    port           = 443
    v4_cidr_blocks = var.admin_cidrs
  }

  ingress {
    protocol       = "TCP"
    port           = 6443
    v4_cidr_blocks = var.admin_cidrs
  }
}

# PostgreSQL: только из подсетей нод и подов
resource "yandex_vpc_security_group" "postgres" {
  name       = "sg-postgres"
  network_id = yandex_vpc_network.rental.id

  ingress {
    description    = "PostgreSQL (pgbouncer)"
    protocol       = "TCP"
    port           = 6432
    v4_cidr_blocks = concat(values(var.subnets), [var.pod_cidr])
  }
}
