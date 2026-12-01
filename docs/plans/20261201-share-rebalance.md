# Пересчёт долей офферов в потоках и фиксация доли

Статус: реализовано.

## Overview

- При добавлении и удалении офферов в потоке доли оставшихся пересчитываются целыми числами так, чтобы сумма была ровно `100`. Деление равномерное; если поровну не делится, остаток по +1 раздаётся первым `rem` подвижным офферам по возрастанию `offerId`.
- У оффера в потоке появляется локальный флаг «фикс»: его доля не участвует в пересчёте. Постановка фикса — только заморозка текущей доли; снятие фикса — пересчёт всех подвижных до `100`.
- Ручной ввод доли в поле существующего активного оффера означает «зафиксировать эту долю + пересчитать остальных до 100». Ввод `0` — то же, что «убрать».
- Если сумму `100` собрать нельзя (фиксы занимают больше бюджета, подвижным не хватает по 1% или подвижных нет при `fixedSum ≠ 100`) — операция отклоняется `422 share_split_impossible`, ничего не записывается.
- Оффер, удалённый из потока в Keitaro, физически **не удаляется** из `stream_offers`: строка помечается `removed_at`, остаётся в БД и показывается в detail как `removed: true` с кнопкой возврата; при возврате оффера в КТ строка «воскрешается». Pending-правки (`share`/`state`/`removed`) такого оффера при пометке удаляются, иначе `applyChanges` воскресил бы его как фантом; `@fixed` сохраняется. То же отображение используется для офферов, которые убрал пользователь: после push КТ их удаляет, локальная строка остаётся удалённой и возвращаемой.
- Флаг «фикс» хранится как локальная строка черновика: `campaign_changes(field='@fixed')`. Префикс `@` — единый признак «локальное поле»: оно не уходит в КТ, не попадает в `detail.changes` и `changes_count`, не удаляется при push/discard.

## Context (from discovery)

- `apps/api/src/campaigns/draft.ts` — модель черновика: `CampaignChange`, `applyChanges`, whitelists полей, читалки значений (`readShare` и др.).
- `apps/api/src/campaigns/draft.service.ts` — правки кампании/потока/оффера, удаление оффера (пометка `removed`), revert, discard, `applyPatch`.
- `apps/api/src/campaigns/campaigns.store.ts` — зеркало КТ: `loadTree`, `loadStreams`, `loadCampaign`, `listSummaries`, `writeTree` (reconcile набора офферов с `removed_at`), `markRemoved`, работа с `campaign_changes` и снапшотами.
- `apps/api/src/campaigns/campaigns.query.ts` — сборка `CampaignDetailDto` (base + changes + каталог).
- `apps/api/src/campaigns/push.service.ts` — проверка `comparableTreeKey`, отправка `PUT /campaigns/:id` и `PUT /streams/:id` (набор офферов целиком), `writeTree(finalTree)`, удаление changes/снапшота.
- `apps/api/src/campaigns/fetch.service.ts`, `pull.service.ts` — `fetch` кладёт снапшот при расхождении; `pull` применяет снапшот через `writeTree`.
- `apps/api/src/db/entities/stream-offer.entity.ts`, `apps/api/src/db/migrations/*`, `apps/api/src/db/typeorm-options.ts` — схема и регистрация миграций (`migrationsRun: true`).
- `apps/web/src/components/CampaignEditor.tsx`, `apps/web/src/api/{client,types}.ts`, `apps/web/src/pages/CampaignPage.tsx` — редактор офферов и клиент API.
- Тесты: `apps/api/src/campaigns/draft.spec.ts` (vitest, unit), `apps/api/test/campaigns.e2e-spec.ts` (supertest + `FakeKeitaroClient`, БД `:memory:`; `updateStream` переназначает id связей `9000+index`).
- Паттерны: все записи — в транзакции; DTO camelCase ↔ snake_case в SQL; ошибки — `ApiError(status, code, message)`; UI перемонтируется (`editorKey`) после каждого ответа.

## Development Approach

- **testing approach**: TDD для чистого планировщика долей (`share-plan`), regular для остального (сервис/API/UI), тесты добавляются в той же задаче.
- Каждая задача завершается прогоном тестов; следующая не начинается, пока тесты красные.
- Все изменения бизнес-логики — в одной транзакции TypeORM на операцию.
- План синхронизируется с фактической работой: выполненные пункты отмечаются `[x]` сразу.

