resource "yandex_iam_service_account" "ci" {
  name = "github-ci"
}

resource "yandex_container_registry_iam_binding" "ci_push" {
  registry_id = yandex_container_registry.app.id
  role        = "container-registry.images.pusher"
  members     = ["serviceAccount:${yandex_iam_service_account.ci.id}"]
}

resource "yandex_iam_service_account_key" "ci" {
  service_account_id = yandex_iam_service_account.ci.id
}
