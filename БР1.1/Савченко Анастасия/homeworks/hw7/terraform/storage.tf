resource "yandex_iam_service_account" "storage" {
  name = "photos-storage"
}

resource "yandex_resourcemanager_folder_iam_member" "storage" {
  folder_id = var.folder_id
  role      = "storage.editor"
  member    = "serviceAccount:${yandex_iam_service_account.storage.id}"
}

resource "yandex_iam_service_account_static_access_key" "storage" {
  service_account_id = yandex_iam_service_account.storage.id
}

resource "yandex_storage_bucket" "photos" {
  bucket     = "restaurant-booking-photos-${var.folder_id}"
  access_key = yandex_iam_service_account_static_access_key.storage.access_key
  secret_key = yandex_iam_service_account_static_access_key.storage.secret_key
  max_size   = 5368709120

  anonymous_access_flags {
    read = true
    list = false
  }

  depends_on = [yandex_resourcemanager_folder_iam_member.storage]
}