## Testing Strategy

- Unit (vitest, `apps/api`): `share-plan.spec.ts` — алгоритм; `draft.spec.ts` — `isLocalField`, пропуск `@fixed` в `applyChanges`.
- E2E (vitest + supertest, `apps/api`): `test/campaigns.e2e-spec.ts` — распределение долей, фикс/расфикс, 422-границы, push/discard с локальными полями, soft-delete через `fetch` → `pull`. Существующие тесты «stores drafts, exposes them and pushes them to Keitaro» и «validates draft values» переписываются под новую семантику в Task 5 (иначе зелёный гейт недостижим).
- Web: `yarn workspace @kentaro/web build` и `yarn lint`; ручной прогон страницы кампании.
- Команды: `yarn workspace @kentaro/api test`, `yarn workspace @kentaro/api test:e2e`, `yarn lint`, `yarn build`.

## Progress Tracking

- `[x]` — выполнено сразу по завершении;
- `➕` — найденная по ходу задача;
- `⚠️` — проблема/блокер;
- отклонения от плана фиксируются здесь же.

## Solution Overview

1. **Планировщик** `share-plan.ts` — чистая функция `planShares(activeIds, fixedShares)`: считает доли подвижных, отдаёт `Map<offerId, share>` или типизированную ошибку. Не знает про БД/HTTP.
2. **Триггеры пересчёта** — только операции с составом потока и с долями: добавление, возврат оффера, удаление, ручной ввод доли, снятие фикса. Постановка фикса и смена `state` — без пересчёта.
3. **Локальный флаг** `@fixed` — строка `campaign_changes`; предикат `isLocalField` + SQL `field NOT LIKE '@%'` во всех местах, где различаются pending-правки и локальные настройки.
4. **Soft-delete в `stream_offers`** — `removed_at`; `writeTree` меняется с replace на reconcile (upsert по `(stream_id, offer_id)`, mark removed для отсутствующих). Читатели фильтруют удалённые, `comparableTreeKey` остаётся честным.
5. **Push/discard** оперируют только pending-правками; локальные строки сохраняются, сироты чистятся в двух точках (discard, после push).

## Technical Details

### Алгоритм `planShares`

```ts
planShares(activeIds: number[], fixedShares: Map<number, number>):
  PlanResult

fixedSum = Σ fixedShares.values
if fixedSum > 100 -> error 'budget_exceeded'
movable = activeIds.filter(id => !fixedShares.has(id)).sort((a,b) => a-b)
budget = 100 - fixedSum
n = movable.length
if n === 0: return fixedSum === 100 ? { shares: new Map() } : error 'budget_too_small'
base = floor(budget / n)
if base < 1 -> error 'budget_too_small'
rem = budget - base * n
shares = movable.map((id, i) => [id, base + (i < rem ? 1 : 0)])
```

Контракт: `activeIds` дедуплицируется; ключи `fixedShares` вне `activeIds` игнорируются; значения — целые `0..100`. Вызывающий строит `fixedShares` **только** по офферам, присутствующим в merged с `share > 0` (дремлющие фиксы soft-deleted офферов в бюджет не входят и оживают только при возврате оффера).

Примеры (порядок — по возрастанию `offerId`):

| Вход | Результат |
|---|---|
| 3 подвижных, бюдж 100 | 34/33/33 |
| фикс 33 + 3 подвижных, бюдж 67 | 23/33/22/22 |
| бюдж 9, 5 подвижных | 2/2/2/2/1 |
| фикс 99 + 2 подвижных | error `budget_too_small` |
| фикс 101 | error `budget_exceeded` |
| 0 подвижных, фиксы 100 | ok, пусто |
| 0 подвижных, фиксы 67 | error `budget_too_small` |

### Операции (одна транзакция: merged → план → запись)

**Активные** — офферы merged-дерева с `share > 0` и без пометки `removed`, плюс оффер, который сейчас добавляется/возвращается. **Фиксированные** — ключи `@fixed`; их доля берётся из merged (share-правка или база).

