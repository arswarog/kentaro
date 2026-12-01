# Просмотр кампаний Keitaro (фаза 1: read-only + стейджинг для редактирования)

Статус: реализовано (фаза 1). Фактические имена файлов миграции и модулей — см. `apps/api/src`.
Стенд: `https://keitaro-for-tests.etolegko.com/admin_api/v1`, ключ в `.env` (`KEITARO_API_KEY`).

## Цель

Показать кампании трекера из собственной БД, уметь забирать состояние из КТ (`fetch`),
показывать отличия версии из КТ от нашей и применять её (`pull`). Редактирование,
push, история — вне скоупа этой фазы.

## Принятые решения

- **Слои.** «Наша версия» = таблицы `campaigns`/`streams`/`stream_offers`/`offers`,
  пишет в них только `fetch` (bootstrap), `pull` и синк каталога офферов.
  «Наша версия состояния КТ» = `campaign_snapshots.payload_json` (staging, по одной
  строке на кампанию). Правок пока нет, поэтому третьего слоя нет.
- **Git-словарь.** `fetch` — забрать из КТ в снапшот; `pull` — fast-forward снапшота в нашу
  версию; `push` появится вместе с редактированием.
- **Diff не хранится и не считается на бэкенде.** `GET /api/campaigns/:id/remote`
  возвращает ту же структуру, что карточка, но из снапшота; сравнение и подсветка — на фронте.
  Бэкенд отдаёт только флаг `sameAsRemote` (= снапшота нет).
- **БД.** TypeORM + `better-sqlite3` (в npm-тарболе лежат prebuilds, `gypfile:false` —
  сборка из исходников не требуется), `synchronize:false`, миграции через `migrationsRun`.
- **Снапшот хранит нормализованное дерево** `CampaignTree` (`{campaign, streams[]}`), а не
  сырой ответ КТ: поля вне скоупа (filters, triggers, landings, parameters, postbacks) не
  сохраняются.
- **Фронт.** React без `react-router` — hash-роутинг (`#/campaigns`, `#/campaigns/:id`).

## Схема БД (миграция `001_init`)

```sql
CREATE TABLE campaigns (
  id                   INTEGER PRIMARY KEY,
  alias                TEXT    NOT NULL,
  name                 TEXT    NOT NULL,
  state                TEXT    NOT NULL,
  type                 TEXT    NOT NULL,
  group_id             INTEGER,
  group_name           TEXT,
  domain_id            INTEGER,
  domain_name          TEXT,
  traffic_source_id    INTEGER,
  traffic_source_name  TEXT,
  cost_type            TEXT    NOT NULL,
  cost_value           REAL    NOT NULL DEFAULT 0,
  cost_currency        TEXT    NOT NULL,
  notes                TEXT    NOT NULL DEFAULT '',
  remote_created_at    TEXT    NOT NULL,
  remote_updated_at    TEXT    NOT NULL,
  synced_at            TEXT    NOT NULL,
  removed_at           TEXT
);
CREATE INDEX idx_campaigns_active ON campaigns (removed_at, remote_updated_at DESC);

CREATE TABLE streams (
  id             INTEGER PRIMARY KEY,
  campaign_id    INTEGER NOT NULL REFERENCES campaigns(id),
  position       INTEGER NOT NULL,
  name           TEXT    NOT NULL,
  state          TEXT    NOT NULL,
  type           TEXT    NOT NULL,
  schema         TEXT    NOT NULL,
  action_type    TEXT    NOT NULL,
  action_payload TEXT,
  weight         REAL    NOT NULL DEFAULT 0,
  synced_at      TEXT    NOT NULL,
  removed_at     TEXT
);
CREATE INDEX idx_streams_campaign ON streams (campaign_id, position);

CREATE TABLE offers (
  id              INTEGER PRIMARY KEY,
  name            TEXT,
  state           TEXT,
  payout_value    REAL,
  payout_currency TEXT,
  country         TEXT,
  synced_at       TEXT
);

CREATE TABLE stream_offers (
  id        INTEGER PRIMARY KEY,
  stream_id INTEGER NOT NULL REFERENCES streams(id),
  offer_id  INTEGER NOT NULL REFERENCES offers(id),
  share     INTEGER NOT NULL,
  state     TEXT    NOT NULL,
  UNIQUE (stream_id, offer_id)
);
CREATE INDEX idx_stream_offers_offer ON stream_offers (offer_id);

CREATE TABLE campaign_snapshots (
  campaign_id       INTEGER PRIMARY KEY,
  fetched_at        TEXT    NOT NULL,
  remote_updated_at TEXT,
  removed           INTEGER NOT NULL DEFAULT 0,
  payload_json      TEXT    NOT NULL
);
```

