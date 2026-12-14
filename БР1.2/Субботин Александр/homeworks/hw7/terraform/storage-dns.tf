# --- Object Storage: фото объектов, бэкапы, чанки Loki ---
resource "yandex_iam_service_account" "storage" {
  name = "${var.env}-storage"
}

resource "yandex_resourcemanager_folder_iam_member" "storage_editor" {
  folder_id = var.folder_id
  role      = "storage.editor"
  member    = "serviceAccount:${yandex_iam_service_account.storage.id}"
}

resource "yandex_iam_service_account_static_access_key" "storage" {
  service_account_id = yandex_iam_service_account.storage.id
  description        = "S3-ключ для приложения и Loki"
}

resource "yandex_storage_bucket" "media" {
  bucket     = "${var.env}-media"
  access_key = yandex_iam_service_account_static_access_key.storage.access_key
  secret_key = yandex_iam_service_account_static_access_key.storage.secret_key
  max_size   = 10737418240 # 10 ГБ

  versioning {
    enabled = true
  }
}

resource "yandex_storage_bucket" "logs" {
  bucket     = "${var.env}-loki"
  access_key = yandex_iam_service_account_static_access_key.storage.access_key
  secret_key = yandex_iam_service_account_static_access_key.storage.secret_key

  lifecycle_rule {
    id      = "expire-logs"
    enabled = true
    expiration {
      days = 14
    }
  }
}

# --- Cloud DNS: зона rental.zzisst.space делегируется у регистратора NS-записями ---
resource "yandex_dns_zone" "app" {
  name   = "${var.env}-zone"
  zone   = "${var.domain}."
  public = true
}

resource "yandex_dns_recordset" "app" {
  zone_id = yandex_dns_zone.app.id
  name    = "${var.domain}."
  type    = "A"
  ttl     = 300
  data    = [yandex_vpc_address.ingress.external_ipv4_address[0].address]
}

# --- Lockbox: секреты приложения (JWT, пароли БД, DSN Sentry); в кластер — через External Secrets ---
resource "yandex_lockbox_secret" "app" {
  name = "${var.env}-app-secrets"
}
