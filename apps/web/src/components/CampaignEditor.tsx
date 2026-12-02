import { useState, type ReactNode } from 'react';
import type {
  CampaignChange,
  CampaignDetail,
  CampaignPatch,
  OfferCatalogItem,
  OfferPatch,
  Stream,
  StreamPatch,
} from '../api/types.js';

interface Props {
  detail: CampaignDetail;
  catalog: OfferCatalogItem[];
  disabled: boolean;
  onCampaign: (patch: CampaignPatch) => void;
  onStream: (streamId: number, patch: StreamPatch) => void;
  onOffer: (streamId: number, offerId: number, patch: OfferPatch) => void;
  onOfferFixed: (streamId: number, offerId: number, fixed: boolean) => void;
  onOfferRemoved: (streamId: number, offerId: number, removed: boolean) => void;
  onRemoveOffer: (streamId: number, offerId: number) => void;
  onAddOffer: (streamId: number, offerId: number) => void;
  onRevert: (change: CampaignChange) => void;
}

function DraftField({
  label,
  change,
  onRevert,
  children,
}: {
  label: string;
  change?: CampaignChange;
  onRevert: () => void;
  children: ReactNode;
}) {
  return (
    <label className={change ? 'field field--changed' : 'field'}>
      <span className="field__label">
        {label}
        {change && (
          <button
            type="button"
            className="field__revert"
            title="Отменить правку"
            onClick={(event) => {
              event.preventDefault();
              onRevert();
            }}
          >
            ↺
          </button>
        )}
      </span>
      {children}
    </label>
  );
}

export function CampaignEditor({
  detail,
  catalog,
  disabled,
  onCampaign,
  onStream,
  onOffer,
  onOfferFixed,
  onOfferRemoved,
  onRemoveOffer,
  onAddOffer,
  onRevert,
}: Props) {
  const { campaign, streams, changes } = detail;
  const changeFor = (entityType: string, entityKey: string, field: string) =>
    changes.find(
      (change) =>
        change.entityType === entityType &&
        change.entityKey === entityKey &&
        change.field === field,
    );

  const commitCampaign = (field: keyof CampaignPatch, value: string) => {
    if (value === String(campaign[field] ?? '')) return;
    if (field !== 'notes' && value.trim() === '') return;
    onCampaign({ [field]: value } as CampaignPatch);
  };

  const commitStream = (stream: Stream, field: keyof StreamPatch, value: string | number) => {
    if (field === 'position' && (!Number.isInteger(Number(value)) || Number(value) < 1)) return;
    if (value === stream[field]) return;
    if (field === 'name' && String(value).trim() === '') return;
    onStream(stream.id, { [field]: value } as StreamPatch);
  };

  return (
    <section className="pane">
      <h2 className="pane__title">Редактирование</h2>

      <div className="form-grid">
        <DraftField
          label="Название"
          change={changeFor('campaign', String(campaign.id), 'name')}
          onRevert={() => onRevert(changeFor('campaign', String(campaign.id), 'name')!)}
        >
          <input
            defaultValue={campaign.name}
            disabled={disabled}
            onBlur={(event) => commitCampaign('name', event.target.value)}
          />
        </DraftField>

        <DraftField
          label="Alias"
          change={changeFor('campaign', String(campaign.id), 'alias')}
          onRevert={() => onRevert(changeFor('campaign', String(campaign.id), 'alias')!)}
        >
          <input
            defaultValue={campaign.alias}
            disabled={disabled}
            onBlur={(event) => commitCampaign('alias', event.target.value)}
          />
        </DraftField>

        <DraftField
          label="Состояние"
          change={changeFor('campaign', String(campaign.id), 'state')}
          onRevert={() => onRevert(changeFor('campaign', String(campaign.id), 'state')!)}
        >
          <select
            defaultValue={campaign.state}
            disabled={disabled}
            onChange={(event) => commitCampaign('state', event.target.value)}
          >
            <option value="active">active</option>
            <option value="disabled">disabled</option>
          </select>
        </DraftField>

        <DraftField
          label="Заметки"
          change={changeFor('campaign', String(campaign.id), 'notes')}
          onRevert={() => onRevert(changeFor('campaign', String(campaign.id), 'notes')!)}
        >
          <textarea
            rows={2}
            defaultValue={campaign.notes}
            disabled={disabled}
            onBlur={(event) => commitCampaign('notes', event.target.value)}
          />
        </DraftField>
      </div>

      {streams.map((stream) => (
        <StreamEditor
          key={stream.id}
          stream={stream}
          catalog={catalog}
          disabled={disabled}
          changeFor={changeFor}
          onOffer={onOffer}
          onOfferFixed={onOfferFixed}
          onOfferRemoved={onOfferRemoved}
          onRemoveOffer={onRemoveOffer}
          onAddOffer={onAddOffer}
          onRevert={onRevert}
          commitStream={commitStream}
        />
      ))}
    </section>
  );
}

