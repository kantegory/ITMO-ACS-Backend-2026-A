# PostgreSQL · ЛР7

На узле K3s скрипт ~/lr7/pg-daily.sh запускается в 01:00 UTC таймером lr7-pg-daily.timer. Пять баз выгружаются последовательно в ~/lr7/backups. Роли без паролей. Проверка: sudo journalctl -u lr7-pg-daily.service -o cat.

На Windows задача CarpetShop-LR7-PG в 04:20 по Москве забирает последнюю завершённую копию. Требуется сеанс пользователя и доступ по SSH. Для ручного запуска Receive-LR7.ps1 задать LR7_HOST с проверенным ключом узла. Архивы хранятся вне Git в %LOCALAPPDATA%\CarpetShop\LR7-PostgreSQL. Контролировать verified.log, свободное место и возраст копий. Автоудаления нет.

Для расшифровки в том же профиле Windows указать путь к архиву в $path. Работать в закрытом каталоге вне Git.

~~~powershell
Add-Type -AssemblyName System.Security
[IO.File]::WriteAllBytes("$path.tgz",[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($path),$null,'CurrentUser'))
~~~

Распаковать в отдельный каталог, проверить sha256sum -c SHA256SUMS, затем pg_restore в отдельную базу.