Инварианты:
- все `id` — идентификаторы КТ (`@PrimaryColumn`, не autoincrement);
- `campaign_snapshots` без FK: снапшот может существовать до появления кампании, но по
  принятому флоу bootstrap применяется сразу;
- `stream_offers` заменяются набором на поток (`DELETE WHERE stream_id` + `INSERT`);
- удалённое в КТ помечается `removed_at`, строки не удаляются;
- `offers` nullable: ссылка на оффер, которого нет в каталоге, создаёт заглушку (UI рисует `#id`);
- `PRAGMA foreign_keys = ON` через `prepareDatabase`.

## API

| Метод | Путь | Назначение |
|---|---|---|
| POST | `/api/fetch` | fetch всех кампаний КТ → снапшоты; новые кампании создаются и применяются сразу |
| POST | `/api/campaigns/:id/fetch` | fetch одной кампании |
| GET | `/api/campaigns` | список нашей версии |
| GET | `/api/campaigns/:id` | карточка нашей версии |
| GET | `/api/campaigns/:id/remote` | карточка из снапшота |
| POST | `/api/campaigns/:id/pull` | применить снапшот к нашей версии |

### GET /api/campaigns

```json
{ "items": [ {
  "id": 936, "name": "еуые", "alias": "63491c19", "state": "active", "type": "position",
  "groupName": "FORTESTS", "domainName": "kt-emulator.test", "trafficSourceName": "FORTESTS",
  "costType": "CPC", "costValue": 0, "costCurrency": "USD",
  "streamsCount": 2, "offersCount": 3,
  "syncedAt": "2026-12-01T10:40:05.000Z", "removedAt": null,
  "sameAsRemote": false, "remoteFetchedAt": "2026-12-01T14:20:00.000Z"
} ] }
```

Сортировка `remote_updated_at DESC, id DESC`. Удалённые кампании в списке остаются (бейдж),
`sameAsRemote` = `true`, если снапшота нет.

### GET /api/campaigns/:id

```json
{ "campaign": { "id": 936, "alias": "63491c19", "name": "еуые", "state": "active",
    "type": "position", "groupName": "FORTESTS", "domainName": "kt-emulator.test",
    "trafficSourceName": "FORTESTS", "costType": "CPC", "costValue": 0,
    "costCurrency": "USD", "notes": "",
    "remoteCreatedAt": "2026-11-30 18:37:46", "remoteUpdatedAt": "2026-12-01 09:55:05",
    "syncedAt": "2026-12-01T10:40:05.000Z", "removedAt": null },
  "streams": [ { "id": 1707, "position": 1, "name": "ываыва", "state": "active",
      "type": "regular", "schema": "landings", "actionType": "http",
      "actionPayload": null, "weight": 0,
      "offers": [ { "offerId": 18002, "share": 50, "state": "active",
          "name": "18002 Fungiclean [PARASITE-TH] [spin th -] OFFERIA v1",
          "payoutValue": 30, "payoutCurrency": "USD", "country": ["TH"] } ] } ],
  "sameAsRemote": false, "remoteFetchedAt": "2026-12-01T14:20:00.000Z" }
```

Потоки — `position ASC`; офферы — `share DESC, offerId ASC`; оффер без каталога —
`name:null, payoutValue:null`. 404 `campaign_not_found` — только если строки нет в БД.

### GET /api/campaigns/:id/remote

Та же структура (`campaign`, `streams`) плюс `fetchedAt`, `removedInRemote`.
Если кампания удалена в КТ: `removedInRemote: true`, `campaign: null`, `streams: []`.
404 `no_remote_version` — снапшота нет.