| Операция | Изменения |
|---|---|
| Добавить оффер (нет в потоке) | удалить возможный старый `@fixed`; оффер в активные; `share`-правка офферу и всем подвижным по плану; `state=active` |
| Ручной ввод `X>0` у неудалённого | upsert `@fixed`; `share=X`; план по остальным подвижным |
| Ручной ввод `0` | запрещён (`422 invalid_field`, минимум `1`); удаление — только «убрать» |
| «Убрать» / `DELETE` / `removed=true` | pending-пометка `removed`; доля и `state` не меняются; удалить `@fixed`; план по оставшимся (если доля была `>0`) |
| «Вернуть» / `removed=false` | снять пометку и `@fixed`; если оффер есть в merged — план; если строка soft-deleted — `share`/`state`-правки как для нового оффера + план |
| Поставить фикс | upsert `@fixed`; без пересчёта |
| Снять фикс | удалить `@fixed`; план по всем подвижным (включая оффер); идемпотентно |
| Смена `state` | только `state` |

`fixedShares` строится только из `@fixed`-ключей офферов, присутствующих в merged с `share > 0`; фиксы удалённых/soft-deleted/отсутствующих офферов не участвуют в плане.

Повторное «убрать» идемпотентно: пометка уже есть — ничего не меняется. Удаление последнего активного оффера (`n=0, fixedSum=0`) — `422 share_split_impossible`.

Push не отправляет офферы с pending-пометкой `removed`: они выпадают из набора, и КТ удаляет их из потока. Ответ КТ их не содержит, `writeTree` помечает строки `removed_at`, pending-правки удаляются. В detail такие строки остаются видимыми как `removed: true` с кнопкой возврата. Доля и `state` при удалении не перезаписываются.

Тело `PUT …/offers/:id`: пересчёт запускается только если поле `share` присутствует; `state` применяется независимо. При добавлении нового оффера тело принимает `share` только отсутствующим или `0` (иначе `422 invalid_field`), `state` форсируется `active`. Ввод, равный текущей merged-доле, — no-op (фикс не ставится); ввод `0` для существующего оффера запрещён (`422 invalid_field`, удаление — отдельной пометкой). Оффер для `DELETE`/`PUT …/fixed`/`PUT …/removed` резолвится по **merged-потоку** (base + pending) либо по soft-deleted строке; `404 offer_not_found` — только если оффера нет нигде. Удалённый оффер нельзя фиксировать или менять ему долю (`422 invalid_field`, сначала «вернуть»). `PUT …/offers/:id` для оффера, отсутствующего в merged, — добавление (проверка каталога). Оффер не из каталога → `422 unknown_offer`. Порядок валидации: сначала тело (в т.ч. запрет `share>0` для нового), затем каталог.

Все чтения merged-дерева, pending-правок и `@fixed` — через `EntityManager` транзакции; при добавлении и возврате оффера старый `@fixed` удаляется до чтения фиксов; ошибка плана маппится в `422` до первой записи (иначе откат).

### Локальные поля

`draft.ts`: `LOCAL_FIELD_MARK = '@'`, `OFFER_FIXED_FIELD = '@fixed'`, `isLocalField(field)`.

| Место | Поведение |
|---|---|
| `applyChanges` | `continue` для локальных полей (не создаёт фантомный оффер) |
| `PushService` | `pending = changes.filter(c => !isLocalField(c.field))`; `no_changes` по `pending.length`; payload/`touchedStreams` — только pending |
| push/discard | `deletePendingChanges`: `DELETE … AND field NOT LIKE '@%'` |
| `detail.changes` | без локальных строк |
| `changes_count` (list) | `AND ch.field NOT LIKE '@%'` |
| `revertField` | локальные поля и `share` → `422 invalid_field` |
| `PUT …/offers/:id` (generic) | `@fixed` не проходит whitelist; фикс — только через `PUT …/fixed` |

Форма строки: `entity_type='stream_offer'`, `entity_key='<streamId>:<offerId>'`, `field='@fixed'`, `value_json='true'`. `discard` сохраняет маркер, но откатывает закреплённую долю к базовой: фикс остаётся включённым и продолжает исключать оффер из пересчёта до ручного снятия.

