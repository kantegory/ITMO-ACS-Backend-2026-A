# express-typeorm-boilerplate (монолит)

Монолитный бэкенд интернет-магазина ковров (CarpetShop) на express + TypeORM.
Микросервисная версия вынесена в отдельный проект `../carpetshop-microservices`.

## Запуск

```bash
npm install
npm run dev    # режим разработки (tsx --watch, читает .env)
```

Прод-сборка:

```bash
npm run build
npm start
```

## Что есть

- Авторизация по JWT
- Конфигурация через переменные среды
- Пользовательская модель и роли (ADMIN/SELLER/CUSTOMER)
- Контроллеры через [routing-controllers](https://github.com/typestack/routing-controllers)
- EntityController и обвязка для автодокументирования через swagger
- Домен: категории, ковры, изображения, отзывы, корзина, заказы

> Старый файл `src/app.ts` помечен как `@deprecated` с отсылкой к микросервисам —
> в этом (монолитном) проекте это основная точка входа, отсылку можно игнорировать.
