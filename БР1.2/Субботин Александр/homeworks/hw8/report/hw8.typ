#import "../../../.report/template.typ": *
#show: report.with(title: "ДЗ8: Настройка CI/CD для облачной инфраструктуры")

= Задача

Реализовать автоматизированный пайплайн непрерывной интеграции и доставки компонентов
микросервисного приложения (сервис аренды недвижимости) в целевую облачную инфраструктуру —
кластер Kubernetes из ЛР7 (дизайн ДЗ7).

Стек: GitHub Actions, GitHub Container Registry (GHCR), Docker Buildx (multi-arch), kind в CI,
kustomize, kubeconform, newman, k6, Argo CD 3.6 (GitOps).

= Модель доставки: GitOps (pull)

В ДЗ6 пайплайн сам заходил на сервер по SSH и выполнял деплой (push-модель). Для Kubernetes
выбрана pull-модель:

- CI собирает и проверяет образы, а затем *коммитит новые теги образов в git* (overlay
  `k8s/overlays/gitops`);
- Argo CD внутри кластера следит за веткой `deploy` и приводит кластер к состоянию из git.

#figure(
  table(
    columns: (auto, 1fr, 1fr),
    align: left,
    table.header([], [*Push (ДЗ6)*], [*Pull / GitOps (ДЗ8)*]),
    [доступ CI к среде], [SSH-ключ сервера в секретах GitHub], [не нужен: CI пишет только в git и GHCR],
    [источник правды], [то, что последним выкатил CI], [git: каждая выкатка — коммит],
    [ручные правки в среде], [остаются незамеченными], [`selfHeal` возвращает состояние из git],
    [откат], [перезапуск старого job'а], [`git revert` коммита с тегами],
    [аудит], [логи Actions], [история git + история синхронизаций Argo CD],
  ),
  caption: [Сравнение моделей доставки],
)

#figure(
  ```
  push в любую ветку / PR
  ┌──────────────────────────────────────────┐
  │ test       gofmt, vet, test -race (×5)   │
  │ manifests  kustomize | kubeconform       │
  │ e2e        kind → deploy-app.sh →        │
  │            /health version == sha →      │
  │            newman → k6 smoke             │
  └─────────────────────┬────────────────────┘
                        │ только push в deploy
  ┌─────────────────────▼────────────────────┐
  │ images   amd64 + arm64 → GHCR            │
  │          backend-rental-*:sha-<commit>   │
  │ gitops   yq: теги в overlays/gitops      │
  │          → commit → git push             │
  └─────────────────────┬────────────────────┘
                        │ опрос git (60 с)
  ┌─────────────────────▼────────────────────┐
  │ Argo CD: sync, prune, selfHeal           │
  │ → namespace rental                       │
  └──────────────────────────────────────────┘
  ```,
  caption: [Пайплайн `.github/workflows/k8s-cicd.yml`],
  kind: image,
)

= CI: проверки на каждый push

== Тесты и манифесты

Job `test` (matrix по пяти сервисам): `gofmt`, `go vet`, `go test -race`. Job `manifests`
собирает оба overlay'я (`local` для kind и `gitops` для Argo CD) и проверяет результат
`kubeconform -strict` по JSON-схемам Kubernetes: опечатка в поле или неверный тип ловится до
кластера.

```
$ kubectl kustomize overlays/local | kubeconform -strict -summary
Summary: 23 resources found parsing stdin -
         Valid: 23, Invalid: 0, Errors: 0, Skipped: 0
$ kubectl kustomize overlays/gitops | kubeconform -strict -summary
Summary: 23 resources found parsing stdin -
         Valid: 23, Invalid: 0, Errors: 0, Skipped: 0
```

== Пробный деплой в одноразовый кластер

Job `e2e` поднимает кластер kind прямо на раннере GitHub и разворачивает приложение *теми же
скриптами и манифестами, что и в ЛР7* — `build-images.sh` и `deploy-app.sh`
(секреты, миграции, `kubectl apply -k`, ожидание rollout). Затем:

+ проверяет, что в кластере работает именно собранная версия: `/health` отдаёт `version`,
  которая при сборке задаётся `--build-arg APP_VERSION=sha-<commit>`;
+ прогоняет коллекцию Postman из ДЗ9 через newman (28 запросов, сквозной сценарий);
+ запускает k6 smoke из ДЗ10 — SLO заданы как thresholds, при нарушении k6 возвращает
  ненулевой код и job падает.

При падении job выводит состояние подов, `describe` и логи сервисов.

Первый прогон на GitHub (push рабочей ветки, коммит `d90bb03`) — все проверки зелёные, 5 мин 5 с;
job'ы публикации образов и обновления тегов на этой ветке ожидаемо пропущены:

#shot(image("img/hw8-ci-run.png"), [Прогон `k8s-cicd.yml` в GitHub Actions: тесты, манифесты, пробный деплой (3 мин 45 с)])

```
/health   {"service":"api-gateway","status":"ok","version":"sha-d90bb03"}
newman    requests 28 / failed 0, assertions 32 / failed 0
k6 smoke  checks 100.00% (132), http_req_failed 0.00%
          p95: read 3.25ms, write 3.05ms, auth 144.69ms
```

```yaml
- uses: helm/kind-action@v1.15.2
  with: { cluster_name: rental }
- name: сборка образов и kind load
  run: TAG=lab7 BUILD_V2=0 ./scripts/build-images.sh
- name: деплой приложения (те же манифесты, что в ЛР7)
  run: ./scripts/deploy-app.sh
- name: доступ к api-gateway
  run: |
    kubectl -n rental port-forward svc/api-gateway 8080:8080 &
    version=$(curl -sf http://localhost:8080/health | jq -r .version)
    test "$version" = "$APP_VERSION"
```

