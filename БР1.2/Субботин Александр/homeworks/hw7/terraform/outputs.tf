output "cluster_id" {
  value = yandex_kubernetes_cluster.main.id
}

output "registry" {
  value = "cr.yandex/${yandex_container_registry.main.id}"
}

output "ingress_ip" {
  value = yandex_vpc_address.ingress.external_ipv4_address[0].address
}

output "pg_host_fqdns" {
  value = [for h in yandex_mdb_postgresql_cluster.main.host : h.fqdn]
}

output "dns_name_servers" {
  description = "Прописать как NS для rental.zzisst.space у регистратора"
  value       = ["ns1.yandexcloud.net.", "ns2.yandexcloud.net."]
}
