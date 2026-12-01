import type { CampaignSummary } from '../api/types.js';
import { formatAgo } from '../format.js';
import { navigate } from '../router/hash-router.js';

export function CampaignTable({ campaigns }: { campaigns: CampaignSummary[] }) {
  return (
    <table className="table">
      <thead>
        <tr>
          <th>Кампания</th>
          <th>Группа · домен · источник</th>
          <th>Потоки</th>
          <th>Офферы</th>
          <th>Состояние</th>
          <th>Данные</th>
        </tr>
      </thead>
      <tbody>
        {campaigns.map((campaign) => (
          <tr key={campaign.id} className={campaign.removedAt ? 'row-removed' : undefined}>
            <td>
              <a
                href={`#/campaigns/${campaign.id}`}
                onClick={(event) => {
                  event.preventDefault();
                  navigate(`/campaigns/${campaign.id}`);
                }}
              >
                {campaign.name}
              </a>
              <div className="muted">
                {campaign.alias} · #{campaign.id}
              </div>
            </td>
            <td>
              {campaign.groupName ?? '—'} · {campaign.domainName ?? '—'} ·{' '}
              {campaign.trafficSourceName ?? '—'}
            </td>
            <td>{campaign.streamsCount}</td>
            <td>{campaign.offersCount}</td>
            <td>
              <span className={`badge badge--${campaign.state}`}>{campaign.state}</span>{' '}
              {campaign.removedAt !== null && (
                <span className="badge badge--danger">удалена в КТ</span>
              )}{' '}
              {!campaign.sameAsRemote && <span className="badge badge--warn">версия из КТ</span>}
            </td>
            <td className="muted">
              {formatAgo(campaign.syncedAt)}
              {campaign.remoteFetchedAt ? ` · КТ ${formatAgo(campaign.remoteFetchedAt)}` : ''}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
