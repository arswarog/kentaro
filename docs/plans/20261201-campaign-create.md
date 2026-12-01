# Создание кампании в Keitaro («создаватор»)

Статус: реализовано.

## Overview

Кнопка «Создать кампанию» на списке кампаний и `POST /api/campaigns`: по названию, гео-коду,
ID оффера, домену, группе, источнику и URL редиректа создаёт в Keitaro кампанию с двумя потоками:

1. **Google** — `position: 1`, `type: regular`, `schema: redirect`, `action_type: http`,
   `action_payload: <googleUrl>`, фильтр `country/accept/[GEO]`; ловит весь трафик из страны
   и редиректит на гугл;
2. **Offer** — `position: 2`, `type: default`, `schema: landings`, `action_type: http`,
   `offers: [{offer_id, share: 100, state: active}]`; ловит всех остальных (default flow).

После создания кампания сразу зеркалируется в SQLite через существующий `fetchOne`, ответ —
`201 CampaignDetailDto`, фронт переходит на карточку.

## Принятые решения

| Вопрос | Решение |
| --- | --- |
| Точка входа | Форма в SPA + `POST /api/campaigns` |
| Домен/группа/источник | Селекты в форме, списки из новых эндпоинтов КТ |
| Цель редиректа | Поле с дефолтом `https://www.google.com/` |
| Зеркало | Сразу `fetchOne` после создания |
| Alias | Случайные 8 hex, в форму не выносится |
| Сбой после создания | Best-effort архив кампании в КТ + `502 create_failed` |
| Сбой только зеркалирования | `502 created_not_mirrored`, без архивации |

## Context (from discovery)

- `apps/api/src/keitaro/keitaro.client.ts` — только GET списков/карточки и PUT; `request`
  парсит JSON всегда, для пустого ответа `DELETE` нужна доработка; `406` сейчас падает в
  `bad_response`, хотя КТ отвечает им на ошибки валидации (проверено: `POST /campaigns {}`
  на тестовом КТ → `406 {"error":"name is required"}`).
- `apps/api/src/keitaro/keitaro.types.ts` — wire-DTO кампании/потока/оффера/источника.
- OpenAPI КТ (`https://admin-api.docs.keitaro.io/openapi.json`): `POST /campaigns` требует
  `name`+`alias`; `POST /streams` требует `campaign_id/name/type/schema/action_type`, фильтры —
  `filters: [{name, mode, payload[]}]`, офферы — `offers: [{offer_id, share, state?}]`;
  `DELETE /campaigns/:id` — «в архив», `DELETE /streams/:id` — удаление потока.
- Тестовый КТ (`KEITARO_BASE_URL`): домен 1813, группа 10332, источник 836, офферы с
  `country`. `POST /campaigns` и `POST /streams` реализованы и валидируют тело.
- `apps/api/src/campaigns/fetch.service.ts` — `fetchOne(id)` пишет новую кампанию в SQLite
  (`status: added`) и возвращает `FetchReport`; `CampaignsQuery.detail(id)` собирает DTO.
- `apps/api/src/campaigns/campaigns.controller.ts` — `positiveId`, `ApiError`,
  `ApiExceptionFilter` маппит `KeitaroError` (`rejected` → 422, `unavailable` → 504, прочее → 502).
- `apps/api/test/campaigns.e2e-spec.ts` — `FakeKeitaroClient` через `overrideProvider(KeitaroClient)`.
- `apps/web/src/router/hash-router.ts` — `navigate('#/campaigns/:id')`; `CampaignPage` грузит
  карточку по id.
- `yarn dev` поднимает API+SPA; `.env` с ключом тестового КТ уже есть.

## Development Approach

- Regular (не TDD) для клиента/сервиса/UI: тест пишется в той же задаче, что и код.
- Каждая задача заканчивается зелёными `yarn workspace @kentaro/api test`,
  `yarn workspace @kentaro/api test:e2e`, `yarn lint` там, где затронут код.
