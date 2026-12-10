resource "yandex_iam_service_account" "k8s_cluster" {
  name = "k8s-cluster"
}

resource "yandex_iam_service_account" "k8s_nodes" {
  name = "k8s-nodes"
}

resource "yandex_resourcemanager_folder_iam_member" "cluster" {
  for_each = toset(["k8s.clusters.agent", "vpc.publicAdmin", "load-balancer.admin"])

  folder_id = var.folder_id
  role      = each.value
  member    = "serviceAccount:${yandex_iam_service_account.k8s_cluster.id}"
}

resource "yandex_resourcemanager_folder_iam_member" "nodes" {
  folder_id = var.folder_id
  role      = "container-registry.images.puller"
  member    = "serviceAccount:${yandex_iam_service_account.k8s_nodes.id}"
}
