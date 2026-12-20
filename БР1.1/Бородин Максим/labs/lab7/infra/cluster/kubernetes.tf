resource "yandex_iam_service_account" "master" {
  name = "booking-master"
}

resource "yandex_iam_service_account" "worker" {
  name = "booking-node"
}

resource "yandex_resourcemanager_folder_iam_member" "master" {
  for_each  = toset(["k8s.clusters.agent", "vpc.publicAdmin"])
  folder_id = local.base.folder_id
  role      = each.key
  member    = "serviceAccount:${yandex_iam_service_account.master.id}"
}

resource "yandex_cloudregistry_registry_iam_member" "pull" {
  registry_id = yandex_cloudregistry_registry.images.id
  role        = "cloud-registry.artifacts.puller"
  member      = "serviceAccount:${yandex_iam_service_account.worker.id}"
}

resource "yandex_kubernetes_cluster" "booking" {
  name                    = "booking"
  network_id              = local.network
  cluster_ipv4_ranges     = [local.pods]
  service_ipv4_range      = local.svc
  network_policy_provider = "CALICO"
  release_channel         = "STABLE"
  service_account_id      = yandex_iam_service_account.master.id
  node_service_account_id = yandex_iam_service_account.worker.id
  depends_on = [
    yandex_resourcemanager_folder_iam_member.master,
    yandex_cloudregistry_registry_iam_member.pull
  ]
  master {
    version            = "1.34"
    public_ip          = true
    security_group_ids = [yandex_vpc_security_group.cluster.id, yandex_vpc_security_group.api.id]
    master_location {
      zone      = local.zones[0]
      subnet_id = yandex_vpc_subnet.private[local.zones[0]].id
    }
    scale_policy {
      auto_scale {
        min_resource_preset_id = "s-c2-m8"
      }
    }
  }
}

resource "yandex_kubernetes_node_group" "worker" {
  for_each   = yandex_vpc_subnet.private
  cluster_id = yandex_kubernetes_cluster.booking.id
  name       = each.value.name
  version    = yandex_kubernetes_cluster.booking.master[0].version

  instance_template {
    platform_id = "standard-v3"
    network_interface {
      nat                = false
      subnet_ids         = [each.value.id]
      security_group_ids = [yandex_vpc_security_group.cluster.id, yandex_vpc_security_group.nodes.id]
    }
    resources {
      cores         = 2
      core_fraction = 100
      memory        = 8
    }
    boot_disk {
      type = "network-hdd"
      size = 64
    }
    container_runtime {
      type = "containerd"
    }
  }
  scale_policy {
    fixed_scale {
      size = 1
    }
  }
  allocation_policy {
    location {
      zone = each.key
    }
  }
  maintenance_policy {
    auto_upgrade = true
    auto_repair  = true
  }
}
