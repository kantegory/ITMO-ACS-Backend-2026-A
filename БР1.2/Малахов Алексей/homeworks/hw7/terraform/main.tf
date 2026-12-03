terraform {
  required_version = ">= 1.6"

  required_providers {
    yandex = {
      source  = "yandex-cloud/yandex"
      version = "~> 0.140"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }

  # state в Object Storage (бакет создаётся один раз вручную)
  # backend "s3" {
  #   endpoints = { s3 = "https://storage.yandexcloud.net" }
  #   bucket    = "rental-tfstate"
  #   key       = "rental/terraform.tfstate"
  #   region    = "ru-central1"
  #   skip_region_validation      = true
  #   skip_credentials_validation = true
  #   skip_requesting_account_id  = true
  #   skip_s3_checksum            = true
  # }
}

provider "yandex" {
  cloud_id  = var.cloud_id
  folder_id = var.folder_id
  zone      = var.zones[0]
}

locals {
  # прод: 3 зоны; ЛР7 (ha = false): одна зона
  zones = var.ha ? var.zones : [var.zones[0]]

  services = {
    auth       = "auth-service"
    users      = "user-service"
    properties = "property-service"
    rentals    = "rental-service"
    messaging  = "messaging-service"
    reviews    = "review-service"
  }
}
