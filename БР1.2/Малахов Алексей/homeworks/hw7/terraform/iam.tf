# аккаунт кластера: создаёт балансировщики, диски, управляет сетью
resource "yandex_iam_service_account" "k8s" {
  name = "rental-k8s"
}

# аккаунт нод: скачивает образы из Container Registry
resource "yandex_iam_service_account" "nodes" {
  name = "rental-k8s-nodes"
}

resource "yandex_resourcemanager_folder_iam_member" "k8s" {
  for_each = toset([
    "k8s.clusters.agent",
    "vpc.publicAdmin",
    "load-balancer.admin",
  ])
  folder_id = var.folder_id
  role      = each.key
  member    = "serviceAccount:${yandex_iam_service_account.k8s.id}"
}

resource "yandex_resourcemanager_folder_iam_member" "nodes_puller" {
  folder_id = var.folder_id
  role      = "container-registry.images.puller"
  member    = "serviceAccount:${yandex_iam_service_account.nodes.id}"
}
