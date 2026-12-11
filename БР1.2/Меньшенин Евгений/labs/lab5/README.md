# ЛР5: Настройка конфигурации Ansible

## Задача

Разработать конфигурацию Ansible для автоматической установки системных пакетов, настройки окружения и запуска сервисов на ВМ.

## Ход работы

Плейбук рассчитан на Ubuntu 24.04/26.04 amd64. Применяется на предоставленной ВМ 2.56.123.58 с 1 vCPU и 2 GB RAM через GitHub Actions. Отдельный small-vm профиль явно разрешает ограниченную ёмкость, создаёт 3 GiB swap, включает LimitedSwap и zswap. K3s без Traefik и ServiceLB не занимает порты существующего Caddy.

K3s v1.37.3+k3s1 и Helm 3.17.3 скачиваются с проверкой SHA-256. Systemd запускает Kubernetes после перезагрузки. Kubeconfig доступен root, Secrets шифруются на диске. На корневом диске ограничен read-ahead: исходные 8192 KiB создавали сильную конкуренцию за память при старте JVM и Go процессов.

После диагностики Ubuntu 26.04 с одобрения пользователя загружен upstream AppArmor compatibility fix для того же stacked container peer. Остальные запреты профиля и kernel restriction сохранены. Изменение распространяется на все containerd containers ВМ. Источник и лицензия включены в Ansible files.

Фактические результаты от 05.12.2026: Облачный Newman: 19 запросов, 26 assertions, 0 failures; бронирование создано, прочитано и отменено. k6 catalog smoke не выполнил SLO: p95 15.00 с (timeout 15 с), HTTP errors 46.15%, dropped iterations 11; общий RPS 0.839 включает setup/cleanup. Workflow красный из-за порогов нагрузки; rollout и acceptance успешны. Пайплайн: https://github.com/mezhendosina/ITMO-ACS-Backend-2026-A/actions/runs/47495172544. Evidence: labs/lab7/evidence/live-deployment.json и homeworks/hw10/evidence/cloud-validation.json.

## Вывод

Ansible фактически выполнил настройку ВМ через CI. K3s и Caddy активны. Результат ограниченной первоначальной проверки сохранён как историческое evidence; он не описывает текущее состояние.

Подробная инструкция: [документация](../../homeworks/hw9/docs/index.md).
