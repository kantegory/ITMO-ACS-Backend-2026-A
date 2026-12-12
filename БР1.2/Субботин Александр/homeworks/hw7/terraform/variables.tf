variable "cloud_id" {
  description = "ID облака Yandex Cloud"
  type        = string
}

variable "folder_id" {
  description = "ID каталога, в котором создаются ресурсы"
  type        = string
}

variable "zones" {
  description = "Зоны доступности: кластер и БД распределяются по ним"
  type        = list(string)
  default     = ["ru-central1-a", "ru-central1-b", "ru-central1-d"]
}

variable "env" {
  description = "Имя окружения, префикс ресурсов"
  type        = string
  default     = "rental-prod"
}

variable "k8s_version" {
  description = "Версия Kubernetes"
  type        = string
  default     = "1.31"
}

variable "node_cores" {
  type    = number
  default = 2
}

variable "node_memory_gb" {
  type    = number
  default = 4
}

variable "node_count_min" {
  description = "Минимум нод (по одной на зону)"
  type        = number
  default     = 3
}

variable "node_count_max" {
  type    = number
  default = 6
}

variable "pg_resource_preset" {
  description = "Класс хостов Managed PostgreSQL"
  type        = string
  default     = "s3-c2-m8"
}

variable "pg_disk_gb" {
  type    = number
  default = 20
}

variable "databases" {
  description = "database-per-service: БД и владелец для каждого сервиса"
  type        = map(string)
  default = {
    user_db     = "user_svc"
    property_db = "property_svc"
    booking_db  = "booking_svc"
    chat_db     = "chat_svc"
  }
}

variable "pg_passwords" {
  description = "Пароли пользователей БД (из Lockbox / TF_VAR_pg_passwords, не в git)"
  type        = map(string)
  sensitive   = true
}

variable "domain" {
  description = "Публичный домен приложения"
  type        = string
  default     = "rental.zzisst.space"
}
