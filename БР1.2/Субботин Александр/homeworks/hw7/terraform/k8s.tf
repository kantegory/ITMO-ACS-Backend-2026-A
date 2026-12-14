# Managed Service for Kubernetes: региональный мастер (3 зоны) + группа нод с автомасштабированием.
resource "yandex_kubernetes_cluster" "main" {
  name       = "${var.env}-k8s"
  network_id = yandex_vpc_network.main.id

  master {
    version   = var.k8s_version
    public_ip = true
    security_group_ids = [
      yandex_vpc_security_group.k8s_main.id,
      yandex_vpc_security_group.k8s_api.id,
    ]

    regional {
      region = "ru-central1"
      dynamic "location" {
        for_each = var.zones
        content {
          zone      = location.value
          subnet_id = yandex_vpc_subnet.private[location.value].id
        }
      }
    }

    maintenance_policy {
      auto_upgrade = true
      maintenance_window {
        day        = "sunday"
        start_time = "03:00"
        duration   = "3h"
      }
    }
  }

  service_account_id      = yandex_iam_service_account.k8s_cluster.id
  node_service_account_id = yandex_iam_service_account.k8s_nodes.id
  release_channel         = "STABLE"
  network_policy_provider = "CALICO"

  cluster_ipv4_ranges = ["10.112.0.0/16"]
  service_ipv4_range  = "10.96.0.0/16"

  kms_provider {
    key_id = yandex_kms_symmetric_key.k8s.id
  }

  depends_on = [yandex_resourcemanager_folder_iam_member.roles]
}

resource "yandex_kubernetes_node_group" "workers" {
  cluster_id = yandex_kubernetes_cluster.main.id
  name       = "${var.env}-workers"
  version    = var.k8s_version

  instance_template {
    platform_id = "standard-v3"

    resources {
      cores         = var.node_cores
      memory        = var.node_memory_gb
      core_fraction = 100
    }

    boot_disk {
      type = "network-ssd"
      size = 64
    }

    network_interface {
      subnet_ids = [for z in var.zones : yandex_vpc_subnet.private[z].id]
      nat        = false
      security_group_ids = [
        yandex_vpc_security_group.k8s_main.id,
        yandex_vpc_security_group.k8s_public.id,
      ]
    }

    container_runtime {
      type = "containerd"
    }

    scheduling_policy {
      preemptible = false
    }
  }

  # Cluster Autoscaler: от одной ноды на зону до node_count_max
  scale_policy {
    auto_scale {
      min     = var.node_count_min
      max     = var.node_count_max
      initial = var.node_count_min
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

  deploy_policy {
    max_expansion   = 1
    max_unavailable = 0
  }
}
