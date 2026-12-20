terraform {
  required_version = ">= 1.11.0"
  required_providers {
    yandex = {
      source  = "yandex-cloud/yandex"
      version = "0.268.0"
    }
  }
}

variable "folder_id" { type = string }
variable "ssh_public_key" { type = string }
variable "ssh_cidrs" {
  type = list(string)
  validation {
    condition = length(var.ssh_cidrs) > 0 && alltrue([
      for cidr in var.ssh_cidrs : can(cidrnetmask(cidr)) && !endswith(cidr, "/0")
    ])
    error_message = "Укажите список IPv4-подсетей для SSH."
  }
}

provider "yandex" {
  folder_id = var.folder_id
}

resource "yandex_vpc_network" "booking" {
  name = "booking"
}

resource "yandex_vpc_subnet" "vm" {
  name           = "booking-vm"
  zone           = "ru-central1-a"
  network_id     = yandex_vpc_network.booking.id
  v4_cidr_blocks = ["10.10.4.0/24"]
}

resource "yandex_vpc_security_group" "vm" {
  name       = "booking-vm"
  network_id = yandex_vpc_network.booking.id
  ingress {
    protocol       = "TCP"
    port           = 22
    v4_cidr_blocks = var.ssh_cidrs
  }
  dynamic "ingress" {
    for_each = [80, 443]
    content {
      protocol       = "TCP"
      port           = ingress.value
      v4_cidr_blocks = ["0.0.0.0/0"]
    }
  }
  egress {
    protocol       = "ANY"
    v4_cidr_blocks = ["0.0.0.0/0"]
  }
}

data "yandex_compute_image" "ubuntu" {
  family = "ubuntu-2404-lts"
}

resource "yandex_compute_instance" "vm" {
  name        = "booking-vm"
  platform_id = "standard-v3"
  zone        = yandex_vpc_subnet.vm.zone
  resources {
    cores  = 2
    memory = 8
  }
  boot_disk {
    initialize_params {
      image_id = data.yandex_compute_image.ubuntu.id
      size     = 50
      type     = "network-hdd"
    }
  }
  network_interface {
    subnet_id          = yandex_vpc_subnet.vm.id
    security_group_ids = [yandex_vpc_security_group.vm.id]
    nat                = true
  }
  metadata = {
    ssh-keys = "ubuntu:${trimspace(var.ssh_public_key)}"
  }
}

output "vm_ip" { value = yandex_compute_instance.vm.network_interface[0].nat_ip_address }
output "vm_private_ip" { value = yandex_compute_instance.vm.network_interface[0].ip_address }
output "network_id" { value = yandex_vpc_network.booking.id }
output "folder_id" { value = var.folder_id }
