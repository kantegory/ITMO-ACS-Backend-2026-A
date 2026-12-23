resource "yandex_kubernetes_cluster" "app" {
  name       = "restaurant-booking"
  network_id = yandex_vpc_network.app.id

  master {
    version   = var.k8s_version
    public_ip = true

    regional {
      region = "ru-central1"

      dynamic "location" {
        for_each = yandex_vpc_subnet.private
        content {
          zone      = location.value.zone
          subnet_id = location.value.id
        }
      }
    }

    security_group_ids = [
      yandex_vpc_security_group.k8s_main.id,
      yandex_vpc_security_group.k8s_api.id,
    ]

    maintenance_policy {
      auto_upgrade = true

      maintenance_window {
        start_time = "03:00"
        duration   = "3h"
      }
    }
  }

  cluster_ipv4_ranges = ["10.112.0.0/16"]
  service_ipv4_range  = "10.96.0.0/16"

  service_account_id      = yandex_iam_service_account.k8s_cluster.id
  node_service_account_id = yandex_iam_service_account.k8s_nodes.id
  release_channel         = "STABLE"

  depends_on = [
    yandex_resourcemanager_folder_iam_member.cluster,
    yandex_resourcemanager_folder_iam_member.nodes,
  ]
}

resource "yandex_kubernetes_node_group" "app" {
  cluster_id = yandex_kubernetes_cluster.app.id
  name       = "app-nodes"
  version    = var.k8s_version

  instance_template {
    platform_id = "standard-v3"

    resources {
      cores         = 2
      core_fraction = 50
      memory        = 4
    }

    boot_disk {
      type = "network-ssd"
      size = 64
    }

    network_interface {
      subnet_ids = yandex_vpc_subnet.private[*].id
      nat        = false
      security_group_ids = [
        yandex_vpc_security_group.k8s_main.id,
        yandex_vpc_security_group.k8s_public.id,
      ]
    }

    container_runtime {
      type = "containerd"
    }
  }

  scale_policy {
    auto_scale {
      min     = 3
      max     = 6
      initial = 3
    }
  }

  allocation_policy {
    dynamic "location" {
      for_each = var.zones
      content {
        zone = location.value
      }
    }
  }

  maintenance_policy {
    auto_upgrade = true
    auto_repair  = true
  }
}
