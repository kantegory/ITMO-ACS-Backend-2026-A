terraform {
  required_version = ">= 1.11.0"
  required_providers {
    yandex = {
      source  = "yandex-cloud/yandex"
      version = "0.268.0"
    }
  }
}

data "terraform_remote_state" "base" {
  backend = "local"
  config  = { path = "../base/terraform.tfstate" }
}

locals {
  base    = data.terraform_remote_state.base.outputs
  network = local.base.network_id
  zones   = ["ru-central1-a", "ru-central1-b", "ru-central1-d"]
  pods    = "10.112.0.0/16"
  svc     = "10.113.0.0/16"
}

provider "yandex" {
  folder_id = local.base.folder_id
}

variable "admin_cidr" {
  type = string
  validation {
    condition     = can(cidrnetmask(var.admin_cidr)) && endswith(var.admin_cidr, "/32")
    error_message = "Нужен внешний адрес администратора с маской /32."
  }
}

variable "passwords" {
  type      = object({ auth = string, restaurant = string, booking = string, producer = string, consumer = string })
  ephemeral = true
  sensitive = true
  validation {
    condition     = alltrue([for p in values(var.passwords) : can(regex("^[a-zA-Z0-9_-]{24,63}$", p))])
    error_message = "Пароли должны содержать от 24 до 63 символов из набора A-Z, a-z, 0-9, _ и -."
  }
}

variable "password_version" {
  type    = number
  default = 1
}

resource "yandex_cloudregistry_registry" "images" {
  folder_id = local.base.folder_id
  name      = "booking"
  kind      = "DOCKER"
  type      = "LOCAL"
}

output "registry" { value = "registry.yandexcloud.net/${yandex_cloudregistry_registry.images.id}" }
output "cluster_id" { value = yandex_kubernetes_cluster.booking.id }
output "db_host" { value = "c-${yandex_mdb_postgresql_cluster.pg.id}.rw.mdb.yandexcloud.net" }
output "brokers" {
  value = join(",", sort([for h in yandex_mdb_kafka_cluster.kafka.host : "${h.name}:9091"]))
}