- Перед финализацией тел потоков — фактическая проверка на тестовом КТ (см. Task 1).
- Пункты отмечаются `[x]` сразу после выполнения.

## Testing Strategy

- Unit (vitest): `keitaro.client.spec.ts` — POST/GET/DELETE, пустое тело, 406; новый
  `campaign-create.service.spec.ts` — payload-ы, валидация, cleanup, зеркалирование.
- E2E (vitest+supertest, `:memory:`): расширенный `FakeKeitaroClient`; `POST /api/campaigns`,
  `GET /api/create-options`, 422-сценарии, состояние SQLite после создания.
- Web: `yarn build`, `yarn lint`; ручной прогон в браузере на dev-сервере.

## Progress Tracking

- `[ ]` — запланировано; `[x]` — выполнено; `⚠️` — блокер; `➕` — найденная задача.

## Solution Overview

1. **`KeitaroClient`** получает create/delete-методы и списки доменов/групп; `request`
   допускает пустой ответ.
2. **`CampaignCreateService`** — валидация → сверка id с живыми списками → создание кампании →
   удаление автосозданных потоков → два `POST /streams` → `fetchOne` → `query.detail`.
3. **`POST /api/campaigns`** в `CampaignsController`; **`GET /api/create-options`** — отдельный
   `OptionsController`.
4. **SPA**: `CreateCampaignDialog` на `<dialog>`, кнопка в шапке `CampaignsPage`.
5. **Ошибки**: `ApiError` для валидации; `KeitaroError` проходит через существующий фильтр;
   сбои оркестрации — `create_failed` / `created_not_mirrored`.

## Technical Details

### `GET /api/create-options`

```json
{
  "domains":        [{ "id": 1813, "name": "kt-emulator.test", "state": "active" }],
  "groups":         [{ "id": 10332, "name": "FORTESTS" }],
  "trafficSources": [{ "id": 836, "name": "FORTESTS", "state": "active" }]
}
```

Каждый вызов ходит в КТ; элементы со `state === 'deleted'` отбрасываются; `state` неактивных
отдаётся как есть (фронт помечает `(disabled)`).

### `POST /api/campaigns`

```json
{
  "name": "DE Detox",
  "geoCode": "DE",
  "offerId": 18002,
  "googleUrl": "https://www.google.com/",
  "domainId": 1813,
  "groupId": 10332,
  "trafficSourceId": 836
}
```

Валидация (все ошибки — `422`, `{code, message}`, до любых записей в КТ):

| Поле | Правило | Код |
| --- | --- | --- |
| `name` | строка, trim, 1…255 | `invalid_campaign_name` |
| `geoCode` | `/^[A-Za-z]{2}$/`, верхний регистр | `invalid_geo_code` |
| `googleUrl` | опционален, дефолт `https://www.google.com/`; абсолютный `http(s)` | `invalid_google_url` |
| `offerId` | положительное целое | `invalid_offer_id` |
| `domainId` | положительное целое | `invalid_domain_id` |
| `groupId` | положительное целое | `invalid_group_id` |
| `trafficSourceId` | положительное целое | `invalid_traffic_source_id` |
| существование | id есть в живых списках КТ | `unknown_offer` / `unknown_domain` / `unknown_group` / `unknown_traffic_source` |

Создание:

1. `createCampaign({ name, alias: randomHex8, type: 'position', domain_id, group_id,
   traffic_source_id })`;
2. `listCampaignStreams(newId)` → `deleteStream` для каждого (КТ может создать дефолтный поток);
3. `createStream(google)`:
   `{ campaign_id, name: 'Google', type: 'regular', schema: 'redirect', action_type: 'http',
   action_payload: googleUrl, position: 1,
   filters: [{ name: 'country', mode: 'accept', payload: [geo] }] }`;
4. `createStream(offer)`:
   `{ campaign_id, name: 'Offer', type: 'default', schema: 'landings', action_type: 'http',
   position: 2, offers: [{ offer_id, share: 100, state: 'active' }] }`;
