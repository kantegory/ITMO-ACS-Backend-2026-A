# реестр образов: CI публикует сюда сервисы, ноды скачивают по внутренней сети
resource "yandex_container_registry" "main" {
  name = "${var.env}-registry"
}

# автоочистка: хранить 20 последних тегов каждого сервиса, неотмеченные — удалять через сутки
resource "yandex_container_repository_lifecycle_policy" "services" {
  for_each = toset(["user-service", "property-service", "booking-service", "chat-service", "api-gateway"])

  name          = "${each.key}-cleanup"
  status        = "active"
  repository_id = yandex_container_repository.services[each.key].id

  rule {
    description  = "оставить 20 последних версий"
    tag_regexp   = ".*"
    retained_top = 20
  }
  rule {
    description   = "удалить образы без тегов"
    untagged      = true
    expire_period = "24h"
  }
}

resource "yandex_container_repository" "services" {
  for_each = toset(["user-service", "property-service", "booking-service", "chat-service", "api-gateway"])

  name = "${yandex_container_registry.main.id}/${each.key}"
}
