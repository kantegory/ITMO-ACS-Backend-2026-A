# ЛР5. Настройка Job Search API через Ansible

Плейбук `site.yml` запускается с управляющего компьютера. Ansible читает адрес и SSH-пользователя из `inventory.yml` и применяет задачи к Ubuntu-серверу по SSH. На целевом сервере нужен Python 3.

## Запуск

Выполнить из каталога `labs/lab5`. Для новой Ubuntu-ВМ указать её адрес и SSH-пользователя в `inventory.yml`. При использовании домена для Nginx задать `jobsearch_server_name` в инвентаре.

Перед первым запуском подключиться к ВМ вручную с тем же адресом и SSH-пользователем, что в инвентаре.

```bash
ssh root@77.105.135.190
```

Для новой ВМ сверить отпечаток с данными провайдера или через консоль ВМ. При совпадении ввести `yes`, чтобы сохранить ключ в `~/.ssh/known_hosts`. После входа выполнить `exit` и продолжить.

```bash
python3 -m venv ~/venvs/itmo-ansible
source ~/venvs/itmo-ansible/bin/activate
python -m pip install 'ansible-core>=2.19,<2.20'

ansible-playbook -i inventory.yml site.yml --syntax-check
ansible-playbook -i inventory.yml site.yml --ask-pass
```

При входе по SSH-ключу опустить `--ask-pass`. Если пользователь подключается с правами обычного пользователя и для `sudo` нужен пароль, добавить `--ask-become-pass`.

Плейбук устанавливает системные пакеты, запускает Docker и Nginx, готовит служебную учётную запись и каталог `/opt/jobsearch`. При первом запуске на сервере генерируются пароль PostgreSQL и JWT-секрет. Для запуска приложения переиспользуются Compose-конфиг, сценарий деплоя и настройки Nginx из соседнего каталога `labs/lab4`. Исходники API берутся из ветки `hw4-lab2-hw5-lab3`. Buildbot из ДЗ6 управляется своей службой.

## Проверка

Повторный запуск той же команды при неизменных файлах и ревизии должен показать `changed=0` в `PLAY RECAP`. Доступность API можно проверить с управляющего компьютера.

```bash
curl -fsS -o /dev/null -w 'HTTP %{http_code}\n'   http://77.105.135.190/v1/skills
```
