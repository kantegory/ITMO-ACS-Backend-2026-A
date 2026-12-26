# ЛР5. Настройка конфигурации Ansible

Плейбуки настраивают локальную ВМ Debian 13 в VirtualBox и запускают API интернет-магазина ковров из соседнего каталога `lab3`. Ansible работает внутри Debian с `ansible_connection=local`. Windows используется для передачи исходников и проверки API. WSL не требуется.

## Подготовка

Проверено на Debian 13.4, Python 3.13.5 и Ansible Core 2.19.11. ВМ имеет 6 виртуальных процессоров, 8 ГиБ ОЗУ, системный диск 10 ГиБ и отдельный диск 15 ГиБ. Нужен доступ к репозиториям Debian, Docker Hub и npm.

В VirtualBox для NAT задайте проброс TCP с 127.0.0.1 хоста на ВМ. Порт 2222 ведёт на 22 (SSH), 8085 на 8085 (nginx). Проверьте доступ по SSH. Команды рассчитаны на уже настроенный доступ root по ключу.

В Debian от имени root выполните

```bash
apt update
apt install -y ansible-core
mkdir -p /root/lab5
lsblk -o NAME,SIZE,SERIAL,FSTYPE,MOUNTPOINTS
ls -l /dev/disk/by-id/
```

**Проверьте диск до запуска.** В storage.yml указаны путь by-id и серийный номер конкретного виртуального диска. Для другой ВМ замените оба значения после сверки. Плейбук рассчитан на отдельный диск ровно 15 ГиБ без разделов. Он создаёт ext4 только после проверки нулевого содержимого всего устройства. Повторно используется ext4 с меткой lab5-docker. Не указывайте системный диск или диск с данными. Монтирование в /var/lib/docker сохраняется по UUID в /etc/fstab. Пропуск storage не отменяет проверку метки в docker.yml.

## Передача проекта

Из каталога lab5 в PowerShell выполните

```powershell
$files = (Get-ChildItem -File *.yml,*.ini,*.cfg).FullName
scp.exe -P 2222 @files root@127.0.0.1:/root/lab5/
.\stage.ps1
ssh -p 2222 root@127.0.0.1
```

Скрипт собирает app.tgz из lab3 без .env и node_modules. После изменения исходников повторите передачу архива. При распаковке ранее удалённые из проекта файлы могут остаться на ВМ.

## Запуск в Debian

```bash
cd /root/lab5
ansible-inventory --graph
ansible-playbook site.yml --syntax-check
ansible-playbook site.yml --list-tags
ansible-playbook site.yml
```

| Тег | Действие |
| --- | --- |
| check | Проверка Debian, локального подключения и Python |
| setup | Установка Git, curl, сертификатов и nginx, создание /opt/carpetshop |
| storage | Проверка и монтирование диска Docker |
| docker | Установка Docker Engine, CLI, Compose и Buildx, запуск службы |
| deploy | Распаковка app.tgz, сборка и запуск восьми контейнеров, проверка API |
| nginx | Настройка прокси на порту 8085 и проверка обоих маршрутов |

Для обновления приложения после передачи архива выполните `ansible-playbook site.yml --tags deploy`. Для повторной настройки прокси используйте `--tags nginx`. Зависимости этих этапов должны быть уже установлены.

## Проверка

```bash
findmnt /var/lib/docker
nginx -t
cd /opt/carpetshop
docker compose ps
curl -fsS http://127.0.0.1:8000/health
```

Из Windows откройте [состояние шлюза](http://127.0.0.1:8085/health) и [каталог](http://127.0.0.1:8085/api/v1/carpets). Оба маршрута должны вернуть HTTP 200. Пустой массив items допустим для новой базы. Повторный запуск site.yml в проверенной среде дал ok=31, changed=0, failed=0, skipped=4.

## Ограничения стенда

Секреты JWT и межсервисного обмена создаются однократно в /opt/carpetshop/.env. Автоматическое создание администратора отключено. Внутренние сервисы используют учебные настройки lab3. Не открывайте стенд в Интернет. PostgreSQL хранит данные в /opt/carpetshop/dbs/postgres-data на системном диске. Проверяйте свободное место на обоих дисках. При смене IPv4 ВМ повторно примените тег nginx.
