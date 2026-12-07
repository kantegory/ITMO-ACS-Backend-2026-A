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
