output "cluster_id" {
  value = yandex_kubernetes_cluster.rental.id
}

output "ingress_ip" {
  description = "статический IP для ingress-nginx и DNS"
  value       = yandex_vpc_address.ingress.external_ipv4_address[0].address
}

output "registry" {
  value = "cr.yandex/${yandex_container_registry.rental.id}"
}

output "pg_host" {
  description = "адрес текущего мастера PostgreSQL (меняется при failover автоматически)"
  value       = "c-${yandex_mdb_postgresql_cluster.rental.id}.rw.mdb.yandexcloud.net"
}

output "db_passwords" {
  value     = { for k, v in random_password.db : k => v.result }
  sensitive = true
}
