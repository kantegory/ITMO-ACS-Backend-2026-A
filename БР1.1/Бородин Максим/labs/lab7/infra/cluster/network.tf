resource "yandex_vpc_gateway" "nat" {
  name = "booking-nat"
  shared_egress_gateway {}
}

resource "yandex_vpc_route_table" "private" {
  name       = "booking-private"
  network_id = local.network
  static_route {
    destination_prefix = "0.0.0.0/0"
    gateway_id         = yandex_vpc_gateway.nat.id
  }
}

resource "yandex_vpc_subnet" "private" {
  for_each       = toset(local.zones)
  network_id     = local.network
  name           = "booking-${trimprefix(each.key, "ru-central1-")}"
  zone           = each.key
  v4_cidr_blocks = ["10.10.${index(local.zones, each.key) + 1}.0/24"]
  route_table_id = yandex_vpc_route_table.private.id
}

resource "yandex_vpc_security_group" "cluster" {
  name       = "booking-internal"
  network_id = local.network
  ingress {
    protocol          = "ANY"
    predefined_target = "self_security_group"
  }
  ingress {
    protocol       = "ANY"
    v4_cidr_blocks = [local.pods, local.svc]
  }
  ingress {
    protocol       = "ICMP"
    v4_cidr_blocks = ["10.10.0.0/16"]
  }
  ingress {
    protocol          = "TCP"
    predefined_target = "loadbalancer_healthchecks"
  }
  egress {
    protocol       = "ANY"
    v4_cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "yandex_vpc_security_group" "api" {
  name       = "booking-api"
  network_id = local.network
  dynamic "ingress" {
    for_each = [443, 6443]
    content {
      protocol       = "TCP"
      port           = ingress.value
      v4_cidr_blocks = [var.admin_cidr, "${local.base.vm_private_ip}/32"]
    }
  }
}

resource "yandex_vpc_security_group" "nodes" {
  name       = "booking-ingress"
  network_id = local.network
  dynamic "ingress" {
    for_each = [30080, 30443]
    content {
      protocol       = "TCP"
      port           = ingress.value
      v4_cidr_blocks = ["0.0.0.0/0"]
    }
  }
}

resource "yandex_vpc_security_group" "data" {
  for_each   = { pg = 6432, kafka = 9091 }
  name       = "booking-${each.key}"
  network_id = local.network
  ingress {
    protocol          = "TCP"
    port              = each.value
    security_group_id = yandex_vpc_security_group.nodes.id
  }
  ingress {
    protocol       = "TCP"
    port           = each.value
    v4_cidr_blocks = [local.pods]
  }
}
