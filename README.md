# Kentaro

Монорепозиторий: NestJS API + React SPA (Vite, без SSR). Кампании трекера Keitaro: своя копия
в SQLite, получение состояния из КТ, редактирование с хранением правок и отправкой в КТ.

## Стек

| Часть | Технологии |
| --- | --- |
| `apps/api` | NestJS 12 (ESM), TypeORM 1 + `better-sqlite3`, Vitest, oxlint |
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
cp .env.example .env      # вписать KEITARO_API_KEY
yarn start
```

- Web: <http://localhost:4200> (SPA, `strictPort`)
- API: <http://localhost:3000/api> (health: `/api/health`)

`yarn start` (он же `yarn dev`) запускает оба dev-сервера параллельно. Запросы `/api/*` с фронта
проксируются на бэкенд, поэтому в браузере всё same-origin и CORS в dev не участвует.
По отдельности: `yarn dev:api`, `yarn dev:web`.

При первом запуске список кампаний пуст — нажмите «Загрузить кампании из КТ» на странице списка
(это `POST /api/fetch`).

## Как это работает

Слои, в терминах git:

- **наша версия** — таблицы `campaigns`, `streams`, `stream_offers`, `offers` в SQLite
  (`DB_PATH`); в них пишут только `fetch`, `pull` и обновление каталога офферов;
- **состояние КТ** — `campaign_snapshots`: одна строка на кампанию, полученная `fetch`,
  живёт до `pull`;
- `POST /api/fetch` (все кампании) и `POST /api/campaigns/:id/fetch` — забирают кампанию,
  потоки и каталог офферов из Admin API. Новая кампания сразу применяется, известная —
  сравнивается с нашей версией: без отличий снапшот не создаётся, с отличиями — копится;
- `GET /api/campaigns/:id/remote` — та же структура, что у карточки, но из снапшота;
  сравнение и подсветка различий считаются на фронте;
- `POST /api/campaigns/:id/pull` — переносит снапшот в нашу версию и удаляет его;
  пропавшая в КТ кампания помечается `removed_at` (строки не удаляются).

`sameAsRemote` в списке и карточке показывает, совпадает ли наша версия с последним fetch.

### Редактирование

Правки хранятся на сервере в `campaign_changes`: по строке на изменённое поле
(`campaign`, `stream` или `stream_offer`), значения подмешиваются к нашей версии при чтении,
а `changes` в карточке перечисляет их для подсветки и отмены.

- правятся: кампания (`name`, `alias`, `state`, `notes`), потоки (`name`, `state`, `position`),
  офферы в потоке (доля, состояние, добавление);
- «убрать» оффер не удаляет его из потока, а ставит долю `0` — так требует постановка;
- `POST /api/campaigns/:id/push` сверяет нашу версию с текущей КТ и, если КТ успел измениться,
  отвечает `409 remote_changed` (сначала `fetch` + `pull`), не перезаписывая чужие изменения;
- при успехе отправляются `PUT /campaigns/:id` и `PUT /streams/:id` (набор офферов — целиком),
  ответы КТ становятся нашей версией, правки очищаются;
- `DELETE /api/campaigns/:id/draft` сбрасывает все правки, `DELETE .../draft/field` — одну.

Полный дизайн, DDL и контракты — `docs/plans/20261201-campaign-viewing.md`.

## API

| Метод | Путь | Назначение |
| --- | --- | --- |
| POST | `/api/fetch` | получить все кампании из КТ |
| POST | `/api/campaigns/:id/fetch` | получить одну кампанию |
| GET | `/api/campaigns` | список нашей версии |
| GET | `/api/campaigns/:id` | карточка: кампания, потоки, офферы |
| GET | `/api/campaigns/:id/remote` | карточка из снапшота (`404 no_remote_version`) |
| POST | `/api/campaigns/:id/pull` | применить снапшот |
| PATCH | `/api/campaigns/:id` | правка полей кампании |
| PATCH | `/api/campaigns/:id/streams/:streamId` | правка потока |
| PUT | `/api/campaigns/:id/streams/:streamId/offers/:offerId` | доля/состояние или добавление оффера |
| DELETE | `/api/campaigns/:id/streams/:streamId/offers/:offerId` | «убрать» оффер (доля 0) |
| POST | `/api/campaigns/:id/push` | отправить правки в КТ |
| DELETE | `/api/campaigns/:id/draft` | сбросить все правки |
| DELETE | `/api/campaigns/:id/draft/field` | отменить одну правку (`entityType`, `entityKey`, `field`) |
| GET | `/api/offers?q=` | каталог офферов для выбора |

Ошибки приходят как `{"code": "...", "message": "..."}`: `campaign_not_found`,
`no_remote_version`, `invalid_campaign_id`, `invalid_stream_id`, `invalid_offer_id`,
`stream_not_found`, `offer_not_found`, `invalid_field`, `unknown_offer`, `campaign_removed`,
`no_changes`, `remote_changed`, `fetch_in_progress`, `keitaro_unauthorized`,
`keitaro_unavailable`, `keitaro_bad_response`, `keitaro_rejected`, `internal_error`.

## Скрипты (корень)

| Скрипт | Действие |
| --- | --- |
| `yarn start` / `yarn dev` | оба dev-сервера |
| `yarn build` | сборка api (`dist/`) и web (`dist/`) |
| `yarn test` | unit-тесты всех воркспейсов |
| `yarn lint` | oxlint во всех воркспейсах |
| `yarn format` | Prettier по `apps/**` |

E2E тесты API: `yarn workspace @kentaro/api test:e2e` (работают на `:memory:` и подменённом
клиенте КТ, сеть и `.env` не нужны).

## Конфигурация

Переменные читаются из `.env` (ищется в `apps/api` и в корне репозитория).

| Переменная | По умолчанию | Назначение |
| --- | --- | --- |
| `PORT` | `3000` | порт API |
| `CORS_ORIGIN` | `http://localhost:4200` | разрешённый origin |
| `DB_PATH` | `./data/kentaro.sqlite` | файл SQLite (относительно рабочего каталога, в dev — `apps/api`) |
| `KEITARO_BASE_URL` | `https://keitaro-for-tests.etolegko.com/admin_api/v1` | Admin API |
| `KEITARO_API_KEY` | — (обязательна) | ключ в заголовке `Api-Key`; без неё API не стартует |
| `WEB_PORT` | `4200` | порт dev-сервера Vite (`strictPort`) |
| `API_URL` | `http://localhost:3000` | адрес API для прокси Vite |

## Прод

```bash
yarn build
yarn workspace @kentaro/api start:prod   # node dist/main.js
```

Статика фронтенда — `apps/web/dist`; раздавайте её любым static-сервером и проксируйте `/api`
на бэкенд (как в dev-режиме).

## Вне скоупа

История версий (правки хранятся только как текущий набор), создание и удаление потоков,
фильтры потоков, лендинги, триггеры, постбэки, статистика.
