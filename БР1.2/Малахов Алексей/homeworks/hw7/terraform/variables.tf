variable "cloud_id" {
  type = string
}

variable "folder_id" {
  type = string
}

variable "zones" {
  type    = list(string)
  default = ["ru-central1-a", "ru-central1-b", "ru-central1-d"]
}

variable "subnets" {
  description = "CIDR подсетей по зонам"
  type        = map(string)
  default = {
    "ru-central1-a" = "10.10.0.0/24"
    "ru-central1-b" = "10.11.0.0/24"
    "ru-central1-d" = "10.12.0.0/24"
  }
}

variable "pod_cidr" {
  type    = string
  default = "10.96.0.0/16"
}

variable "service_cidr" {
  type    = string
  default = "10.112.0.0/16"
}

variable "admin_cidrs" {
  description = "Откуда разрешён доступ к API Kubernetes"
  type        = list(string)
  default     = ["0.0.0.0/0"]
}

variable "ha" {
  description = "true — прод (3 зоны, региональный мастер, 2 хоста БД); false — минимальная конфигурация для ЛР7"
  type        = bool
  default     = true
}

variable "k8s_version" {
  type    = string
  default = "1.31"
}

variable "node_cores" {
  type    = number
  default = 2
}

variable "node_memory" {
  type    = number
  default = 4
}

variable "nodes_min" {
  type    = number
  default = 3
}

variable "nodes_max" {
  type    = number
  default = 6
}

variable "preemptible_nodes" {
  type    = bool
  default = false
}

variable "pg_preset" {
  type    = string
  default = "s3-c2-m8"
}