Пометка удаления — **не** локальное поле: `field='removed'`, `value_json='true'`. Она pending: видна в `changes`, триггерит push и снимается `discard`; после push строка mirror получает `removed_at`, а marker удаляется вместе с остальными pending-правками. Отображение удалённых офферов после push строится по `stream_offers.removed_at`.

Prune сирот (`@fixed` без строки в `stream_offers` кампании, включая soft-deleted) — только в `discard` и после успешного push, в той же транзакции.

### Soft-delete / reconcile

Миграция: `ALTER TABLE stream_offers ADD COLUMN removed_at TEXT`.

`writeTree` (reconcile, без удаления строк):
- `id` в `stream_offers` — локальный суррогатный PK. Id связи КТ **не храним**: push отправляет только `offer_id/share/state`, `comparableTreeKey` и читатели его не используют. Для новых строк `id` не задаётся (SQLite назначает rowid), при upsert не меняется — перенумерация id в КТ/фейке ни на что не влияет.
- поток, отсутствующий в дереве → `streams.removed_at` (не DELETE); его офферы помечаются `removed_at`, их pending-правки удаляются, `@fixed` остаётся;
- для потока из дерева:
  `INSERT INTO stream_offers (stream_id, offer_id, share, state, removed_at) VALUES … ON CONFLICT(stream_id, offer_id) DO UPDATE SET share=excluded.share, state=excluded.state, removed_at=NULL`;
  затем `removed_at` тем, кого нет в наборе, с удалением их pending-правок (`field NOT LIKE '@%'`, `entity_key='<sid>:<oid>'`). Помечаем только строки с `removed_at IS NULL`, pending-правки удаляем только у вновь помеченных. Правки офферов, у которых вообще нет строки (черновые), не трогаем — иначе потеряем только что добавленные;
- возврат потока/оффера сбрасывает `removed_at=NULL` (upsert оффера; для потока — repository `save` с `removedAt: null`).

`markRemoved`: помечает офферы кампании `removed_at` и удаляет их pending-правки (`@fixed` остаётся), строки не удаляет.

Читатели: `loadTree` (`so.removed_at IS NULL`), `loadStreams` (`LEFT JOIN … AND so.removed_at IS NULL`), `listSummaries.offers_count` (только активные). `CampaignsQuery.detail` дополнительно загружает soft-deleted строки активных потоков и отдаёт их как `removed: true` (с сохранёнными `share`/`state`), кроме тех, что уже пришли из merged; `remote` и `loadStreams` отдают `removed: false`.

### API

Все ответы — `CampaignDetailDto`; `OfferLineDto` получает `fixed: boolean` и `removed: boolean`.

| Метод | Путь | Поведение |
|---|---|---|
| `PUT` | `/campaigns/:id/streams/:sid/offers/:oid` | см. таблицу операций |
| `PUT` | `/campaigns/:id/streams/:sid/offers/:oid/fixed` | `{fixed: true}` — фикс; `{fixed: false}` — снятие + план |
| `PUT` | `/campaigns/:id/streams/:sid/offers/:oid/removed` | `{removed: true}` — убрать (доля сохраняется); `{removed: false}` — вернуть + план |
| `DELETE` | `/campaigns/:id/streams/:sid/offers/:oid` | «убрать» (пометка `removed`) + план |
| `DELETE` | `/campaigns/:id/draft/field` | локальные поля и `share` → 422 |

## What Goes Where

- **Implementation Steps** — код, тесты, миграция, UI, документация в этом репозитории.
- **Post-Completion** — ручная проверка на реальном стенде КТ, поведение существующего `data/kentaro.sqlite` после авто-миграции.

## Implementation Steps

### Task 1: Планировщик долей `planShares`

**Files:**
- Create: `apps/api/src/campaigns/share-plan.ts`
- Create: `apps/api/src/campaigns/share-plan.spec.ts`

- [ ] определить типы `PlanResult` (`{shares: Map<number, number>}` | `{error: 'budget_exceeded' | 'budget_too_small'}`)
- [ ] реализовать `planShares(activeIds, fixedShares)` по алгоритму из Technical Details
- [ ] write tests: примеры 34/33/33, фикс 33 + новый → 23/33/22/22, остаток `rem>1` (9/5 → 2/2/2/2/1)
- [ ] write tests: сортировка по `offerId`, `budget_too_small`, `budget_exceeded`, `n=0` при 100 и ≠100
- [ ] run `yarn workspace @kentaro/api test share-plan` - must pass before Task 2

