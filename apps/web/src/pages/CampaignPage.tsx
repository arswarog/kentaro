import { useEffect, useMemo, useState } from 'react';
import { api, describeError } from '../api/client.js';
import type { CampaignDetail, RemoteCampaign } from '../api/types.js';
import { Banner } from '../components/Banner.js';
import { CampaignView } from '../components/CampaignView.js';
import { diffCampaignTree } from '../diff/tree-diff.js';
import { formatAgo } from '../format.js';
import { navigate } from '../router/hash-router.js';

type Mode = 'local' | 'remote' | 'compare';

export function CampaignPage({ id }: { id: number }) {
  const [detail, setDetail] = useState<CampaignDetail | null>(null);
  const [remote, setRemote] = useState<RemoteCampaign | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'fetch' | 'pull' | null>(null);
  const [mode, setMode] = useState<Mode>('local');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    api
      .getCampaign(id)
      .then(async (loaded) => {
        if (!active) return;
        setDetail(loaded);
        setError(null);
        const remoteVersion = loaded.sameAsRemote ? null : await api.getRemote(id);
        if (active) setRemote(remoteVersion);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        setError(describeError(caught));
      });
    return () => {
      active = false;
    };
  }, [id, reloadKey]);

  const diff = useMemo(
    () => (detail && remote && !remote.removedInRemote ? diffCampaignTree(detail, remote) : null),
    [detail, remote],
  );

  const fetchNow = async () => {
    setBusy('fetch');
    try {
      const report = await api.fetchOne(id);
      if (report.results.some((result) => result.status === 'pending')) setMode('compare');
      setReloadKey((key) => key + 1);
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setBusy(null);
    }
  };

  const pullNow = async () => {
    setBusy('pull');
    try {
      await api.pull(id);
      setMode('local');
      setReloadKey((key) => key + 1);
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setBusy(null);
    }
  };

  const goBack = (event: { preventDefault: () => void }) => {
    event.preventDefault();
    navigate('/campaigns');
  };

  if (!detail) {
    return (
      <>
        <a className="back" href="#/campaigns" onClick={goBack}>
          ← Кампании
        </a>
        {error ? <Banner>{error}</Banner> : <p className="muted">Загрузка…</p>}
      </>
    );
  }

  const campaign = detail.campaign;
  const hasRemote = remote !== null;
  const remoteRemoved = remote?.removedInRemote === true;
  const remoteCampaign = remote?.campaign ?? null;

  return (
    <>
      <header className="page-head">
        <div>
          <a className="back" href="#/campaigns" onClick={goBack}>
            ← Кампании
          </a>
          <h1>{campaign.name}</h1>
          <div className="badges">
            <span className={`badge badge--${campaign.state}`}>{campaign.state}</span>
            {campaign.removedAt !== null && (
              <span className="badge badge--danger">удалена в КТ</span>
            )}
            {hasRemote && !remoteRemoved && (
              <span className="badge badge--warn">есть версия из КТ</span>
            )}
            {remoteRemoved && <span className="badge badge--danger">в КТ удалена</span>}
          </div>
        </div>
        <div className="toolbar">
          <button
            type="button"
            className="btn"
            onClick={() => void fetchNow()}
            disabled={busy !== null}
          >
            {busy === 'fetch' ? 'Получаем…' : 'Получить из КТ'}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => void pullNow()}
            disabled={busy !== null || !hasRemote}
          >
            {busy === 'pull' ? 'Применяем…' : 'Применить из КТ'}
          </button>
        </div>
      </header>

      <p className="muted">
        {campaign.alias} · #{campaign.id} · КТ обновлено {campaign.remoteUpdatedAt} · наша версия{' '}
        {formatAgo(campaign.syncedAt)}
        {campaign.removedAt !== null ? ` · удалена ${formatAgo(campaign.removedAt)}` : ''}
      </p>

      {error && <Banner>{error}</Banner>}
      {remoteRemoved && (
        <Banner tone="warn">
          Кампания удалена в Keitaro. «Применить из КТ» пометит её и её потоки удалёнными.
        </Banner>
      )}

      {diff && (
        <nav className="tabs">
          <button
            type="button"
            className={mode === 'local' ? 'tab tab--active' : 'tab'}
            onClick={() => setMode('local')}
          >
            Наша версия
          </button>
          <button
            type="button"
            className={mode === 'remote' ? 'tab tab--active' : 'tab'}
            onClick={() => setMode('remote')}
          >
            Версия из КТ
          </button>
          <button
            type="button"
            className={mode === 'compare' ? 'tab tab--active' : 'tab'}
            onClick={() => setMode('compare')}
          >
            Сравнение
          </button>
        </nav>
      )}

      {(!diff || mode === 'local') && (
        <CampaignView
          title="Наша версия"
          campaign={campaign}
          streams={detail.streams}
          diff={diff}
        />
      )}
      {diff && mode === 'remote' && remoteCampaign && (
        <CampaignView
          title="Версия из КТ"
          campaign={remoteCampaign}
          streams={remote?.streams ?? []}
          diff={diff}
        />
      )}
      {diff && mode === 'compare' && remoteCampaign && (
        <div className="compare">
          <CampaignView
            title="Наша версия"
            campaign={campaign}
            streams={detail.streams}
            diff={diff}
          />
          <CampaignView
            title="Версия из КТ"
            campaign={remoteCampaign}
            streams={remote?.streams ?? []}
            diff={diff}
          />
        </div>
      )}
    </>
  );
}
