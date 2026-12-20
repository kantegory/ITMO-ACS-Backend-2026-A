resource "yandex_mdb_postgresql_cluster" "pg" {
  name               = "booking-pg"
  environment        = "PRODUCTION"
  network_id         = local.network
  security_group_ids = [yandex_vpc_security_group.data["pg"].id]

  config {
    version                   = 16
    backup_retain_period_days = 7
    resources {
      resource_preset_id = "c3-c2-m4"
      disk_type_id       = "network-ssd"
      disk_size          = 10
    }
  }
  host {
    zone             = local.zones[1]
    subnet_id        = yandex_vpc_subnet.private[local.zones[1]].id
    assign_public_ip = false
  }
}

resource "yandex_mdb_postgresql_user" "app" {
  for_each            = toset(["auth", "restaurant", "booking"])
  cluster_id          = yandex_mdb_postgresql_cluster.pg.id
  name                = each.key
  password_wo         = var.passwords[each.key]
  password_wo_version = var.password_version
  settings            = { pool_mode = "session" }
}

resource "yandex_mdb_postgresql_database" "app" {
  for_each   = yandex_mdb_postgresql_user.app
  cluster_id = yandex_mdb_postgresql_cluster.pg.id
  name       = "${each.key}_db"
  owner      = each.value.name
}

resource "yandex_mdb_kafka_cluster" "kafka" {
  name               = "booking-kafka"
  environment        = "PRODUCTION"
  network_id         = local.network
  security_group_ids = [yandex_vpc_security_group.data["kafka"].id]
  subnet_ids         = [for subnet in yandex_vpc_subnet.private : subnet.id]

  config {
    version          = "3.9"
    brokers_count    = 1
    zones            = local.zones
    assign_public_ip = false
    kafka {
      resources {
        resource_preset_id = "b3-c1-m4"
        disk_type_id       = "network-ssd"
        disk_size          = 10
      }
      kafka_config {
        auto_create_topics_enable = false
        sasl_enabled_mechanisms   = ["SASL_MECHANISM_SCRAM_SHA_512"]
      }
    }
  }
}

resource "yandex_mdb_kafka_topic" "bookings" {
  cluster_id         = yandex_mdb_kafka_cluster.kafka.id
  name               = "bookings"
  partitions         = 3
  replication_factor = 3
  topic_config {
    min_insync_replicas = 2
    retention_ms        = 86400000
  }
}

resource "yandex_mdb_kafka_user" "app" {
  for_each            = toset(["producer", "consumer"])
  cluster_id          = yandex_mdb_kafka_cluster.kafka.id
  name                = each.key
  password_wo         = var.passwords[each.key]
  password_wo_version = var.password_version
  permission {
    topic_name = yandex_mdb_kafka_topic.bookings.name
    role       = "ACCESS_ROLE_${upper(each.key)}"
  }
}
