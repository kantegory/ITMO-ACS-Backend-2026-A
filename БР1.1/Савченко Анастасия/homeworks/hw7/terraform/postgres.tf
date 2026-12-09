locals {
  databases = ["auth_db", "restaurant_db", "booking_db"]
}

resource "yandex_mdb_postgresql_cluster" "app" {
  name                = "restaurant-booking-pg"
  environment         = "PRODUCTION"
  network_id          = yandex_vpc_network.app.id
  security_group_ids  = [yandex_vpc_security_group.postgres.id]
  deletion_protection = true

  config {
    version = 17

    resources {
      resource_preset_id = "s3-c2-m8"
      disk_type_id       = "network-ssd"
      disk_size          = 20
    }

    backup_retain_period_days = 7

    backup_window_start {
      hours   = 2
      minutes = 0
    }
  }

  host {
    zone      = var.zones[0]
    subnet_id = yandex_vpc_subnet.private[0].id
  }

  host {
    zone      = var.zones[1]
    subnet_id = yandex_vpc_subnet.private[1].id
  }

  maintenance_window {
    type = "WEEKLY"
    day  = "SUN"
    hour = 4
  }
}

resource "yandex_mdb_postgresql_user" "app" {
  cluster_id = yandex_mdb_postgresql_cluster.app.id
  name       = "app"
  password   = var.db_password
  conn_limit = 50
}

resource "yandex_mdb_postgresql_database" "db" {
  for_each   = toset(local.databases)
  cluster_id = yandex_mdb_postgresql_cluster.app.id
  name       = each.value
  owner      = yandex_mdb_postgresql_user.app.name
}
