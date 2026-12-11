# Kubernetes-манифесты RecipeHub

Плоские манифесты с плейсхолдерами `__REGISTRY__` / `__TAG__`; `scripts/render.sh`
подставляет реестр и тег в `.rendered/`, откуда их применяет `make deploy`.

| Файл | Что создаёт |
|---|---|
| `00-namespace.yaml` | namespace `recipehub` |
| `10-postgres-user.yaml` | StatefulSet + Service + PVC `user-db` |
| `11-postgres-recipe.yaml` | StatefulSet + Service + PVC `recipe-db` |
| `12-rabbitmq.yaml` | Deployment + Service RabbitMQ |
| `20-user-service.yaml` | Deployment + Service `user-service` |
| `21-recipe-service.yaml` | Deployment + Service `recipe-service` |
| `22-api-gateway.yaml` | Service `type=LoadBalancer` (NLB) + Deployment шлюза |
| `30-hpa.yaml` | HPA для трёх сервисов (min 1, max 3, 70 % CPU) |

Секреты и ConfigMap со спецификацией OpenAPI создаёт `scripts/deploy.sh` из
`.secrets.env` и `docs/openapi.yaml`; в git их нет.

Ресурсы подов подобраны по нагрузочным испытаниям (ЛР8): requests — примерно
p95 потребления при 20 RPS, limits — с запасом на пики. У всех деплойментов
`maxSurge: 0`, потому что при одной реплике и жёстких requests обновление с
surge-подом требует второго узла.
