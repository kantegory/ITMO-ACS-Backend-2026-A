output "ingress_ip" {
  value = yandex_vpc_address.ingress.external_ipv4_address[0].address
}

output "registry" {
  value = "cr.yandex/${yandex_container_registry.app.id}"
}

output "cluster_id" {
  value = yandex_kubernetes_cluster.app.id
}

output "db_host" {
  value = "c-${yandex_mdb_postgresql_cluster.app.id}.rw.mdb.yandexcloud.net"
}

output "photos_bucket" {
  value = "https://storage.yandexcloud.net/${yandex_storage_bucket.photos.bucket}"
}

output "ci_key" {
  value = jsonencode({
    id                 = yandex_iam_service_account_key.ci.id
    service_account_id = yandex_iam_service_account.ci.id
    created_at         = yandex_iam_service_account_key.ci.created_at
    key_algorithm      = yandex_iam_service_account_key.ci.key_algorithm
    public_key         = yandex_iam_service_account_key.ci.public_key
    private_key        = yandex_iam_service_account_key.ci.private_key
  })
  sensitive = true
}
