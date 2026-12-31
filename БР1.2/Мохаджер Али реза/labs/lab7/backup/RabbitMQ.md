# Ежедневный экспорт определений RabbitMQ

В 01:05 UTC таймер lr7-rabbit-daily.timer запускает ~/lr7/rabbit-daily.sh. В ~/lr7/backups/rabbit-<UTC> сохраняются definitions.json и SHA256SUMS. Экспорт содержит настройки пользователей и хеши паролей, хранить вне Git. Сообщения очередей в экспорт не входят.

Для установки скопировать скрипт в ~/lr7, оба файла lr7-rabbit-daily.* в /etc/systemd/system. Выполнить sudo systemctl daemon-reload и sudo systemctl enable --now lr7-rabbit-daily.timer. Проверить sudo journalctl -u lr7-rabbit-daily.service -o cat.

Задача Windows CarpetShop-LR7-RabbitMQ в 04:25 по Москве получает последний готовый архив по SSH. Нужны сеанс пользователя, доступ к узлу и SSH-ключ. Для ручного запуска копии скрипта из репозитория задать LR7_HOST. DPAPI CurrentUser и проверка SHA256 аналогичны PostgreSQL. Каталог %LOCALAPPDATA%\CarpetShop\LR7-RabbitMQ. Проверять verified.log и свободное место. Автоматического удаления нет.