interface StreamEditorProps {
  stream: Stream;
  catalog: OfferCatalogItem[];
  disabled: boolean;
  changeFor: (entityType: string, entityKey: string, field: string) => CampaignChange | undefined;
  onOffer: (streamId: number, offerId: number, patch: OfferPatch) => void;
  onOfferFixed: (streamId: number, offerId: number, fixed: boolean) => void;
  onOfferRemoved: (streamId: number, offerId: number, removed: boolean) => void;
  onRemoveOffer: (streamId: number, offerId: number) => void;
  onAddOffer: (streamId: number, offerId: number) => void;
  onRevert: (change: CampaignChange) => void;
  commitStream: (stream: Stream, field: keyof StreamPatch, value: string | number) => void;
}

function StreamEditor({
  stream,
  catalog,
  disabled,
  changeFor,
  onOffer,
  onOfferFixed,
  onOfferRemoved,
  onRemoveOffer,
  onAddOffer,
  onRevert,
  commitStream,
}: StreamEditorProps) {
  const [selectedOffer, setSelectedOffer] = useState('');
  const key = String(stream.id);
  const available = catalog.filter(
    (offer) => !stream.offers.some((attached) => attached.offerId === offer.id),
  );
  // With a single unfixed offer nothing is left to distribute: its share is forced by the fixed ones.
  const unfixed = stream.offers.filter(
    (offer) => !offer.removed && offer.share > 0 && !offer.fixed,
  );
  const forcedOfferId = unfixed.length === 1 ? unfixed[0].offerId : null;

  return (
    <article className="stream">
      <header className="stream__head">
        <h3>#{stream.id}</h3>
        <span className={`badge badge--${stream.state}`}>{stream.state}</span>
      </header>

      <div className="form-grid form-grid--stream">
        <DraftField
          label="Название"
          change={changeFor('stream', key, 'name')}
          onRevert={() => onRevert(changeFor('stream', key, 'name')!)}
        >
          <input
            defaultValue={stream.name}
            disabled={disabled}
            onBlur={(event) => commitStream(stream, 'name', event.target.value)}
          />
        </DraftField>

        <DraftField
          label="Позиция"
          change={changeFor('stream', key, 'position')}
          onRevert={() => onRevert(changeFor('stream', key, 'position')!)}
        >
          <input
            type="number"
            min={1}
            defaultValue={stream.position}
            disabled={disabled}
            onBlur={(event) => commitStream(stream, 'position', Number(event.target.value))}
          />
        </DraftField>

        <DraftField
          label="Состояние"
          change={changeFor('stream', key, 'state')}
          onRevert={() => onRevert(changeFor('stream', key, 'state')!)}
        >
          <select
            defaultValue={stream.state}
            disabled={disabled}
            onChange={(event) => commitStream(stream, 'state', event.target.value)}
          >
            <option value="active">active</option>
            <option value="disabled">disabled</option>
          </select>
        </DraftField>
      </div>

      <table className="table table--inner">
        <thead>
          <tr>
            <th>Оффер</th>
            <th>Доля, %</th>
            <th>Фикс.</th>
            <th>Состояние</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {stream.offers.map((offer) => {
            const offerKey = `${stream.id}:${offer.offerId}`;
            const shareChange = changeFor('stream_offer', offerKey, 'share');
            const stateChange = changeFor('stream_offer', offerKey, 'state');
            return (
              <tr key={offer.offerId} className={shareChange || stateChange ? 'row-changed' : undefined}>
                <td>
                  {offer.name ?? `#${offer.offerId}`}
                  <span className="muted"> #{offer.offerId}</span>
                </td>
                <td>
                  {offer.removed ? (
                    <span className="muted">{offer.share}</span>
                  ) : (
                    <input
                      type="number"
                      min={1}
                      max={100}
                      defaultValue={offer.share}
                      disabled={disabled || offer.offerId === forcedOfferId}
                      className={`input--narrow${offer.offerId === forcedOfferId ? ' input--locked' : ''}`}
                      title={
                        offer.offerId === forcedOfferId
                          ? 'Единственный незафиксированный оффер: его доля определяется фиксами'
                          : undefined
                      }
                      onBlur={(event) => {
                        const raw = event.target.value.trim();
                        const share = Number(raw);
                        if (raw === '' || !Number.isInteger(share) || share < 1 || share > 100) {
                          event.target.value = String(offer.share);
                          return;
                        }
                        if (share !== offer.share) {
                          onOffer(stream.id, offer.offerId, { share });
                        }
                      }}
                    />
                  )}
                </td>
                <td>
                  {offer.removed ? (
                    <span className="muted" title="Удалён из КТ при отправке; можно вернуть">
                      убран
                    </span>
                  ) : offer.share === 0 ? (
                    <span className="muted" title="Ввод доли > 0 включит оффер в распределение">
                      без доли
                    </span>
                  ) : (
                    <>
                      <input
                        type="checkbox"
                        checked={offer.fixed}
                        disabled={disabled}
                        title="Зафиксировать текущую долю"
                        onChange={(event) =>
                          onOfferFixed(stream.id, offer.offerId, event.target.checked)
                        }
                      />
                    </>
                  )}
                </td>
                <td>
                  {offer.removed ? (
                    <span className={`badge badge--${offer.state}`}>{offer.state}</span>
                  ) : (
                    <>
                      <select
                        defaultValue={offer.state}
                        disabled={disabled}
                        onChange={(event) =>
                          onOffer(stream.id, offer.offerId, {
                            state: event.target.value as 'active' | 'disabled',
                          })
                        }
                      >
                        <option value="active">active</option>
                        <option value="disabled">disabled</option>
                      </select>
                      {stateChange && (
                        <button
                          type="button"
                          className="field__revert"
                          title="Отменить правку состояния"
                          onClick={() => onRevert(stateChange)}
                        >
                          ↺
                        </button>
                      )}
                    </>
                  )}
                </td>
                <td>
                  {offer.removed ? (
                    <button
                      type="button"
                      className="btn btn--tiny"
                      disabled={disabled}
                      title="Вернуть оффер в поток; фиксация сбрасывается"
                      onClick={() => onOfferRemoved(stream.id, offer.offerId, false)}
                    >
                      вернуть
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn--tiny"
                      disabled={disabled}
                      title="Убрать оффер: доля сохранится, при push оффер удалится из КТ"
                      onClick={() => onRemoveOffer(stream.id, offer.offerId)}
                    >
                      убрать
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="add-offer">
        <select
          value={selectedOffer}
          disabled={disabled || available.length === 0}
          onChange={(event) => setSelectedOffer(event.target.value)}
        >
          <option value="">Добавить оффер…</option>
          {available.map((offer) => (
            <option key={offer.id} value={offer.id}>
              {offer.name ?? `#${offer.id}`}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn"
          disabled={disabled || selectedOffer === ''}
          onClick={() => {
            onAddOffer(stream.id, Number(selectedOffer));
            setSelectedOffer('');
          }}
        >
          Добавить
        </button>
      </div>
    </article>
  );
}