5. `fetchOne(newId)`, затем `CampaignsQuery.detail(newId)` → `201`.

Сбои:

- любой шаг 2–4 → `archiveCampaign(newId)` best-effort, лог `{campaignId, step, error}`,
  наружу `502 create_failed` с id кампании в сообщении;
- `fetchOne`/`detail` упали → `502 created_not_mirrored` (без архивации), id в сообщении.

## What Goes Where

| Слой | Файл | Изменение |
| --- | --- | --- |
| Keitaro wire | `apps/api/src/keitaro/keitaro.types.ts` | `KeitaroDomain`, `KeitaroGroup`, `KeitaroCampaignCreate`, `KeitaroStreamCreate` |
| Keitaro client | `apps/api/src/keitaro/keitaro.client.ts` | `createCampaign`, `createStream`, `archiveCampaign`, `deleteStream`, `listDomains`, `listGroups`; пустое тело; `406` → `rejected` |
| Сервис | `apps/api/src/campaigns/campaign-create.service.ts` (новый) | валидация, оркестрация, cleanup, зеркалирование |
| Контроллеры | `apps/api/src/campaigns/campaigns.controller.ts`, `create-options.controller.ts` (новый) | `POST /campaigns`, `GET /create-options` |
| Модуль | `apps/api/src/campaigns/campaigns.module.ts` | провайдер/контроллер |
| Web API | `apps/web/src/api/client.ts`, `types.ts` | `createOptions`, `createCampaign`, типы |
| Web UI | `apps/web/src/components/CreateCampaignDialog.tsx` (новый), `pages/CampaignsPage.tsx`, `index.css` | модалка, кнопка, стили |
| Тесты | `keitaro.client.spec.ts`, `campaign-create.service.spec.ts` (новый), `test/campaigns.e2e-spec.ts` | см. Testing Strategy |
| Docs | `README.md` | API-таблица, раздел про создание, коды ошибок, «Вне скоупа» |

## Implementation Steps

### Task 1: `KeitaroClient` и типы

- `[x]` Добавить wire-типы create-запросов и доменов/групп.
- `[x]` Реализовать методы; `request` возвращает `undefined` для пустого тела (204/`""`).
- `[x]` Добавить `406` в ветку `rejected`.
- `[x]` Проверить на тестовом КТ фактическую форму потока-редиректа: `action_payload` vs
  `action_options`; при отказе — подобрать принимаемую форму и зафиксировать в плане.
- `[x]` Unit-тесты клиента: тела POST, `DELETE` без тела, URL `/domains` `/groups`, 406.
- Acceptance: `yarn workspace @kentaro/api test` зелёный; curl-проба `POST /streams` принята КТ.

### Task 2: `CampaignCreateService`

- `[x]` Парсер/валидатор тела с кодами из таблицы.
- `[x]` Параллельная сверка `offerId/domainId/groupId/trafficSourceId` с живыми списками.
- `[x]` Оркестрация создания + удаление авто-потоков + два потока.
- `[x]` Cleanup (`archiveCampaign`) и `create_failed` / `created_not_mirrored`.
- `[x]` `createOptions()` для контроллера.
- `[x]` Unit-тесты: happy path payload-ы, все отказы валидации без `createCampaign`,
  падение на потоке → архив, падение `fetchOne` → без архива.
- Acceptance: unit-тесты зелёные, в payload-ах ровно два потока с нужными полями.

### Task 3: контроллеры, модуль, e2e

- `[x]` `POST /campaigns` + `OptionsController`.
- `[x]` Расширить `FakeKeitaroClient`: create/delete/list домены и группы; `createCampaign`
  выдаёт следующий id и, как КТ, автосоздаёт поток, чтобы тест ловил cleanup.
- `[x]` E2E: 201 и карточка с двумя потоками; SQLite (`GET /api/campaigns/:id`) содержит их;
  `GET /api/create-options`; `422 unknown_offer` без вызова создания; `invalid_geo_code`.
