# Отчёт по лабораторной работе № 7. Развёртывание Fitness в Kubernetes

**Студент** — Джафари Хоссаин

**Группа** — БР1.2

## Цель и стенд

Развернуть микросервисы Fitness в Kubernetes и проверить работу приложения через API Gateway. Для практической проверки использован локальный кластер Docker Desktop с Kubernetes v1.34.1. Целевая облачная архитектура AWS описана в [ДЗ7](https://github.com/343549/ITMO-ACS-Backend-2026-A/tree/feat/hw7-cloud-design). В локальном стенде Amazon EKS заменён кластером Docker Desktop, Amazon RDS — двумя StatefulSet PostgreSQL, а внешний балансировщик — локальным перенаправлением порта.

## Развёртывание

[Скрипт Deploy-Local.ps1](Deploy-Local.ps1) собирает три образа Docker из исходного кода Fitness и использует [шаблон ресурсов Kubernetes](fitness.template.json). Для стенда выделено пространство имён `fitness-lab7`.

| Компонент | Ресурс и назначение |
| --- | --- |
| API Gateway | Deployment и Service на порту 8080. Принимает запросы клиента и направляет их в Auth Service и User Service. |
| Auth Service | Deployment и Service на порту 3001. Обрабатывает регистрацию и вход, подключается к `auth-db`. |
| User Service | Deployment и Service на порту 3002. Работает с профилями и подключается к `user-db`. |
| Две базы PostgreSQL | По одному StatefulSet, внутреннему Service и PVC на 1 GiB для каждой базы. |

Параметры подключения и общий ключ JWT передаются через Kubernetes Secrets. Auth Service и User Service запускают миграции при старте. Для локальной демонстрации использована одна реплика каждого приложения. Готовность приложений проверяется через `/health`.

## Проверка

```powershell
kubectl --context docker-desktop -n fitness-lab7 get pods,pvc
kubectl --context docker-desktop -n fitness-lab7 port-forward svc/api-gateway 18080:8080
```

Первый запрос показал пять Pod в состоянии `Running` и готовности `1/1`. Оба PVC получили статус `Bound`. Auth Service и User Service перезапустились по одному разу во время начального запуска, затем успешно прошли проверку готовности.

Второй запрос перенаправляет локальный порт Windows 18080 на порт 8080 сервиса API Gateway.

![Перенаправление порта API Gateway в PowerShell](screenshots/port-forward.png)

Запрос к `http://127.0.0.1:18080/health` вернул:

```json
{"status":"ok","service":"api-gateway"}
```

| Действие | Результат |
| --- | --- |
| POST /api/v1/auth/register | Создана тестовая учётная запись |
| POST /api/v1/auth/login | Получен токен |
| GET /api/v1/me/profile | Профиль получен с токеном в заголовке Authorization |

## Вывод

Подтверждены запуск трёх микросервисов и двух баз PostgreSQL в локальном Kubernetes, доступ к API Gateway и полный сценарий от регистрации до чтения профиля. Развёртывание в AWS и межзонная отказоустойчивость остаются частью облачного проекта из ДЗ7.
