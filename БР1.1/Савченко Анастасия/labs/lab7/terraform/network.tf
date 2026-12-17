resource "yandex_vpc_network" "app" {
  name = "restaurant-booking-net"
}

resource "yandex_vpc_gateway" "nat" {
  name = "restaurant-booking-nat"
  shared_egress_gateway {}
}

resource "yandex_vpc_route_table" "nat" {
  name       = "restaurant-booking-rt"
  network_id = yandex_vpc_network.app.id

  static_route {
    destination_prefix = "0.0.0.0/0"
    gateway_id         = yandex_vpc_gateway.nat.id
  }
}

resource "yandex_vpc_subnet" "private" {
  count          = length(var.zones)
  name           = "private-${var.zones[count.index]}"
  zone           = var.zones[count.index]
  network_id     = yandex_vpc_network.app.id
  v4_cidr_blocks = ["10.10.${count.index + 1}.0/24"]
  route_table_id = yandex_vpc_route_table.nat.id
}

resource "yandex_vpc_address" "ingress" {
  name = "restaurant-booking-ingress"

  external_ipv4_address {
    zone_id = var.zones[0]
  }
}

resource "yandex_vpc_security_group" "k8s_main" {
  name       = "k8s-main"
  network_id = yandex_vpc_network.app.id

  ingress {
    description       = "Проверки балансировщика"
    protocol          = "TCP"
    predefined_target = "loadbalancer_healthchecks"
    from_port         = 0
    to_port           = 65535
  }

  ingress {
    description       = "Мастер и ноды внутри группы"
    protocol          = "ANY"
    predefined_target = "self_security_group"
    from_port         = 0
    to_port           = 65535
  }

  ingress {
    description    = "Поды и сервисы кластера"
    protocol       = "ANY"
    v4_cidr_blocks = ["10.112.0.0/16", "10.96.0.0/16"]
    from_port      = 0
    to_port        = 65535
  }

  ingress {
    description    = "ICMP из подсетей"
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

resource "yandex_vpc_security_group" "k8s_public" {
  name       = "k8s-public-services"
  network_id = yandex_vpc_network.app.id

  ingress {
    description    = "NodePort для ingress-nginx"
    protocol       = "TCP"
    v4_cidr_blocks = ["0.0.0.0/0"]
    from_port      = 30000
    to_port        = 32767
  }
}

resource "yandex_vpc_security_group" "k8s_api" {
  name       = "k8s-master-api"
  network_id = yandex_vpc_network.app.id

  ingress {
    description    = "kubectl"
    protocol       = "TCP"
    v4_cidr_blocks = ["0.0.0.0/0"]
    port           = 443
  }

  ingress {
    description    = "kubectl"
    protocol       = "TCP"
    v4_cidr_blocks = ["0.0.0.0/0"]
    port           = 6443
  }
}

resource "yandex_vpc_security_group" "postgres" {
  name       = "postgres"
  network_id = yandex_vpc_network.app.id

  ingress {
    description    = "PostgreSQL только из подсетей кластера"
    protocol       = "TCP"
    v4_cidr_blocks = ["10.10.0.0/16"]
    port           = 6432
  }
}