= CD: доставка из ветки deploy

== Образы

Job `images` собирает пять образов через Buildx сразу под `linux/amd64` и `linux/arm64`
(узлы облачного кластера — amd64, локальный kind на Mac — arm64). Dockerfile использует
`FROM --platform=$BUILDPLATFORM` и кросс-компиляцию Go, поэтому arm64 собирается без эмуляции.
Тег — `sha-<7 символов коммита>`: неизменяемый и однозначно связанный с кодом. Слои кэшируются
в кэше GitHub Actions (`type=gha`) отдельно для каждого сервиса.

== Обновление тегов в git

Job `gitops` меняет теги в `overlays/gitops/kustomization.yaml` (`yq`) и пушит коммит
`deploy(k8s): sha-…` в ветку `deploy`. Коммит, сделанный `GITHUB_TOKEN`, не запускает
workflow повторно — цикла нет. Job привязан к environment `kubernetes` (история выкаток
в интерфейсе GitHub) и группе `concurrency` без отмены: выкатки встают в очередь.

```yaml
images:
  - { name: rental/api-gateway, newName: ghcr.io/zzisst/backend-rental-api-gateway, newTag: sha-1a2b3c4 }
```

= Argo CD

Argo CD установлен в кластер ЛР7 Helm-чартом (`argocd/install.sh`), интерфейс доступен через
ingress `https://argocd.localtest.me` с сертификатом от cert-manager. Приложение `rental`:

```yaml
source:
  repoURL: https://github.com/ZZISST/ITMO-ACS-Backend-2026-A.git
  targetRevision: deploy
  path: "БР1.2/Субботин Александр/labs/lab7/k8s/overlays/gitops"
destination: { server: https://kubernetes.default.svc, namespace: rental }
syncPolicy:
  automated: { prune: true, selfHeal: true }
  retry: { limit: 5, backoff: { duration: 10s, factor: 2, maxDuration: 3m } }
ignoreDifferences:              # число реплик задаёт HPA (ЛР8)
  - { group: apps, kind: Deployment, jsonPointers: [/spec/replicas] }
```

- `timeout.reconciliation: 60s` — опрос git раз в минуту (в облаке вместо этого webhook GitHub);
- секреты в git не хранятся: `app-secrets` создаётся скриптом (в облаке — Lockbox, ДЗ7);
- метрики Argo CD собирает Prometheus из ЛР7 (ServiceMonitor).

#shot(image("img/hw8-argocd-tree.png"), [Приложение `rental` в Argo CD: Synced / Healthy, 23 ресурса из git])

Для демонстрации на локальном стенде приложение указывает на рабочую ветку и overlay `local`
(образы загружены в kind): `REVISION=<ветка> OVERLAY=local ./argocd/install.sh`. Overlay
`gitops` с образами из GHCR начнёт работать после первого push в `deploy`. Проверены три сценария.

*Дрейф конфигурации (selfHeal).* Ручная правка в обход git возвращается автоматически:

```
12:23:53 kubectl -n rental set image deploy/api-gateway \
           api-gateway=rental/api-gateway:v2
12:23:54 Argo CD: Synced -> OutOfSync
12:23:55 Argo CD: Partial sync operation to d90bb03 succeeded
                  # образ снова lab7
12:23:56 Argo CD: OutOfSync -> Synced
```

*Выкатка через git.* Коммит `d23eed0` меняет тег api-gateway в overlay на `v2`. Без каких-либо
команд к кластеру через 135 с `/health` отвечает `"version": "v2"`. Время складывается из
опроса git (`timeout.reconciliation: 60s` плюс случайная задержка) и rolling update. В облаке
webhook GitHub сократит его до нескольких секунд.

*Откат.* `git revert` (`110e098`): через 40 с снова работает `lab7`. Каждая синхронизация
видна в истории приложения с коммитом, автором и временем:

#shot(image("img/hw8-argocd-history.png"), [История синхронизаций: исходное состояние → v2 → откат через `git revert`])

= Откат

Основной способ — `git revert` коммита `deploy(k8s): sha-…` в ветке `deploy`: Argo CD
синхронизирует предыдущие теги, кластер выполняет обычный rolling update (без простоя —
`maxUnavailable: 0`, `preStop`, PDB из ЛР7). Откат проходит через то же ревью и историю git,
что и выкатка. Аварийный вариант — история синхронизаций Argo CD (`argocd app rollback`) с
временным отключением auto-sync.

= Безопасность пайплайна

- `permissions` по умолчанию `contents: read`; запись в GHCR (`packages: write`) и в git
  (`contents: write`) выданы только job'ам `images` и `gitops`, которые работают лишь на
  push в `deploy`, — PR из форков их не получают;
- `GITHUB_TOKEN` вместо персональных токенов, у CI нет доступа к кластеру;
- версии actions закреплены, `concurrency` отменяет устаревшие проверки ветки, но не выкатки.

= Вывод

Настроен пайплайн CI/CD для Kubernetes: каждый push проверяется тестами, валидацией
манифестов и пробным деплоем в одноразовый кластер с API-тестами (newman) и нагрузочным
smoke-тестом (k6); push в `deploy` публикует multi-arch образы в GHCR и коммитит новые теги
в git, откуда их забирает Argo CD. Доставка декларативная: состояние кластера описано в git,
ручные изменения откатываются автоматически, откат версии — `git revert`.
