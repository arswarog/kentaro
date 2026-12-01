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
  (`DB_PATH`); в них пишут только `fetch`, `pull` и обновление каталога офферов.
  `stream_offers` синхронизируются reconcile-ом по ключу `(stream_id, offer_id)`: оффер,
  пропавший из потока в КТ, не удаляется, а получает `removed_at` и фильтруется во всех
  чтениях; при возврате в КТ строка «воскрешается»;
- **состояние КТ** — `campaign_snapshots`: одна строка на кампанию, полученная `fetch`,
  живёт до `pull`;
- `POST /api/fetch` (все кампании) и `POST /api/campaigns/:id/fetch` — забирают кампанию,
  потоки и каталог офферов из Admin API. Новая кампания сразу применяется, известная —
  сравнивается с нашей версией: без отличий снапшот не создаётся, с отличиями — копится;
- `GET /api/campaigns/:id/remote` — та же структура, что у карточки, но из снапшота;
  сравнение и подсветка различий считаются на фронте;
- `POST /api/campaigns/:id/pull` — переносит снапшот в нашу версию и удаляет его;
  пропавшая в КТ кампания помечается `removed_at`, её офферы — тоже (строки не удаляются).
  Pending-правки офферов, которых больше нет в КТ, сбрасываются; локальные флаги сохраняются.

`sameAsRemote` в списке и карточке показывает, совпадает ли наша версия с последним fetch.

### Редактирование

Правки хранятся на сервере в `campaign_changes`: по строке на изменённое поле
(`campaign`, `stream` или `stream_offer`), значения подмешиваются к нашей версии при чтении,
а `changes` в карточке перечисляет их для подсветки и отмены.

- правятся: кампания (`name`, `alias`, `state`, `notes`), потоки (`name`, `state`, `position`),
  офферы в потоке (доля, состояние, добавление);
- **доли**: сумма долей в потоке — ровно `100`. При добавлении, возврате и удалении оффера
  незафиксированные офферы делят бюджет поровну целыми числами; остаток раздаётся по `+1`
  первым офферам по возрастанию `offerId`. Если собрать `100` нельзя (фиксы заняли бюджет,
  подвижным не хватает по `1%` или подвижных нет при `fixedSum ≠ 100`) — `422 share_split_impossible`;
- **фиксация доли** — локальный флаг `@fixed` в `campaign_changes` (префикс `@` = локальное
  поле: в КТ не уходит, в `changes`/счётчик правок не попадает). Постановка фикса не меняет
  доли; снятие фикса пересчитывает всех подвижных. Ручной ввод доли у активного оффера
  фиксирует её и пересчитывает остальных; ввод `0` = «убрать»; ввод `>0` у оффера с долей `0`
  возвращает его подвижным и сбрасывает фикс. Добавление оффера тоже сбрасывает старый фикс;
- фиксы переживают `push`, `fetch`, `pull` и «Сбросить правки»; фиксы офферов, добавить
  которых можно только из отброшенного черновика, при сбросе удаляются;
- «убрать» оффер не меняет его долю: ставится pending-пометка `removed`, оффер исключается
  из распределения и остаётся в списке как «убран». При push он не попадает в набор и
  удаляется из потока в КТ; после ответа его строка получает `removed_at`, но продолжает
  показываться как удалённая. Кнопка «вернуть» снимает пометку (фиксация сбрасывается),
  доли пересчитываются как при добавлении. Установить долю `0` в поле ввода нельзя
  (минимум `1`); удаление — только кнопкой «убрать»;
- `POST /api/campaigns/:id/push` сверяет нашу версию с текущей КТ и, если КТ успел измениться,
  отвечает `409 remote_changed` (сначала `fetch` + `pull`), не перезаписывая чужие изменения.
  В КТ уходят только pending-правки; fix-only черновик получает `400 no_changes`;
- при успехе отправляются `PUT /campaigns/:id` и `PUT /streams/:id` (набор офферов — целиком,
  без офферов с пометкой `removed` — КТ удаляет их из потока), ответы КТ становятся нашей
  версией, pending-правки очищаются, локальные фиксы сохраняются;
- `DELETE /api/campaigns/:id/draft` сбрасывает pending-правки (доли возвращаются к базе),
  фиксы остаются; `DELETE .../draft/field` — одну правку, кроме `share` и локальных полей.

### Создание кампании

