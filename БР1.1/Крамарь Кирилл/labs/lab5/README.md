# ЛР5. Настройка Ubuntu через Ansible

Mac выступает управляющей машиной. Ansible соединяется с Ubuntu по SSH и через sudo устанавливает пакеты, настраивает окружение и запускает службы. Запрос с Mac идёт через проброс порта Lima в Nginx на порту 8085. Nginx передаёт запрос Python-сервису на 127.0.0.1:18085 внутри ВМ.

### 1. Подготовить стенд

Для Mac с Apple Silicon установите Lima и Ansible (`brew install lima ansible`). В каталоге лабораторной выполните:

```sh
limactl start -y --name=itmo-lr5 ./lima.yaml
cat > inventory.ini <<INI
[web]
lab5 ansible_host=lima-itmo-lr5 ansible_ssh_common_args='-F $HOME/.lima/itmo-lr5/ssh.config'
INI
```

Для уже созданного стенда используйте `limactl start itmo-lr5`. Для отдельной Ubuntu 24.04 с Python 3, systemd, доступом к apt и sudo скопируйте inventory.example.ini в inventory.ini и укажите реальный SSH-адрес и пользователя. При запросе пароля sudo добавьте к запуску плейбука флаг -K. На Linux-ВМ должны быть свободны порты из group_vars/web.yml.

### 2. Применить конфигурацию

```sh
ansible web -m ping
ansible-playbook site.yml --syntax-check
ansible-playbook site.yml
ansible-playbook site.yml
```

Модуль ping проверяет SSH и запуск Python. Секция tasks описывает желаемое состояние. Файл group_vars/web.yml задаёт порты и имя окружения. Шаблоны Jinja подставляют значения в конфигурацию Nginx и файл окружения systemd. Обработчики перечитывают конфигурацию Nginx или перезапускают бэкенд при изменении соответствующих файлов. Задача systemd_service также возвращает остановленные службы в работу. При немедленном повторном запуске ожидается changed=0.

### 3. Проверить результат и показать работу

```sh
curl -i http://127.0.0.1:8085/health
limactl shell --workdir / itmo-lr5 systemctl is-enabled lab5 nginx
limactl shell --workdir / itmo-lr5 systemctl is-active lab5 nginx
```

Ответ содержит HTTP 200 и JSON с полями status и environment. Для показа восстановления на учебной ВМ выполните следующие команды:

```sh
limactl shell --workdir / itmo-lr5 sudo systemctl stop lab5
ansible-playbook site.yml
curl -i http://127.0.0.1:8085/health
```

После демонстрации остановите ВМ командой `limactl stop itmo-lr5`. Диск и конфигурация сохраняются для следующего запуска.
