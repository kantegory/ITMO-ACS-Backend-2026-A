# ДЗ7: технический дизайн облачной инфраструктуры

Отчёт: `ДЗ7_Субботин Александр_БР1.2.pdf` (исходник — `report/hw7.typ`).

- `terraform/` — скелет инфраструктуры в Yandex Cloud (VPC по трём зонам, NAT, security groups,
  IAM, Container Registry, Managed PostgreSQL, Managed Kubernetes, Object Storage, DNS, Lockbox).
  Проверка: `terraform init -backend=false && terraform validate`.
- `diagrams/` — схемы (Graphviz): вызовы сервисов, сетевая топология.