### Task 2: Локальные поля и `applyChanges`

**Files:**
- Modify: `apps/api/src/campaigns/draft.ts`
- Modify: `apps/api/src/campaigns/draft.spec.ts`

- [ ] добавить `LOCAL_FIELD_MARK`, `OFFER_FIXED_FIELD`, `isLocalField`
- [ ] `applyChanges` пропускает локальные поля (не создаёт оффер из строки `@fixed`)
- [ ] write tests: `isLocalField('@fixed')` / `isLocalField('share')`
- [ ] write tests: `applyChanges` с одной строкой `@fixed` для отсутствующего оффера не добавляет его в поток
- [ ] run tests - must pass before Task 3

### Task 3: Soft-delete в `stream_offers` и reconcile `writeTree`

**Files:**
- Create: `apps/api/src/db/migrations/1796131200000-stream-offer-removed-at.ts`
- Modify: `apps/api/src/db/entities/stream-offer.entity.ts`
- Modify: `apps/api/src/db/typeorm-options.ts`
- Modify: `apps/api/src/campaigns/campaigns.store.ts`
- Modify: `apps/api/test/campaigns.e2e-spec.ts`

- [ ] миграция `ALTER TABLE stream_offers ADD COLUMN removed_at TEXT` + `removedAt` в entity, регистрация миграции
- [ ] обновить семантику `StreamOfferEntity.id`: локальный `@PrimaryGeneratedColumn('increment')` (схема `INTEGER PRIMARY KEY` не меняется), id связи КТ не хранится; комментарии `StreamOfferRef.id` в `campaign-tree.ts` — значение из snapshot/finalTree игнорируется `writeTree`
- [ ] `writeTree`: reconcile по Technical Details — upsert по `(stream_id, offer_id)` без записи/обновления `id`, `removed_at=NULL`; отсутствующих и офферы ушедших потоков помечать, их pending-правки удалять (`@fixed` сохранять); не трогать правки офферов без строки в `stream_offers`
- [ ] `markRemoved`: помечать офферы и удалять их pending-правки, строки не удалять
- [ ] фильтры `removed_at IS NULL` в `loadTree`, `loadStreams`, `listSummaries.offers_count`
- [ ] e2e: `fetch` → убрать оффер в `FakeKeitaroClient` → `fetch` (pending) → `pull` → оффера нет в detail и `offersCount` уменьшился
- [ ] e2e: вернуть оффер в фейк → `fetch` + `pull` → оффер снова в detail (строка «воскрешена»)
- [ ] e2e: pending `share` на оффере → фейк убирает оффер → `fetch` + `pull` → правка исчезла, оффер не в detail (нет фантома); добавить вторую pending-правку (например, имя кампании) и проверить, что push не отправляет удалённый оффер в payload
- [ ] run `yarn workspace @kentaro/api test:e2e` - must pass before Task 4

### Task 4: `fixed` в DTO и эндпоинт фиксации

**Files:**
- Modify: `apps/api/src/campaigns/campaign.dto.ts`
- Modify: `apps/api/src/campaigns/campaigns.store.ts`
- Modify: `apps/api/src/campaigns/campaigns.query.ts`
- Modify: `apps/api/src/campaigns/draft.service.ts`
- Modify: `apps/api/src/campaigns/campaigns.controller.ts`
- Modify: `apps/api/test/campaigns.e2e-spec.ts`

- [ ] `OfferLineDto.fixed` (обязательное); `loadFixedKeys(campaignId, manager)` из строк `field='@fixed'`; `CampaignsQuery.detail` проставляет флаг
- [ ] `CampaignsStore.loadStreams` и `CampaignsQuery.remote` проставляют `fixed: false` (удалённая кампания и версия КТ — фикс локальный, всегда `false`), иначе `tsc` не соберётся
- [ ] `DraftService.setOfferFixed(campaignId, streamId, offerId, fixed)`: `true` — upsert `@fixed` без пересчёта; `false` — удалить маркер (пересчёт подключается в Task 5); оффер резолвится по merged (черновой тоже), нет в merged → 404, доля 0 → 422
- [ ] роут `PUT :id/streams/:streamId/offers/:offerId/fixed` с валидацией булева
- [ ] e2e: `fixed=false` в detail; `PUT {fixed:true}` → `true`, доли не меняются; идемпотентность; оффер с долей 0 → 422; неизвестный оффер → 404
- [ ] run `yarn workspace @kentaro/api test:e2e` - must pass before Task 5

