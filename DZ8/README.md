# ДЗ8. Подготовка CI/CD для Fitness

## Публикация в GHCR и развёртывание на облачной ВМ

Облачный стенд запускается в кластере k3d `fitness` на ВМ. Добавьте в репозиторий GitHub `.github/workflows/fitness-cloud.yml`, `LAB7/fitness-project`, `LAB7/fitness.template.json` и `DZ8/deploy-k3d.sh`. Запустите **Fitness cloud images** в Actions. Из сводки успешного запуска возьмите адрес реестра и полный SHA. Workflow также запускается при изменениях исходников в `main`.

Скопируйте сценарий и шаблон на ВМ из корня репозитория. В PowerShell подставьте актуальный публичный адрес ВМ.

```powershell
scp -i "$env:USERPROFILE/.ssh/fitness-hw8" DZ8/deploy-k3d.sh LAB7/fitness.template.json hossein@VM_IP:
```

Через SSH создайте namespace и секрет реестра один раз. Используйте GitHub PAT с правом `read:packages` и доступом к пакетам Fitness. Токен вводится в скрытом запросе.

```bash
sudo docker exec k3d-fitness-server-0 kubectl create namespace fitness-cloud
sudo -v
python3 -c 'import base64,getpass,json; user=input("GitHub username: ").strip(); token=getpass.getpass("GHCR token: "); auth=base64.b64encode(f"{user}:{token}".encode()).decode(); print(json.dumps({"auths":{"ghcr.io":{"auth":auth}}}))' </dev/tty |
  sudo docker exec -i k3d-fitness-server-0 kubectl -n fitness-cloud create secret generic ghcr-pull --type=kubernetes.io/dockerconfigjson --from-file=.dockerconfigjson=/dev/stdin
```

Затем разверните версию из сводки Actions.

```bash
sudo bash ~/deploy-k3d.sh ghcr.io/owner/repo FULL_COMMIT_SHA ~/fitness.template.json
```

Сценарий создаёт две базы PostgreSQL с постоянными томами, сохраняет выданные пароли при повторном запуске, ждёт готовности трёх Deployment и проверяет `/health` внутри кластера. Публикация образов автоматизирована, запуск сценария доставки пока ручной.

Локальная проверка воспроизводит этапы будущего пайплайна на стенде ЛР7. В PowerShell 7 из корня backend выполните:

```powershell
./DZ8/Invoke-LocalPipeline.ps1
./DZ8/Invoke-LocalPipeline.ps1 -Deploy
```

Первая команда устанавливает зависимости по lock-файлу, собирает приложения и запускает тесты. Вторая дополнительно запускает скрипт ЛР7, ждёт готовности ресурсов Docker Desktop и запрашивает /health у Gateway внутри кластера.

Целевая архитектура описана в [ДЗ7](../DZ7/REPORT_DZ7_RU.md). Для облачного ДЗ8 остаётся настроить триггер в GitHub Actions, сборку и публикацию трёх образов в ECR по SHA коммита, развёртывание этих версий в EKS и проверку публичного API. Для этого понадобится доступная облачная среда. Локальный скрипт служит первоначальной проверкой.

## Запуск через GitHub Actions

Для запуска из GitHub разместите файл fitness-hw8-local.yml в .github/workflows. В checkout должны быть каталоги DZ8 и LAB7 вместе с LAB7/fitness-project. Workflow запускается вручную для ветки feat/hw8-local. Для доступности ручного запуска файл workflow должен также присутствовать в ветке по умолчанию. Нужен выделенный Windows self-hosted runner с меткой fitness-lab7, PowerShell 7, Node.js и доступом к Docker Desktop и его Kubernetes. Используйте runner в закрытом репозитории либо с доступом только для доверенных участников.

Локальный стенд проверяет автоматизацию сборки, тестов, развёртывания и HTTP-проверки. Публикация workflow и проверка запуска на GitHub выполняются отдельно. По заданию преподавателя целевой результат предусматривает реальное облако.
