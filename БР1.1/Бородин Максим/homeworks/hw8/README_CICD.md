# ДЗ8 — CI/CD для Kubernetes
**Бородин Максим, БР1.1**

Использовал [CI из ДЗ6](../../../../.github/workflows/ci.yml). Для доставки в кластер из [ЛР7](../../labs/lab7) добавил [cloud.yml](../../../../.github/workflows/cloud.yml).

## Подготовка

1. На ВМ в сети кластера нужны `kubectl`, Python 3 и доступ к внутреннему адресу Kubernetes API. Из-под администратора применяю `kubectl apply -f rbac.yaml`. [Роль](rbac.yaml) действует в namespace `booking`.
2. Для отдельного пользователя SSH на ВМ настраиваю kubeconfig с CA и внутренним адресом этого кластера. Токен на время проверки выдаю через `kubectl -n booking create token deploy --duration=1h`. Токен и kubeconfig храню на ВМ с правами 600. Проверяю `kubectl auth can-i patch deployments -n booking` и `kubectl auth can-i get secrets -n booking`. Ожидаю `yes` и `no`.
3. В GitHub Environment `k8s` разрешаю деплой только из `main`. Добавляю SSH Secrets из [ДЗ6](../hw6/README_CICD.md) для этого пользователя и `YC_REGISTRY_KEY`. Это временный [API-ключ](https://yandex.cloud/ru/docs/cloud-registry/operations/docker/authentication) с областью `yc.cloud-registry.artifacts.push` для аккаунта с [ролью](https://yandex.cloud/ru/docs/cloud-registry/security/index) `cloud-registry.artifacts.pusher` в реестре проекта.
4. В Variables окружения указываю `REGISTRY=registry.yandexcloud.net/<id>` и `PUBLIC_URL` с адресом балансировщика, например `http://192.0.2.1`. Для доступа по SSH настраиваю runner как в ДЗ6. В Variables репозитория переключаю `DEPLOY_TARGET` с `vm` на `k8s`.

## Доставка

При push кода в `100bench:main` после тестов и Newman выполняются следующие шаги.

- [publish.sh](scripts/publish.sh) собирает для linux/amd64 образы пяти сервисов и миграций, отправляет в реестр с тегом SHA.
- [release.sh](scripts/release.sh) передаёт манифесты на ВМ по SSH.
- [rollout.sh](scripts/rollout.sh) сохраняет предыдущую конфигурацию приложения и запускает серверную проверку манифестов. Скрипт ЛР7 запускает миграции и ждёт готовности каждого Deployment до 180 секунд.
- Сверяю теги всех пяти образов с коммитом и проверяю `GET /restaurants` с ВМ и runner.

## Проверка

```bash
REGISTRY=registry.yandexcloud.net/check TAG=test bash ../../labs/lab7/deploy.sh --render
kubectl -n booking get deployments -o wide
curl -f "$PUBLIC_URL/restaurants"
```

При ошибке обновления, несовпадении тега или сбое HTTP-проверки на ВМ повторно применяются предыдущие манифесты приложения. Для ручного отката на ВМ выполняю

```bash
kubectl -n booking apply -f "$HOME/booking-releases/previous.json"
kubectl -n booking rollout status deployment -l app.kubernetes.io/part-of=booking --timeout=180s
```

Миграции должны оставаться совместимыми с предыдущей версией. Если отдельно упала финальная проверка с runner, проверяю сеть и при необходимости откатываю вручную.

Локально проверил синтаксис workflow и генерацию манифестов. С заглушкой kubectl проверил выбор шести образов, успешную доставку и откат при неверном теге. Отправку образов и обновление кластера ещё нужно проверить в облаке. После проверки убираю `DEPLOY_TARGET`, отзываю ключ и сверяю статус [Actions](https://github.com/100bench/ITMO-ACS-Backend-2026-A/actions/workflows/ci.yml).