### POST /api/fetch, POST /api/campaigns/:id/fetch

```json
{ "campaigns": 1, "streams": 2, "offers": 170,
  "results": [ { "id": 936, "status": "pending" } ] }
```

`status`: `added` (не было, создано и применено), `pending` (снапшот ждёт `pull`),
`unchanged` (совпало, снапшот не создаётся, `synced_at` обновлён), `removed` (пропала в КТ,
снапшот с `removed:true`). Каталог `offers` применяется сразу. 409 `fetch_in_progress`.

Алгоритм:
1. Фаза выборки (сеть, без БД): `GET /campaigns` (пагинация `limit=100` до неполной страницы)
   либо `GET /campaigns/:id`; `GET /campaigns/:id/streams`; `GET /offers`;
   `GET /traffic_sources` — названия источника. Всё нормализуется в `CampaignTree`.
2. Фаза применения (одна транзакция, без `await` между запросами к БД; единственное
   соединение better-sqlite3 синхронное, держать `BEGIN` через сеть нельзя):
   upsert кампании/потоков, замена `stream_offers`, каталог, снапшот или `synced_at`.

### POST /api/campaigns/:id/pull

`{"pulled": true}`; 404 `no_remote_version`. В транзакции: колонки кампании, наборы потоков
(пропавшие → `removed_at`) и `stream_offers`, удаление снапшота. Для `removed:true` —
`removed_at` кампании и её потоков.

### Ошибки

Коверт `{"code":"...","message":"..."}` через exception filter.

| code | HTTP |
|---|---|
| `invalid_campaign_id` | 400 |
| `campaign_not_found` | 404 |
| `no_remote_version` | 404 |
| `fetch_in_progress` | 409 |
| `keitaro_unauthorized` | 502 |
| `keitaro_bad_response` | 502 |
| `keitaro_unavailable` | 504 |
| `internal_error` | 500 |

## Конфигурация

`.env.example`:

```
PORT=3000
CORS_ORIGIN=http://localhost:4200
DB_PATH=./data/kentaro.sqlite
KEITARO_BASE_URL=https://keitaro-for-tests.etolegko.com/admin_api/v1
KEITARO_API_KEY=
```

Отсутствие `KEITARO_API_KEY` — падение на старте с внятным текстом. Зависимости:
`@nestjs/config`, `@nestjs/typeorm`, `typeorm`, `better-sqlite3`, `@types/better-sqlite3`.

## Файлы (предполагаемая раскладка)

```
apps/api/src/
  config/config.ts                    типизированное чтение env
  db/entities/{campaign,stream,stream-offer,offer,campaign-snapshot}.entity.ts
  db/migrations/1796130086125-init.ts
  keitaro/keitaro.client.ts           fetch, пагинация, ошибки
  keitaro/keitaro.types.ts            wire-DTO по openapi.json
  campaigns/campaign.tree.ts          CampaignTree + нормализация
  campaigns/campaigns.repository.ts   DAL: чтение списка/карточки, запись снапшота
  campaigns/fetch.service.ts          две фазы + mutex
  campaigns/pull.service.ts
  campaigns/campaigns.controller.ts
  campaigns/dto/*.ts
  common/http-exception.filter.ts
apps/web/src/
  api/client.ts, api/types.ts
  router/hash-router.ts
  pages/CampaignsPage.tsx, pages/CampaignPage.tsx
  components/{CampaignList,StreamTable,OffersTable,RemoteComparison,Badge,Banner}.tsx
```

## Шаги

### 1. Конфиг, зависимости, TypeORM
- [ ] Добавить зависимости, `.env.example`, раздел конфигурации в README.
- [ ] `ConfigModule.forRoot({ isGlobal: true })`, `TypeOrmModule.forRootAsync` (`better-sqlite3`,
      `DB_PATH`, `synchronize:false`, `migrationsRun:true`, явный список entities и миграций —
      в ESM авто-глоб по маске не работает), `prepareDatabase` с `PRAGMA foreign_keys=ON`.
- Проверка: `yarn dev:api` поднимается, `data/kentaro.sqlite` создан.

