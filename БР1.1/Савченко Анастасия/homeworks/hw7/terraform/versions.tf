terraform {
  required_version = "= 1.9.8"

  required_providers {
    yandex = {
      source  = "yandex-cloud/yandex"
      version = "= 0.261.0"
    }
  }
}

provider "yandex" {
  cloud_id                 = var.cloud_id
  folder_id                = var.folder_id
  service_account_key_file = var.sa_key_file
  zone                     = "ru-central1-a"
}
