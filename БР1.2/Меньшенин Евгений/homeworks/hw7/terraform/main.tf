terraform {
  required_version = ">= 1.6, < 2.0"
  required_providers {
    yandex = {
      source  = "yandex-cloud/yandex"
      version = "~> 0.260.0"
    }
  }
}

# Authentication: YC_TOKEN, YC_CLOUD_ID, YC_FOLDER_ID environment variables.
provider "yandex" {
  zone = var.zone
}

variable "zone" {
  type    = string
  default = "ru-central1-a"
}
variable "admin_cidr" {
  type        = string
  description = "Trusted administrator IPv4 network, normally a /32"
  validation {
    condition     = can(cidrnetmask(var.admin_cidr)) && var.admin_cidr != "0.0.0.0/0"
    error_message = "Provide a restricted IPv4 network for SSH and the Kubernetes API."
  }
}
variable "ssh_public_key" {
  type        = string
  description = "Public key for ubuntu; never pass a private key"
}

resource "yandex_vpc_network" "restaurant" {
  name = "restaurant-labs"
}
resource "yandex_vpc_subnet" "restaurant" {
  name           = "restaurant-labs"
  zone           = var.zone
  network_id     = yandex_vpc_network.restaurant.id
  v4_cidr_blocks = ["10.40.0.0/24"]
}
resource "yandex_vpc_security_group" "restaurant" {
  name       = "restaurant-labs"
  network_id = yandex_vpc_network.restaurant.id
  dynamic "ingress" {
    for_each = toset([22, 6443])
    content {
      protocol       = "TCP"
      port           = ingress.value
      v4_cidr_blocks = [var.admin_cidr]
    }
  }
  dynamic "ingress" {
    for_each = toset([80, 443])
    content {
      protocol       = "TCP"
      port           = ingress.value
      v4_cidr_blocks = ["0.0.0.0/0"]
    }
  }
  ingress {
    protocol          = "ANY"
    predefined_target = "self_security_group"
    from_port         = 0
    to_port           = 65535
  }
  egress {
    protocol       = "ANY"
    v4_cidr_blocks = ["0.0.0.0/0"]
    from_port      = 0
    to_port        = 65535
  }
}
data "yandex_compute_image" "ubuntu" {
  family = "ubuntu-2404-lts"
}
resource "yandex_compute_instance" "restaurant" {
  name        = "restaurant-labs"
  platform_id = "standard-v3"
  resources {
    cores         = 8
    memory        = 32
    core_fraction = 100
  }
  boot_disk {
    initialize_params {
      image_id = data.yandex_compute_image.ubuntu.id
      size     = 100
      type     = "network-ssd"
    }
  }
  network_interface {
    subnet_id          = yandex_vpc_subnet.restaurant.id
    nat                = true
    security_group_ids = [yandex_vpc_security_group.restaurant.id]
  }
  metadata = {
    ssh-keys = "ubuntu:${var.ssh_public_key}"
  }
  labels = { course = "backend-2026", owner = "menshenin" }
}
output "public_ip" {
  value = yandex_compute_instance.restaurant.network_interface[0].nat_ip_address
}
output "ansible_inventory" {
  value = yamlencode({ all = { children = { restaurant = { hosts = {
    restaurant-cloud = {
      ansible_host = yandex_compute_instance.restaurant.network_interface[0].nat_ip_address
      ansible_user = "ubuntu"
    }
  } } } } })
}