### 2. Миграция и сущности
- [ ] `001-init.ts` с DDL выше; entities с `@PrimaryColumn`; DAL-репозиторий.
- Проверка: `sqlite3 data/kentaro.sqlite '.schema'` показывает 5 таблиц и индексы;
      повторный запуск миграций идемпотентен.

### 3. KeitaroClient
- [ ] Обёртка над `fetch`: `Api-Key`, `AbortSignal.timeout(10_000)`, пагинация,
      `KeitaroError` с `status/method/path`, тело в сообщении ≤200 символов.
- [ ] Unit-тесты (vitest, мок `fetch`): 401 → `keitaro_unauthorized`, таймаут →
      `keitaro_unavailable`, не-JSON → `keitaro_bad_response`, пагинация 100+1, обрезка `baseUrl`.
- Проверка: ручной прогон против стенда — 1 кампания, 2 потока, 170 офферов, 1 источник.

### 4. FetchService
- [ ] Две фазы, mutex (409), статусы `added|pending|unchanged|removed`, нормализация
      фильтров/полей вне скоупа отбрасывается, `offers`-заглушки.
- [ ] Unit-тесты нормализатора на фикстурах стенда (кампания 936: 2 потока, офферы
      18002/18004 с share 50/50 и 100).
- Проверка: `POST /api/fetch` → строки в БД; повторный → `unchanged`; правка имени в админке
      КТ → `pending`; параллельный второй запрос → 409.

### 5. Чтение, remote, pull
- [ ] `GET /campaigns`, `GET /campaigns/:id`, `GET /campaigns/:id/remote`, `POST /campaigns/:id/pull`,
      фильтр ошибок, валидация `:id`.
- [ ] E2E (supertest + подмена `KeitaroClient`): fetch → list (`sameAsRemote:false`) → remote
      (структура совпадает с detail) → pull → detail новые значения → повторный pull 404;
      кампания, удалённая в КТ → `removedInRemote:true` → pull → `removedAt` в списке.
- Проверка: curl-сценарий ниже.

### 6. Фронт
- [ ] `api/client.ts` + типы, hash-роутер, страница списка (пустое состояние → `POST /api/fetch`,
      кнопка «Обновить из КТ», бейджи «в КТ есть изменения» / «удалена в КТ», относительное время).
- [ ] Страница кампании: мета, действия `fetch`/`pull`, потоки и офферы, переключатель
      «Наша версия / Версия из КТ / Сравнение», клиентский `diffTrees` с подсветкой.
- [ ] Ошибки: инлайн-баннер с `code`, 409 и 502/504 — человеческие тексты.
- Проверка: браузер — список, карточка, сравнение, pull, состояние «удалена в КТ».

### 7. Документация и финальная проверка
- [ ] README: эндпоинты, переменные окружения, сценарий «впервые запустил».
- [ ] `yarn lint`, `yarn test`, `yarn build`; e2e API.

## Ручной приёмочный сценарий

```bash
curl -X POST localhost:3000/api/fetch
curl localhost:3000/api/campaigns
curl localhost:3000/api/campaigns/936
# правка имени кампании в админке КТ
curl -X POST localhost:3000/api/campaigns/936/fetch
curl localhost:3000/api/campaigns            # sameAsRemote:false
curl localhost:3000/api/campaigns/936/remote # новая версия
curl -X POST localhost:3000/api/campaigns/936/pull
curl localhost:3000/api/campaigns/936        # новые значения, sameAsRemote:true
```

## Риски и ограничения

- Стенд отдаёт только свои кампании (у ключа — одна, id 936); коллекционный сценарий
  проверяется на одной кампании.
- `GET /campaigns/:id/streams` может ответить 404 (удалена между запросами) — трактуем как
  «потоков нет», кампания уйдёт в `removed` при следующем fetch.
- Время КТ приходит без таймзоны (`YYYY-MM-DD HH:mm:ss`) — храним как есть, не парсим.
- У стенда нет `updated_at` у потоков; diff потоков строится по полям, не по времени.
- Редактирование, push, история, фильтры/лендинги/триггеры — вне скоупа.
