resource "yandex_kubernetes_cluster" "rental" {
  name       = "rental"
  network_id = yandex_vpc_network.rental.id

  cluster_ipv4_range = var.pod_cidr
  service_ipv4_range = var.service_cidr

  master {
    version   = var.k8s_version
    public_ip = true

    # одна локация — зональный мастер, три — региональный
    dynamic "master_location" {
      for_each = local.zones
      content {
        zone      = master_location.value
        subnet_id = yandex_vpc_subnet.zone[master_location.value].id
      }
    }

    security_group_ids = [
      yandex_vpc_security_group.k8s_main.id,
      yandex_vpc_security_group.k8s_api.id,
    ]

    maintenance_policy {
      auto_upgrade = true
      maintenance_window {
        start_time = "01:00"
        duration   = "3h"
      }
    }
  }

  service_account_id      = yandex_iam_service_account.k8s.id
  node_service_account_id = yandex_iam_service_account.nodes.id
  release_channel         = "STABLE"

  depends_on = [
    yandex_resourcemanager_folder_iam_member.k8s,
    yandex_resourcemanager_folder_iam_member.nodes_puller,
  ]
}

resource "yandex_kubernetes_node_group" "default" {
  cluster_id = yandex_kubernetes_cluster.rental.id
  name       = "default"
  version    = var.k8s_version

  instance_template {
    platform_id = "standard-v3"

    resources {
      cores  = var.node_cores
      memory = var.node_memory
    }

    boot_disk {
      type = "network-ssd"
      size = 64
    }

    scheduling_policy {
      preemptible = var.preemptible_nodes
    }

    network_interface {
      subnet_ids = [for z in local.zones : yandex_vpc_subnet.zone[z].id]
      nat        = true # egress в интернет (образы с Docker Hub)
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
      min     = var.nodes_min
      max     = var.nodes_max
      initial = var.nodes_min
    }
  }

  # ноды распределяются по всем зонам из local.zones
  allocation_policy {
    dynamic "location" {
      for_each = local.zones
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