- Acceptance: `test:e2e` зелёный.

### Task 4: SPA

- `[x]` `api.createOptions()` / `api.createCampaign()` и типы.
- `[x]` `CreateCampaignDialog`: загрузка списков, поля, дефолты, pending/error, `<dialog>`.
- `[x]` Кнопка в шапке `CampaignsPage`, `navigate` на карточку, обновление списка при закрытии.
- `[x]` Стили модалки.
- Acceptance: `yarn build` и `yarn lint`; ручной прогон в браузере.

### Task 5: Документация и приёмка

- `[x]` README: создание кампании, новые пути, коды ошибок, «Вне скоупа».
- `[x]` Ручной сценарий на тестовом КТ: создать кампанию из UI, проверить
  `GET /campaigns/:id/streams` (2 потока, фильтр страны, оффер 100 %), карточку в SPA.
- `[x]` Тестовую кампанию убрать в архив через `DELETE /campaigns/:id`.
- `[x]` Финальный прогон: unit, e2e, lint, build; статус плана.
- Acceptance: все критерии ниже.

## Ручной приёмочный сценарий

1. `yarn dev`, открыть <http://localhost:4200>, нажать «Создать кампанию».
2. Проверить, что селекты заполнены (домен 1813, группа 10332, источник 836), URL —
   `https://www.google.com/`.
3. Заполнить: имя `DE test <timestamp>`, гео `de`, оффер 18002; отправить.
4. Ожидаемо: переход на карточку, в потоках «Google» (position 1) и «Offer» (position 2)
   с оффером 100 %.
5. `curl` с `Api-Key` к тестовому КТ: `GET /campaigns/<id>` → `domain_id/group_id/
   traffic_source_id` совпадают; `GET /campaigns/<id>/streams` → ровно 2 потока, у первого
   `filters[0] = {name: 'country', mode: 'accept', payload: ['DE']}`.
6. Ошибки: повтор с `geoCode: 'D1'` → `422 invalid_geo_code`; с чужим оффером →
   `422 unknown_offer`, кампания в КТ не создана.

## Отклонения по ходу работы

- `action_payload` принимается тестовым КТ, `action_options` не понадобился (проверено
  `POST /streams` → 200, фильтр и оффер сохранены).
- Тестовый КТ не создаёт поток вместе с кампанией; cleanup-шаг оставлен (реальный КТ может
  создавать default-поток), e2e-фейк его эмулирует.
- `group_id` отправляется числом — КТ принял.
- Офферы для формы переведены в `GET /api/create-options` (живой список КТ): локальный каталог
  `GET /api/offers` пуст на чистой базе, и форма была бы нерабочей до первого fetch.

## Риски и ограничения

- **Форма action payload**: OpenAPI описывает `action_options`, GET отдаёт `action_payload`.
  Снимается фактической проверкой в Task 1; код фиксируется на принимаемом варианте.
- **Авто-поток при создании кампании**: удаляем всё, что КТ создал сам; если КТ не создаёт
  потоков — шаг 2 просто ничего не делает.
- **`group_id` в create** описан как string; отправляем число (как в ответах/`PUT`), проверяем
  на эмуляторе; при `422` — приведение к строке.
- **Неатомарность**: между `POST /campaigns` и потоками возможен мусор; закрываем архивом,
  но сетевой сбой во время архивации оставит пустую кампанию — в сообщении есть id.
- **Alias**: случайные 8 hex; коллизия теоретически возможна, КТ ответит `422` → наружу
  `keitaro_rejected`.
- **Архив вместо удаления**: полностью удалить кампанию через Admin API нельзя.
- **Ручное создание потоков/кампаний** остаётся вне скоупа; создаётся только этот шаблон.

## Post-Completion

- Статус плана → «реализовано»; README синхронизирован.
- Проверить, что `fetch`/`pull`/`push` не изменили поведение (существующие тесты зелёные).
