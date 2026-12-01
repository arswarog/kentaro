import { Fragment } from 'react';
import type { CampaignShape, OfferLine, Stream } from '../api/types.js';
import { type CampaignDiff, CAMPAIGN_FIELDS, STREAM_FIELDS } from '../diff/tree-diff.js';
import { formatValue } from '../format.js';

interface Props {
  title: string;
  campaign: CampaignShape;
  streams: Stream[];
  diff?: CampaignDiff | null;
}

function Highlighted({ value, changed }: { value: string; changed: boolean }) {
  return changed ? <mark className="changed">{value}</mark> : <>{value}</>;
}

export function CampaignView({ title, campaign, streams, diff }: Props) {
  const campaignChanges = new Set(diff?.campaign.map((change) => change.field) ?? []);

  return (
    <section className="pane">
      <h2 className="pane__title">{title}</h2>

      <dl className="meta">
        {CAMPAIGN_FIELDS.map(([field, label]) => (
          <Fragment key={String(field)}>
            <dt>{label}</dt>
            <dd>
              <Highlighted
                value={formatValue(campaign[field])}
                changed={campaignChanges.has(String(field))}
              />
            </dd>
          </Fragment>
        ))}
      </dl>

      {streams.length === 0 && <p className="muted">Потоков нет</p>}

      {streams.map((stream) => {
        const streamDiff = diff?.streams.get(stream.id);
        const streamChanges = new Set(streamDiff?.changes.map((change) => change.field) ?? []);
        const offerDiffs = diff?.offers.get(stream.id);

        return (
          <article className="stream" key={stream.id}>
            <header className="stream__head">
              <h3>
                #{stream.id}{' '}
                <Highlighted
                  value={stream.name}
                  changed={streamChanges.has('name')}
                />
              </h3>
              <span className={`badge badge--${stream.state}`}>{stream.state}</span>
              {streamDiff?.status === 'added' && (
                <span className="badge badge--ok">добавлен в КТ</span>
              )}
              {streamDiff?.status === 'removed' && (
                <span className="badge badge--danger">удалён в КТ</span>
              )}
              {streamDiff?.status === 'changed' && (
                <span className="badge badge--warn">изменён</span>
              )}
            </header>

            <dl className="meta meta--compact">
              {STREAM_FIELDS.filter(([field]) => field !== 'name').map(([field, label]) => (
                <Fragment key={String(field)}>
                  <dt>{label}</dt>
                  <dd>
                    <Highlighted
                      value={formatValue(stream[field])}
                      changed={streamChanges.has(String(field))}
                    />
                  </dd>
                </Fragment>
              ))}
            </dl>

            {stream.offers.length === 0 ? (
              <p className="muted">Офферов нет</p>
            ) : (
              <table className="table table--inner">
                <thead>
                  <tr>
                    <th>Оффер</th>
                    <th>Доля</th>
                    <th>Состояние</th>
                    <th>Payout</th>
                    <th>Страна</th>
                  </tr>
                </thead>
                <tbody>
                  {stream.offers.map((offer: OfferLine) => {
                    const offerDiff = offerDiffs?.get(offer.offerId);
                    return (
                      <tr key={offer.offerId}>
                        <td>
                          {offer.name ?? `#${offer.offerId}`}
                          <span className="muted"> #{offer.offerId}</span>
                          {offerDiff?.status === 'added' && (
                            <>
                              {' '}
                              <span className="badge badge--ok">добавлен</span>
                            </>
                          )}
                          {offerDiff?.status === 'removed' && (
                            <>
                              {' '}
                              <span className="badge badge--danger">удалён</span>
                            </>
                          )}
                        </td>
                        <td>
                          <Highlighted
                            value={`${offer.share}%`}
                            changed={offerDiff?.changes.some((change) => change.field === 'share') ?? false}
                          />
                        </td>
                        <td>
                          <Highlighted
                            value={offer.state}
                            changed={offerDiff?.changes.some((change) => change.field === 'state') ?? false}
                          />
                        </td>
                        <td>
                          {offer.payoutValue === null
                            ? '—'
                            : `${offer.payoutValue} ${offer.payoutCurrency ?? ''}`.trim()}
                        </td>
                        <td>{formatValue(offer.country)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </article>
        );
      })}
    </section>
  );
}