### Task 5: Пересчёт при добавлении, удалении и ручной доле

**Files:**
- Modify: `apps/api/src/campaigns/draft.service.ts`
- Modify: `apps/api/src/campaigns/draft.ts` (парсинг тела оффера по режиму new/existing)
- Modify: `apps/api/test/campaigns.e2e-spec.ts`

- [ ] helper внутри транзакции: merged-дерево + pending + `@fixed` через `manager`; `fixedShares` — только офферы merged с `share > 0`; `planShares` → запись `share`-правок (upsert/delete по сравнению с базой)
- [ ] `putOffer` новый: `share` отсутствует или 0 (иначе 422), удалить старый `@fixed` до чтения фиксов, оффер подвижный, `state=active`
- [ ] `putOffer` существующий: ввод `>0` → upsert `@fixed` + план остальных; ввод `=0` → `422 invalid_field`; ввод, равный merged-доле, — no-op без фиксации
- [ ] `removeOffer`: pending-пометка `removed`, доля и `state` не меняются, удалить `@fixed`, план по оставшимся (если доля была `>0`); повторная пометка идемпотентна; удаление последнего активного оффера → `422`; черновой оффер тоже помечается
- [ ] `setOfferFixed(false)`: удалить `@fixed` и пересчитать всех подвижных (включая оффер); `state`-правка на фиксированном оффере не меняет доли
- [ ] маппинг ошибок плана в `422 share_split_impossible` с числами (фиксы/бюджет/подвижных)
- [ ] переписать существующий e2e «stores drafts, exposes them and pushes them to Keitaro» под новую семантику: `PUT` 18002 `{share:70}` → 70/30 + fixed; `DELETE` 18004 → 422; снять фикс → 50/50; `DELETE` 18004 → 100/50, `removed:true`; push отправляет `[18002:100]`, `changes=4`
- [ ] обновить e2e «validates draft values»: неизвестный оффер слать `{state:'active'}` (не `share>0`), т.к. тело валидируется раньше каталога
- [ ] e2e: 2 оффера 50/50 → добавить третий → 34/33/33 (по `offerId`)
- [ ] e2e: зафиксировать средний 33, добавить четвёртый → 23/33/22/22
- [ ] e2e: ручной ввод 50 одному → он `fixed`, остальные 25/25; снятие фикса → 34/33/33
- [ ] e2e: удаление зафиксированного → остальные делят бюджет; фиксы всех трёх + удаление → 422
- [ ] e2e: возврат оффера с долей 0 вводом `>0` → он подвижный, `fixed=false`; добавление оффера сбрасывает старый фикс
- [ ] run `yarn workspace @kentaro/api test:e2e` - must pass before Task 6

### Task 6: Push, discard и revert с локальными полями

**Files:**
- Modify: `apps/api/src/campaigns/push.service.ts`
- Modify: `apps/api/src/campaigns/draft.service.ts`
- Modify: `apps/api/src/campaigns/campaigns.query.ts`
- Modify: `apps/api/src/campaigns/campaigns.store.ts`
- Modify: `apps/api/test/campaigns.e2e-spec.ts`

