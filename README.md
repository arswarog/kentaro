# Kentaro

Монорепозиторий: NestJS API + React SPA (Vite, без SSR).

## Стек

| Часть | Технологии |
| --- | --- |
| `apps/api` | NestJS 12 (ESM), Vitest, oxlint |
| `apps/web` | React 19, Vite 8, TypeScript |
| Инструменты | Yarn 4 (workspaces, `nodeLinker: node-modules`), Prettier |

## Структура

```
apps/
  api/   NestJS-приложение, все маршруты под /api
  web/   React SPA (Vite), dev-сервер проксирует /api на API
```

## Быстрый старт

```bash
yarn install
yarn start
```

- Web: <http://localhost:4200> (SPA, `strictPort`)
- API: <http://localhost:3000/api> (health: `/api/health`)

`yarn start` (он же `yarn dev`) запускает оба dev-сервера параллельно. Запросы `/api/*` с фронта проксируются на бэкенд, поэтому в браузере всё same-origin и CORS в dev не участвует. По отдельности: `yarn dev:api`, `yarn dev:web`.

## Скрипты (корень)

| Скрипт | Действие |
| --- | --- |
| `yarn start` / `yarn dev` | оба dev-сервера |
| `yarn build` | сборка api (`dist/`) и web (`dist/`) |
| `yarn test` | unit-тесты всех воркспейсов |
| `yarn lint` | oxlint во всех воркспейсах |
| `yarn format` | Prettier по `apps/**` |

E2E тесты API: `yarn workspace @kentaro/api test:e2e`.

## Конфигурация

- `PORT` — порт API (по умолчанию `3000`).
- `CORS_ORIGIN` — разрешённый origin (по умолчанию `http://localhost:4200`).
- `WEB_PORT` — порт dev-сервера Vite (по умолчанию `4200`, `strictPort`).
- `API_URL` — адрес API для прокси Vite (по умолчанию `http://localhost:3000`).

## Прод

```bash
yarn build
yarn workspace @kentaro/api start:prod   # node dist/main.js
```

Статика фронтенда — `apps/web/dist`; раздавайте её любым static-сервером и проксируйте `/api` на бэкенд (как в dev-режиме).
