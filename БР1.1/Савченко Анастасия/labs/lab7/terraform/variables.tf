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
  default = ["ru-central1-a", "ru-central1-d", "ru-central1-e"]
}

variable "k8s_version" {
  type    = string
  default = "1.33"
}

variable "db_password" {
  type      = string
  sensitive = true
}
