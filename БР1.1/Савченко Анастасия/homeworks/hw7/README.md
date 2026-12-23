# ДЗ7. Технический дизайн облачной инфраструктуры

Дизайн инфраструктуры в Yandex Cloud для сервиса бронирования столиков из ЛР4: Managed Kubernetes в трёх зонах доступности, Managed PostgreSQL с репликой, Object Storage для фото, Container Registry, балансировщик со статическим IP.

![Схема вызовов](images/services.png)

![Сетевая топология](images/network.png)

## Ресурсы

| Сущность | Ресурс |
|---|---|
| 4 микросервиса | Managed Kubernetes, по 2 реплики, ноды в зонах a, b, d |
| Базы auth_db, restaurant_db, booking_db | Managed PostgreSQL 17, 2 хоста, бэкапы 7 дней |
| Фото ресторанов | Object Storage |
| Образы | Container Registry |
| Вход | Network Load Balancer + статический IP, ingress-nginx |
| Исходящий трафик нод | NAT-шлюз |

## Terraform

Каталог `terraform` описывает сеть, группы безопасности, сервисные аккаунты, PostgreSQL, Kubernetes, реестр и бакет.

```bash
cp terraform.tfvars.example terraform.tfvars
terraform init
terraform validate
terraform plan
```

## Отчёт

[ДЗ7_Савченко Анастасия_БР1.1.pdf](ДЗ7_Савченко%20Анастасия_БР1.1.pdf)
