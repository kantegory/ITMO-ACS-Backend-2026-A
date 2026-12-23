# Контракт и ошибки

В каталоге hw2 лежит openapi.json для клиентского сценария, в hw4 — internal.json
для команд исполнителя. Каждый запрос к учебному API требует заголовок Authorization
с префиксом Bearer. В рабочем приложении внешний путь начинается с /api.

| Метод и путь | Результат |
|---|---|
| POST /jobs/run-custom-jobs | pipeline_id и число этапов |
| GET /pipeline/get_all_pipelines?page=1&size=10 | Страница запусков от новых к старым |
| GET /pipeline/get_pipeline/{pipeline_id} | Статус и массив jobs |
| DELETE /pipeline/stop_pipeline?pipeline_id=7 | Остановка с сохранением истории |

Пример создания запуска

```json
{"custom_pipeline":{"stages":[{"jobs":[{"script":"echo demo","job_desc":"score"}]}]}}
```

При 401 проверьте токен. При 404 запросите актуальный список. При 422 проверьте
поле detail и исправьте параметры. При конфликте 409 в сервисе исполнения сверьте
тело с командой, которой уже принадлежит ключ.

## Интерактивная схема

Для просмотра требуется работающий локальный API.

<iframe title="Swagger UI" src="http://127.0.0.1:18429/docs" width="100%" height="670"></iframe>
