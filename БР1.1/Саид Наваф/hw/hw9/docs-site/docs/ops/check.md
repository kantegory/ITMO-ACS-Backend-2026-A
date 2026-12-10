# Проверка стенда

Короткий порядок проверки, что приложение и документация работают. Команды выполняются в Ubuntu (WSL), где запущен кластер.

## 1. Кластер и поды

```bash
kubectl get nodes
kubectl -n prod get pods
```

Три узла `Ready`, три пода `job-search-api` и `postgres-0` в состоянии `1/1 Running`. После запуска WSL у подов в первую минуту может быть статус `Unknown`.

## 2. API

```bash
curl -s -o /dev/null -w 'api http=%{http_code}\n' http://jobsearch.localtest.me:8081/api/v1/categories
```

Ожидается `api http=200`.

## 3. Документация в приложении

```bash
curl -s -o /dev/null -w 'api-docs http=%{http_code}\n' http://jobsearch.localtest.me:8081/api-docs
curl -s -o /dev/null -w 'openapi http=%{http_code}\n' http://jobsearch.localtest.me:8081/openapi.yaml
```

Ожидается `200` в обоих случаях. Страница Swagger UI открывается в браузере по адресу `http://jobsearch.localtest.me:8081/api-docs` (нужен интернет: стили и скрипты загружаются с CDN).

## 4. Какая версия работает

```bash
kubectl -n prod get deployment job-search-api -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
kubectl -n prod rollout history deployment/job-search-api
```

Образ имеет вид `ghcr.io/nnaafff1/job-search-api:<SHA коммита>`. В истории ревизий подписи `CI <SHA>, run #N` связывают ревизию с запуском пайплайна.

## 5. Сквозной сценарий в Postman

Выберите окружение `Job Search: k3d` и запустите папку **Сквозной сценарий** (Run folder). Все двенадцать запросов должны пройти с зелёными тестами.

## Если что-то не работает

| Проблема | Что делать |
|---|---|
| `kubectl` отказывает в соединении | `k3d cluster start jobsearch`, затем `sleep 60; kubectl get nodes` |
| Поды в `Unknown` или `Pending` | подождать 2-3 минуты после запуска WSL |
| `/api-docs` не открывается, а API отвечает | в кластере образ без документации: выкатить текущую версию пайплайном |
| Запросы в Postman не доходят | проверить выбранное окружение и что кластер запущен |
