#set page(
  paper: "a4",
  margin: (top: 2cm, bottom: 2cm, left: 3cm, right: 1.5cm),
)

#set text(
  font: ("Times New Roman", "Liberation Serif"),
  size: 14pt,
  lang: "ru",
)

#set par(justify: true)

#show heading: it => {
  set text(size: 14pt)
  it
  v(0.5cm)
}

#show raw.where(block: true): set text(size: 10pt)

#align(center)[
  #text(weight: "bold")[
    САНКТ-ПЕТЕРБУРГСКИЙ НАЦИОНАЛЬНЫЙ\
    ИССЛЕДОВАТЕЛЬСКИЙ УНИВЕРСИТЕТ ИТМО
  ]
]

#v(4cm)

#align(center)[
  #text(size: 18pt)[*Дисциплина:* Бэк-энд разработка]
  #v(0.5cm)
  #text(size: 18pt)[Отчет]
  #v(0.5cm)
  #text(size: 18pt)[Домашняя работа №6]
]

#v(3cm)

#align(right)[
  Выполнил:
  #v(0.3cm)
  Малахов Алексей Витальевич
  #v(0.3cm)
  Группа К3439
  #v(0.8cm)
  Проверил:\
  Добряков Д. И.
]

#v(1fr)

#align(center)[
  Санкт-Петербург

  2026 г.
]

#pagebreak()

= Задача

Настроить автодеплой бэкенд-приложения на удалённый сервер с помощью GitHub Actions с триггером на обновление кода в определённой ветке.

= Ход работы

== Схема

Приложение и сервер — из ЛР4 (https://48-102-171-97.sslip.io). При push в `main` образы сервисов собираются в GitHub Actions и публикуются в GitHub Container Registry, после чего сервер по SSH скачивает новые образы и перезапускает контейнеры. На самом сервере ничего не собирается — при 1 vCPU сборка там занимала около 30 минут.

#figure(
  image("img/pipeline.png", width: 100%),
  caption: [Процесс деплоя],
)

== Подготовка сервера

Для CI создан отдельный пользователь без sudo, только с доступом к Docker, и отдельный SSH-ключ:

```bash
useradd -m -s /bin/bash deploy
usermod -aG docker deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
echo 'ssh-ed25519 AAAA... github-actions-deploy' > /home/deploy/.ssh/authorized_keys
chown -R deploy:deploy /opt/rental
```

В секреты репозитория (Settings → Secrets → Actions) добавлены `SSH_HOST`, `SSH_USER`, `SSH_KEY` и `SSH_KNOWN_HOSTS` — ключ хоста, чтобы не отключать проверку `StrictHostKeyChecking`.

== Compose для деплоя

`homeworks/hw6/docker-compose.yml` отличается от ЛР4 тем, что вместо `build` используются готовые образы с тегом коммита:

```yaml
  api-gateway:
    image: ghcr.io/alexzomai/rental-api-gateway:${IMAGE_TAG:-latest}
    environment:
      APP_VERSION: ${IMAGE_TAG:-latest}
```

Чтобы было видно, какая версия задеплоена, `GET /health` в api-gateway возвращает `version` из `APP_VERSION`.

== Workflow

Файл `.github/workflows/deploy-malakhov.yml` (GitHub читает workflow только из корня репозитория). Запускается при push в `main`, если изменились сервисы, compose или сам workflow, а также вручную. Условие `if: github.repository == ...` нужно, чтобы workflow не запускался в репозитории преподавателя.

```yaml
on:
  push:
    branches: [main]
    paths:
      - "БР1.2/Малахов Алексей/labs/lab4/services/**"
      - "БР1.2/Малахов Алексей/homeworks/hw6/docker-compose.yml"
      - ".github/workflows/deploy-malakhov.yml"
  workflow_dispatch:
```

Джоба `build` — matrix из 7 сервисов, собираются параллельно и пушатся в GHCR с тегами `:<sha>` и `:latest`:

```yaml
      - uses: docker/build-push-action@v6
        with:
          context: ${{ env.APP_DIR }}/labs/lab4/services/${{ matrix.service }}
          push: true
          tags: |
            ${{ env.REGISTRY }}/rental-${{ matrix.service }}:${{ env.IMAGE_TAG }}
            ${{ env.REGISTRY }}/rental-${{ matrix.service }}:latest
          cache-from: type=gha,scope=${{ matrix.service }}
          cache-to: type=gha,mode=max,scope=${{ matrix.service }}
```

Джоба `deploy` запускается после сборки: копирует compose на сервер, записывает `IMAGE_TAG` в `.env`, логинится в GHCR временным `GITHUB_TOKEN`, делает `pull` и `up -d`:

```yaml
      - name: Pull images and restart
        run: |
          ssh -i ~/.ssh/deploy_key "${{ secrets.SSH_USER }}@${{ secrets.SSH_HOST }}" bash -s <<EOF
          set -euo pipefail
          cd /opt/rental
          sed -i '/^IMAGE_TAG=/d' .env && echo "IMAGE_TAG=${IMAGE_TAG}" >> .env
          echo "${{ secrets.GITHUB_TOKEN }}" | docker login ghcr.io -u "${{ github.actor }}" --password-stdin
          docker compose pull --quiet
          docker compose up -d --remove-orphans
          docker logout ghcr.io
          docker image prune -f
          EOF
```

Последний шаг — smoke test: ждёт, пока `/health` вернёт `version`, равный SHA коммита, иначе деплой считается упавшим.

== Проверка

Первый запуск — коммит с самим workflow, второй — изменение кода api-gateway (вывод версии в лог при старте). Оба отработали автоматически по push в `main`.

#figure(
  image("img/runs.png", width: 100%),
  caption: [Запуски workflow],
)

#figure(
  image("img/run1.png", width: 100%),
  caption: [Джобы запуска: 7 сборок и деплой],
)

#figure(
  image("img/deploy-log.png", width: 100%),
  caption: [Лог джобы deploy второго запуска],
)

#figure(
  image("img/verify.png", width: 100%),
  caption: [На сервере версия последнего коммита],
)

= Вывод

Настроен автодеплой через GitHub Actions: push в `main` собирает образы, публикует их в GHCR и обновляет контейнеры на сервере, в конце проверяется, что задеплоена нужная версия. Повторный деплой с кэшем сборки занимает около 2 минут.
