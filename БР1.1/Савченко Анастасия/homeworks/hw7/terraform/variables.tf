variable "cloud_id" {
  type = string
}

variable "folder_id" {
  type = string
}

variable "sa_key_file" {
  type    = string
  default = "key.json"
}

variable "zones" {
  type    = list(string)
  default = ["ru-central1-a", "ru-central1-b", "ru-central1-d"]
}

variable "k8s_version" {
  type    = string
  default = "1.31"
}

variable "db_password" {
  type      = string
  sensitive = true
}
