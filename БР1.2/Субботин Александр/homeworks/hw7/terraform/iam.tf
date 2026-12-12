# --- Сервисные аккаунты по принципу наименьших привилегий ---

# от имени этого аккаунта кластер управляет ресурсами (балансировщики, адреса, ВМ нод)
resource "yandex_iam_service_account" "k8s_cluster" {
  name = "${var.env}-k8s-cluster"
}

# ноды: только скачивание образов из реестра
resource "yandex_iam_service_account" "k8s_nodes" {
  name = "${var.env}-k8s-nodes"
}

# CI/CD (ДЗ8): публикация образов и доступ к API кластера
resource "yandex_iam_service_account" "ci" {
  name = "${var.env}-ci"
}

locals {
  folder_roles = {
    cluster_agent = { sa = yandex_iam_service_account.k8s_cluster.id, role = "k8s.clusters.agent" }
    cluster_vpc   = { sa = yandex_iam_service_account.k8s_cluster.id, role = "vpc.publicAdmin" }
    cluster_lb    = { sa = yandex_iam_service_account.k8s_cluster.id, role = "load-balancer.admin" }
    cluster_kms   = { sa = yandex_iam_service_account.k8s_cluster.id, role = "kms.keys.encrypterDecrypter" }
    nodes_puller  = { sa = yandex_iam_service_account.k8s_nodes.id, role = "container-registry.images.puller" }
    ci_pusher     = { sa = yandex_iam_service_account.ci.id, role = "container-registry.images.pusher" }
    ci_k8s        = { sa = yandex_iam_service_account.ci.id, role = "k8s.cluster-api.editor" }
    ci_k8s_viewer = { sa = yandex_iam_service_account.ci.id, role = "k8s.viewer" }
  }
}

resource "yandex_resourcemanager_folder_iam_member" "roles" {
  for_each = local.folder_roles

  folder_id = var.folder_id
  role      = each.value.role
  member    = "serviceAccount:${each.value.sa}"
}

# ключ шифрования секретов Kubernetes в etcd
resource "yandex_kms_symmetric_key" "k8s" {
  name              = "${var.env}-k8s-secrets"
  default_algorithm = "AES_256"
  rotation_period   = "8760h"
}