- [ ] `listChanges`-потребители: `pending`-фильтр в push, `detail.changes` без локальных, `changes_count` с `NOT LIKE '@%'`
- [ ] push: guard `pending.length === 0` → `400 no_changes` **до** `client.getCampaign/listCampaignStreams` (иначе fix-only даёт 409 `remote_changed`); payload, `touchedStreams` и `{changes:N}` — только pending
- [ ] `deletePendingChanges` и prune сирот (`@fixed` без строки в `stream_offers`, включая soft-deleted) — в `discard` и после `writeTree` в push
- [ ] `revertField`: локальные поля и `share` → `422 invalid_field`; `state`/кампания/поток — как раньше
- [ ] e2e: фикс + правка доли → push: в `fake.updates.streams[0].body.offers` только pending-набор, `{changes:N}` без `@fixed`; после push `fixed=true` сохранился, `changes=[]`
- [ ] e2e: fix-only draft → `400 no_changes`, даже если фейк изменил кампанию (guard до запроса remote), `fake.updates` пуст
- [ ] e2e: `GET /campaigns` → `changesCount` не учитывает `@fixed`
- [ ] e2e: два push подряд (фейк перенумеровывает id связей) → оба оффера остаются в detail с правильными долями
- [ ] e2e: discard убирает pending-доли, но сохраняет фикс; после discard фикс оффера из отброшенного черновика не остаётся — повторное добавление даёт `fixed=false`
- [ ] e2e: фикс на оффере → фейк убирает оффер → fetch+pull (оффер скрыт, фикс дремлет) → фейк возвращает оффер → fetch+pull → `fixed=true`
- [ ] e2e: `revertField` на `share` и на `@fixed` → 422
- [ ] зафиксировать известные ограничения: `markRemoved` не чистит pending/`@fixed` офферов без строки (кампания removed — безвредно); остаточные pending от старого delete+insert на существующей БД не отличимы от черновых — принимаем
- [ ] run `yarn workspace @kentaro/api test:e2e` - must pass before Task 7

### Task 7: UI редактора

**Files:**
- Modify: `apps/web/src/api/types.ts`
- Modify: `apps/web/src/api/client.ts`
- Modify: `apps/web/src/components/CampaignEditor.tsx`
- Modify: `apps/web/src/pages/CampaignPage.tsx`

- [ ] `OfferLine.fixed`; `api.setOfferFixed(id, streamId, offerId, fixed)`
- [ ] `CampaignEditor`: новый колбэк `onOfferFixed(streamId, offerId, fixed)` в пропсах, проброс из `CampaignPage` через `runDraft` (после ответа `editorKey` перемонтирует редактор)
- [ ] колонка «Фикс.»: только чекбокс (снятие — снятием галочки, `↺` нет); для удалённых офферов — «убран» и кнопка «вернуть»
- [ ] убрать `↺` у поля доли; ручной ввод только `1–100` (blur), `0` запрещён
- [ ] добавление оффера отправляет `{state:'active'}` без `share`
- [ ] run `yarn workspace @kentaro/web build` и `yarn lint` - must pass before Task 8
- [ ] ручной smoke: страница кампании — добавить/убрать оффер, фикс/расфикс, ручная доля; сумма визуально 100

### Task 8: Проверка критериев приёмки

- [ ] проверить все пункты Overview на работающем API (e2e-сценарии выше)
- [ ] проверить границы: 0 подвижных, фиксы > 100, бюджет < числа подвижных, порядок `offerId`
- [ ] `yarn workspace @kentaro/api test`
- [ ] `yarn workspace @kentaro/api test:e2e`
- [ ] `yarn lint` и `yarn build` для api и web
- [ ] ручной smoke на dev-серверах (api + web) по сценарию из Task 7

### Task 9: Документация

- [ ] обновить `README.md`: локальные `@`-поля (строка `@fixed`), правила пересчёта и фикса, новые эндпоинты в таблице API, ошибка `share_split_impossible`, soft-delete/reconcile (`removed_at`), пометка про удаление pending-правок при пометке оффера
- [ ] добавить в план строку `Статус: реализовано` (конвенция репозитория: `docs/plans/20261201-campaign-viewing.md` оставлен на месте; каталог `completed/` не существует — создавать не нужно)

## Post-Completion

**Manual verification**
- Проверить на реальном стенде КТ: push набора долей с фиксами, затем `fetch` — конфликтов нет; оффер, удалённый в КТ, остаётся строкой в БД с `removed_at`, при возврате — снова виден.
- Проверить существующую БД `apps/api/data/kentaro.sqlite`: миграция `removed_at` применяется автоматически при старте (`migrationsRun`), данные не теряются.

**External system updates**
- Нет: API КТ не меняется, фикс — локальная настройка.
