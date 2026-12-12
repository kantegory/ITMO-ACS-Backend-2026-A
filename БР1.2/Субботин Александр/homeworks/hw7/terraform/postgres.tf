# Managed PostgreSQL: один кластер, отдельная БД и пользователь на каждый сервис
# (database-per-service на уровне логической изоляции). Два хоста в разных зонах:
# при отказе мастера сервис переключает реплику автоматически.
resource "yandex_mdb_postgresql_cluster" "main" {
  name                = "${var.env}-pg"
  environment         = "PRODUCTION"
  network_id          = yandex_vpc_network.main.id
  security_group_ids  = [yandex_vpc_security_group.db.id]
  deletion_protection = true

  config {
    version = "16"
    resources {
      resource_preset_id = var.pg_resource_preset
      disk_type_id       = "network-ssd"
      disk_size          = var.pg_disk_gb
    }
    backup_window_start {
      hours   = 1
      minutes = 0
    }
    backup_retain_period_days = 7
    pooler_config {
      pooler_pool_discard = false
      pooling_mode        = "TRANSACTION"
    }
  }

  host {
    zone      = var.zones[0]
    subnet_id = yandex_vpc_subnet.private[var.zones[0]].id
  }
  host {
    zone      = var.zones[1]
    subnet_id = yandex_vpc_subnet.private[var.zones[1]].id
  }

  maintenance_window {
    type = "WEEKLY"
    day  = "SUN"
    hour = 3
  }
}

resource "yandex_mdb_postgresql_user" "svc" {
  for_each = var.databases

  cluster_id = yandex_mdb_postgresql_cluster.main.id
  name       = each.value
  password   = var.pg_passwords[each.value]
  conn_limit = 50
}

resource "yandex_mdb_postgresql_database" "svc" {
  for_each = var.databases

  cluster_id = yandex_mdb_postgresql_cluster.main.id
  name       = each.key
  owner      = yandex_mdb_postgresql_user.svc[each.key].name

  extension {
    name = "uuid-ossp"
  }
}
