#!/bin/bash
set -e

# Запускаем из корня проекта на Ubuntu. Здесь nginx хранит конфиги сайтов.
cp deploy/vacancies.conf /etc/nginx/sites-available/vacancies

# nginx читает только включённые сайты. Ссылка ведёт на тот же файл.
ln -sfn /etc/nginx/sites-available/vacancies /etc/nginx/sites-enabled/vacancies

# Отключаем стандартную страницу Ubuntu, сохраняя её исходный конфиг.
if [ -L /etc/nginx/sites-enabled/default ]; then
    unlink /etc/nginx/sites-enabled/default
fi

# При ошибке проверки set -e остановит скрипт до перезагрузки конфигурации.
nginx -t
systemctl reload nginx