«Создать кампанию» на списке открывает форму: название, гео-код (ISO 3166-1 alpha-2), оффер,
домен, группа, источник и URL редиректа (по умолчанию `https://www.google.com/`). Все списки —
живые из КТ (`GET /api/create-options`), локальный каталог офферов не нужен.

`POST /api/campaigns` создаёт кампанию с двумя потоками:

- «Google» — `position 1`, `regular`, `schema: redirect`, `action_type: http`,
  `action_payload` = URL редиректа, фильтр `country/accept/[GEO]`;
- «Offer» — `position 2`, `default`, `schema: landings`, оффер со `share: 100`.

Alias — случайные 8 hex. После создания сервис удаляет потоки, которые КТ мог создать сам,
и сразу тянет кампанию в SQLite (`fetchOne`), поэтому карточка открывается без повторного
fetch. Сбой создания потока — кампания best-effort уходит в архив, ответ `502 create_failed`
с её id; сбой только переноса в базу — `502 created_not_mirrored`, кампания остаётся в КТ.

Полный дизайн, DDL и контракты — `docs/plans/20261201-campaign-viewing.md`,
пересчёт долей и фиксация — `docs/plans/20261201-share-rebalance.md`,
создание кампании — `docs/plans/20261201-campaign-create.md`.

## API

| Метод | Путь | Назначение |
| --- | --- | --- |
| POST | `/api/fetch` | получить все кампании из КТ |
| POST | `/api/campaigns/:id/fetch` | получить одну кампанию |
| GET | `/api/create-options` | домены, группы, источники и офферы для формы создания |
| POST | `/api/campaigns` | создать кампанию с потоками «Google» и «Offer» |
| GET | `/api/campaigns` | список нашей версии |
| GET | `/api/campaigns/:id` | карточка: кампания, потоки, офферы |
| GET | `/api/campaigns/:id/remote` | карточка из снапшота (`404 no_remote_version`) |
| POST | `/api/campaigns/:id/pull` | применить снапшот |
| PATCH | `/api/campaigns/:id` | правка полей кампании |
| PATCH | `/api/campaigns/:id/streams/:streamId` | правка потока |
| PUT | `/api/campaigns/:id/streams/:streamId/offers/:offerId` | доля/состояние; `share>0` фиксирует долю и пересчитывает остальных; новый оффер — без `share` (доля считается) |
| PUT | `/api/campaigns/:id/streams/:streamId/offers/:offerId/fixed` | `{fixed: true\|false}`: зафиксировать/снять фиксацию (снятие пересчитывает) |
| PUT | `/api/campaigns/:id/streams/:streamId/offers/:offerId/removed` | `{removed: true\|false}`: убрать/вернуть оффер (доля сохраняется, возврат сбрасывает фиксацию) |
| DELETE | `/api/campaigns/:id/streams/:streamId/offers/:offerId` | «убрать» оффер (пометка `removed`); при push удаляется из КТ |
| POST | `/api/campaigns/:id/push` | отправить правки в КТ |
| DELETE | `/api/campaigns/:id/draft` | сбросить pending-правки (фиксы остаются) |
| DELETE | `/api/campaigns/:id/draft/field` | отменить одну правку (`entityType`, `entityKey`, `field`); `share` и локальные поля → 422 |
| GET | `/api/offers?q=` | каталог офферов для выбора |

Ошибки приходят как `{"code": "...", "message": "..."}`: `campaign_not_found`,
`no_remote_version`, `invalid_campaign_id`, `invalid_stream_id`, `invalid_offer_id`,
`stream_not_found`, `offer_not_found`, `invalid_field`, `unknown_offer`, `campaign_removed`,
`share_split_impossible`, `no_changes`, `remote_changed`, `fetch_in_progress`, `keitaro_unauthorized`,
`keitaro_unavailable`, `keitaro_bad_response`, `keitaro_rejected`, `internal_error`;
для создания — `invalid_body`, `invalid_campaign_name`, `invalid_geo_code`,
`invalid_google_url`, `invalid_domain_id`, `invalid_group_id`, `invalid_traffic_source_id`,
`unknown_domain`, `unknown_group`, `unknown_traffic_source`, `create_failed`,
`created_not_mirrored`.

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

История версий (правки хранятся только как текущий набор), ручное создание и удаление
кампаний и потоков (кроме шаблона «создавателя»), редактирование фильтров потоков, лендинги,
триггеры, постбэки, статистика.
