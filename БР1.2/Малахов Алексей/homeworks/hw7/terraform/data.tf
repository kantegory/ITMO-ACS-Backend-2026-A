resource "yandex_container_registry" "rental" {
  name = "rental"
}

# --- PostgreSQL: один кластер, отдельная БД и пользователь на сервис ---

resource "yandex_mdb_postgresql_cluster" "rental" {
  name                = "rental-pg"
  environment         = "PRODUCTION"
  network_id          = yandex_vpc_network.rental.id
  security_group_ids  = [yandex_vpc_security_group.postgres.id]
  deletion_protection = var.ha

  config {
    version = 16

    resources {
      resource_preset_id = var.pg_preset
      disk_type_id       = "network-ssd"
      disk_size          = 20
    }

    backup_window_start {
      hours   = 0 # 03:00 МСК
      minutes = 0
    }
    backup_retain_period_days = 7
  }

  # прод: мастер + реплика в разных зонах; ЛР7: один хост
  dynamic "host" {
    for_each = var.ha ? slice(local.zones, 0, 2) : local.zones
    content {
      zone      = host.value
      subnet_id = yandex_vpc_subnet.zone[host.value].id
    }
  }

  maintenance_window {
    type = "WEEKLY"
    day  = "SUN"
    hour = 2
  }
}

resource "random_password" "db" {
  for_each = local.services
  length   = 32
  special  = false
}

resource "yandex_mdb_postgresql_user" "svc" {
  for_each   = local.services
  cluster_id = yandex_mdb_postgresql_cluster.rental.id
  name       = each.key
  password   = random_password.db[each.key].result
  conn_limit = 20
}

resource "yandex_mdb_postgresql_database" "svc" {
  for_each   = local.services
  cluster_id = yandex_mdb_postgresql_cluster.rental.id
  name       = each.key
  owner      = yandex_mdb_postgresql_user.svc[each.key].name
}

# --- Object Storage для файлов приложения ---

resource "yandex_iam_service_account" "storage" {
  name = "rental-storage"
}

resource "yandex_resourcemanager_folder_iam_member" "storage" {
  folder_id = var.folder_id
  role      = "storage.editor"
  member    = "serviceAccount:${yandex_iam_service_account.storage.id}"
}

resource "yandex_iam_service_account_static_access_key" "storage" {
  service_account_id = yandex_iam_service_account.storage.id
}

resource "yandex_storage_bucket" "media" {
  bucket     = "rental-media-${var.folder_id}"
  access_key = yandex_iam_service_account_static_access_key.storage.access_key
  secret_key = yandex_iam_service_account_static_access_key.storage.secret_key
  max_size   = 5368709120 # 5 ГБ

  depends_on = [yandex_resourcemanager_folder_iam_member.storage]
}
